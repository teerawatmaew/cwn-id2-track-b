// Integration tests of the Dispatcher against a real PostgreSQL (schema from db/schema.sql) and a
// fake upstream that follows the mock rules (p<n> · fail2 · poison) plus "badjson".
// Skipped unless TEST_DATABASE_URL is set. The database is wiped. Example:
//   docker run -d --rm --name pg-test -e POSTGRES_PASSWORD=t -e POSTGRES_USER=t -e POSTGRES_DB=t \
//     -p 127.0.0.1:55437:5432 postgres:16-alpine
//   TEST_DATABASE_URL=postgres://t:t@127.0.0.1:55437/t node --no-warnings --test dispatcher/*.test.mts
import '../lib/_ts-hook.test.mts';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DB_URL = process.env.TEST_DATABASE_URL;
const skip = DB_URL ? false : 'TEST_DATABASE_URL not set';

const { Dispatcher } = await import('./index.ts');
const { UpstreamNames } = await import('./upstreams.ts');
const pg = (await import('pg')).default;

type Seen = { file: string; attempt: number };
let pool: InstanceType<typeof pg.Pool>;
let server: http.Server;
let url = '';
let dir = '';
let seen: Seen[] = [];
let inFlight = 0;
let maxInFlight = 0;
let replies = 0;
let delayMs = 5;

const IPS = ['10.0.0.1:8000', '10.0.0.2:8000'];

function reply(stem: string) {
  const m = /^p(\d+)/.exec(stem);
  const p = m && Number(m[1]) <= 100 ? Number(m[1]) : 10;
  const label = p >= 50 ? 'damaged' : 'undamaged';
  const conf = label === 'damaged' ? p : 100 - p;
  const content = stem.includes('badjson') ? '{"label": "flooded", "summary_th": "x"}' : JSON.stringify({ label, summary_th: `สรุปจำลอง p${p}` });
  return {
    // Token stream as in DESIGN 5.2: the label value is one token, the rest has logprob 0.
    choices: [{ message: { role: 'assistant', content }, logprobs: { content: [
      { token: '{"label": "', logprob: 0 },
      { token: label, logprob: Math.log(Math.min(conf + 0.5, 100) / 100) },
      { token: content.slice(12 + label.length), logprob: 0 },
    ] } }],
    usage: { completion_tokens: 12 },
  };
}

async function reset(paused: boolean) {
  await pool.query('DELETE FROM attempts; DELETE FROM overrides; DELETE FROM items; DELETE FROM batches');
  await pool.query('UPDATE dispatcher_state SET paused = $1, consecutive_urgent = 0, next_seq = 0 WHERE id = 1', [paused]);
  await pool.query('UPDATE upstream_stats SET response_count = 0, last_response_at = NULL, last_ok_at = NULL, last_fail_at = NULL');
  seen = [];
  maxInFlight = 0;
  delayMs = 5;
}

/** One submitted batch, the way POST /api/submit stores it (one transaction, items in file order). */
async function submit(files: string[], urgent = false, shortSide = 128) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const batch = randomUUID();
    await client.query('INSERT INTO batches (id, unit_code, submitted_by, urgent, item_count) VALUES ($1, $2, (SELECT id FROM users LIMIT 1), $3, $4)', [batch, 'U1', urgent, files.length]);
    for (const f of files) {
      await client.query(
        `INSERT INTO items (id, batch_id, unit_code, submit_date, original_filename, size_bytes, storage_path,
                            short_side, cloud_px, total_px, urgent, status)
         VALUES ($1, $2, 'U1', CURRENT_DATE, $3, 100, 'gray.png', $4, 0, $5, $6, 'QUEUED')`,
        [randomUUID(), batch, f, shortSide, shortSide * 128, urgent],
      );
    }
    await client.query('COMMIT');
    return batch;
  } finally {
    client.release();
  }
}

async function drain(timeoutMs = 20_000) {
  const t0 = Date.now();
  for (;;) {
    const r = await pool.query(`SELECT count(*)::int AS n FROM items WHERE status IN ('QUEUED', 'PROCESSING')`);
    if (r.rows[0].n === 0) return Date.now() - t0;
    if (Date.now() - t0 > timeoutMs) throw new Error(`still ${r.rows[0].n} pending`);
    await new Promise((res) => setTimeout(res, 25));
  }
}

const rows = async () =>
  (await pool.query('SELECT * FROM items ORDER BY seq NULLS LAST, enqueue_order')).rows as Record<string, any>[];

let dispatcher: InstanceType<typeof Dispatcher>;
function makeDispatcher() {
  const names = new UpstreamNames(async (host) => {
    if (host === 'mock-ai-0') return ['10.0.0.1'];
    if (host === 'mock-ai-1') return ['10.0.0.2'];
    throw new Error('ENOTFOUND');
  });
  return new Dispatcher({
    pool,
    config: { url, apiKey: 'hw-mock-key', workers: 4, pollMs: 20, retryDelayMs: 0, uploadDir: dir, imageSize: 0 },
    upstreamNames: names,
    log: () => {},
  });
}

before(async () => {
  if (skip) return;
  pool = new pg.Pool({ connectionString: DB_URL, max: 10 });
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await pool.query(`INSERT INTO units (code, name) VALUES ('U1', 'ชายฝั่ง') ON CONFLICT DO NOTHING`);
  await pool.query(`INSERT INTO users (username, password_hash, role, unit_code) VALUES ('staff1', 'x', 'staff', 'U1')`);

  dir = await mkdtemp(join(tmpdir(), 'b05-'));
  const sharp = (await import('sharp')).default;
  await writeFile(join(dir, 'gray.png'), await sharp({ create: { width: 128, height: 128, channels: 3, background: { r: 128, g: 128, b: 128 } } }).png().toBuffer());

  server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', async () => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      const file = String(req.headers['x-item-filename']);
      const attempt = Number(req.headers['x-attempt']);
      seen.push({ file, attempt });
      const stem = file.replace(/\.[^.]+$/, '');
      const ok = req.headers.authorization === 'Bearer hw-mock-key' && JSON.parse(body).messages?.[1]?.content?.[0]?.image_url?.url?.startsWith('data:image/png;base64,');
      await new Promise((r) => setTimeout(r, delayMs));
      inFlight--;
      // "fo" files: NGINX tried mock-ai-1 first (connection refused) and moved on to mock-ai-0.
      const upstream = stem.includes('fo') ? `${IPS[1]}, ${IPS[0]}` : IPS[replies++ % 2];
      const headers = { 'content-type': 'application/json', 'x-upstream': upstream, 'x-request-id': randomUUID().replace(/-/g, '') };
      const fail = !ok || stem.includes('poison') || (stem.includes('fail2') && attempt < 3);
      res.writeHead(fail ? 500 : 200, headers);
      res.end(JSON.stringify(fail ? { error: 'simulated' } : reply(stem)));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}/v1/chat/completions`;
});

after(async () => {
  if (skip) return;
  await dispatcher?.stop();
  server.close();
  await pool.end();
  await rm(dir, { recursive: true, force: true });
});

beforeEach(async () => {
  if (skip) return;
  await dispatcher?.stop();
  await reset(true);
  dispatcher = makeDispatcher();
  await dispatcher.start();
});

const pad = (n: number) => String(n).padStart(2, '0');

test('G4: paused → 10 normal → 5 urgent → 5 urgent → resume gives the TEST-DATA order', { skip }, async () => {
  await submit(Array.from({ length: 10 }, (_, i) => `p10_n${pad(i + 1)}.png`));
  await submit(Array.from({ length: 5 }, (_, i) => `p10_u${pad(i + 1)}.png`), true);
  await submit(Array.from({ length: 5 }, (_, i) => `p10_u${pad(i + 6)}.png`), true);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal((await rows()).filter((r) => r.status !== 'QUEUED').length, 0, 'paused: nothing claimed');

  await pool.query('UPDATE dispatcher_state SET paused = false WHERE id = 1');
  await drain();
  const order = (await rows()).map((r) => r.original_filename.slice(4, 7));
  assert.deepEqual(order, [
    'u01', 'u02', 'u03', 'u04', 'n01', 'u05', 'u06', 'u07', 'u08', 'n02', 'u09', 'u10',
    'n03', 'n04', 'n05', 'n06', 'n07', 'n08', 'n09', 'n10',
  ]);
  assert.deepEqual((await rows()).map((r) => r.seq), Array.from({ length: 20 }, (_, i) => i + 1));
  assert.ok((await rows()).every((r) => r.status === 'OK' && r.attempts === 1));
  const st = (await pool.query('SELECT consecutive_urgent, next_seq FROM dispatcher_state')).rows[0];
  assert.deepEqual(st, { consecutive_urgent: 0, next_seq: 20 });
});

test('G4 without normal items: 10 urgent run back to back in arrival order', { skip }, async () => {
  await submit(Array.from({ length: 5 }, (_, i) => `p10_u${pad(i + 1)}.png`), true);
  await submit(Array.from({ length: 5 }, (_, i) => `p10_u${pad(i + 6)}.png`), true);
  await pool.query('UPDATE dispatcher_state SET paused = false WHERE id = 1');
  await drain();
  const r = await rows();
  assert.deepEqual(r.map((x) => x.original_filename), Array.from({ length: 10 }, (_, i) => `p10_u${pad(i + 1)}.png`));
  assert.deepEqual(r.map((x) => x.seq), Array.from({ length: 10 }, (_, i) => i + 1));
});

test('G4: urgent arriving while normals are processed still gets at most 4 in a row', { skip }, async () => {
  await submit(Array.from({ length: 6 }, (_, i) => `p10_n${pad(i + 1)}.png`));
  await submit(Array.from({ length: 5 }, (_, i) => `p10_u${pad(i + 1)}.png`), true);
  await submit(Array.from({ length: 5 }, (_, i) => `p10_u${pad(i + 6)}.png`), true);
  await pool.query('UPDATE dispatcher_state SET paused = false WHERE id = 1');
  await drain();
  const r = await rows();
  let streak = 0;
  for (const [i, x] of r.entries()) {
    const normalWaiting = r.slice(i).some((y) => !y.urgent);
    streak = x.urgent ? streak + 1 : 0;
    assert.ok(!(normalWaiting && streak > 4), `seq ${x.seq}: ${streak} urgent in a row with normal waiting`);
  }
});

test('G5: ok → attempts 1 · fail2 → OK attempts 3 · poison/badjson → ERROR attempts 3, never a 4th send', { skip }, async () => {
  await submit(['p10_ok.png', 'p10_fail2.png', 'p10_poison.png', 'p72_badjson.png']);
  await pool.query('UPDATE dispatcher_state SET paused = false WHERE id = 1');
  await drain();
  const by = Object.fromEntries((await rows()).map((r) => [r.original_filename, r]));
  assert.equal(by['p10_ok.png'].status, 'OK');
  assert.equal(by['p10_ok.png'].attempts, 1);
  assert.equal(by['p10_fail2.png'].status, 'OK');
  assert.equal(by['p10_fail2.png'].attempts, 3);
  for (const f of ['p10_poison.png', 'p72_badjson.png']) {
    assert.equal(by[f].status, 'ERROR', f);
    assert.equal(by[f].original_status, 'ERROR', f);
    assert.equal(by[f].attempts, 3, f);
    assert.equal(by[f].p_pct, null, f);
    assert.ok(by[f].last_error, f);
  }
  assert.ok(by['p72_badjson.png'].raw?.text.includes('flooded'), 'bad answer kept in raw');
  assert.deepEqual(seen.filter((s) => s.file === 'p10_poison.png').map((s) => s.attempt), [1, 2, 3]);
  assert.deepEqual(seen.filter((s) => s.file === 'p10_fail2.png').map((s) => s.attempt), [1, 2, 3]);
  assert.ok(seen.every((s) => s.attempt <= 3));
  const seqs = new Set((await rows()).map((r) => r.seq));
  assert.equal(seqs.size, 4, 'retries keep their seq');

  const att = (await pool.query(
    `SELECT i.original_filename AS f, a.attempt_no, a.http_status FROM attempts a JOIN items i ON i.id = a.item_id ORDER BY f, attempt_no`,
  )).rows;
  assert.deepEqual(att.filter((a) => a.f === 'p10_poison.png').map((a) => [a.attempt_no, a.http_status]), [[1, 500], [2, 500], [3, 500]]);
  assert.deepEqual(att.filter((a) => a.f === 'p10_fail2.png').map((a) => [a.attempt_no, a.http_status]), [[1, 500], [2, 500], [3, 200]]);

  // Resubmitting poison makes a new row with its own seq.
  await submit(['p10_poison.png']);
  await drain();
  const again = (await rows()).filter((r) => r.original_filename === 'p10_poison.png');
  assert.equal(again.length, 2);
  assert.equal(again[1].seq, 5);
});

test('results: rules.ts statuses, p_pct, summary, x_upstream, x_request_id, upstream_stats', { skip }, async () => {
  await submit(['p10.png', 'p45.png', 'p72.png', 'p90.png', 'p49.png', 'p50.png']);
  await submit(['p90_s99.png'], false, 99);
  await pool.query('UPDATE dispatcher_state SET paused = false WHERE id = 1');
  await drain();
  const by = Object.fromEntries((await rows()).map((r) => [r.original_filename, r]));
  const want: Record<string, [string, number, string]> = {
    'p10.png': ['OK', 10, 'undamaged'],
    'p45.png': ['WARN', 45, 'undamaged'],
    'p72.png': ['ALERT', 72, 'damaged'],
    'p90.png': ['ALERT', 90, 'damaged'],
    'p49.png': ['WARN', 49, 'undamaged'],
    'p50.png': ['WARN', 50, 'damaged'],
    'p90_s99.png': ['INVALID', 90, 'damaged'],
  };
  for (const [f, [status, p, label]] of Object.entries(want)) {
    assert.equal(by[f].status, status, f);
    assert.equal(by[f].original_status, status, f);
    assert.equal(by[f].p_pct, p, f);
    assert.equal(by[f].label, label, f);
    assert.equal(by[f].summary_th, `สรุปจำลอง p${p}`, f);
    assert.ok(IPS.includes(by[f].x_upstream), f);
    assert.match(by[f].x_request_id, /^[0-9a-f]{32}$/, f);
    assert.ok(by[f].finished_at, f);
    assert.equal(by[f].raw.logprobs.length, 1, f);
  }
  const stats = (await pool.query('SELECT upstream, response_count FROM upstream_stats ORDER BY upstream')).rows;
  assert.deepEqual(stats.map((s) => s.upstream), ['mock-ai-0:8001', 'mock-ai-1:8002'], 'IPs map to the registered rows');
  assert.ok(stats.every((s) => s.response_count > 0));
  assert.equal(stats.reduce((a, s) => a + s.response_count, 0), 7);
});

test('failover: NGINX moved on from mock-ai-1 → it is marked failed, mock-ai-0 counts the answer', { skip }, async () => {
  await submit(['p10_fo01.png', 'p10_fo02.png']);
  await pool.query('UPDATE dispatcher_state SET paused = false WHERE id = 1');
  await drain();
  assert.ok((await rows()).every((r) => r.status === 'OK'));
  const s = Object.fromEntries((await pool.query('SELECT * FROM upstream_stats')).rows.map((r) => [r.upstream, r]));
  assert.equal(s['mock-ai-0:8001'].response_count, 2);
  assert.equal(s['mock-ai-1:8002'].response_count, 0);
  assert.ok(s['mock-ai-1:8002'].last_fail_at);
});

test('4 workers: 30 items × 200 ms run 4 at a time', { skip }, async () => {
  delayMs = 200;
  await submit(Array.from({ length: 30 }, (_, i) => `p10_lb${pad(i + 1)}.png`));
  await pool.query('UPDATE dispatcher_state SET paused = false WHERE id = 1');
  const ms = await drain();
  assert.equal(maxInFlight, 4);
  assert.ok(ms < 4000, `took ${ms} ms`);
  assert.ok((await rows()).every((r) => r.status === 'OK'));
});

test('restart: items left PROCESSING are re-queued (seq kept) or ERROR after the 3rd send', { skip }, async () => {
  await dispatcher.stop();
  await submit(['p10_a.png', 'p10_b.png']);
  await pool.query(`UPDATE items SET status = 'PROCESSING', seq = 7, attempts = 1 WHERE original_filename = 'p10_a.png'`);
  await pool.query(`UPDATE items SET status = 'PROCESSING', seq = 8, attempts = 3 WHERE original_filename = 'p10_b.png'`);
  await pool.query('UPDATE dispatcher_state SET paused = false, next_seq = 8 WHERE id = 1');
  dispatcher = makeDispatcher();
  await dispatcher.start();
  await drain();
  const by = Object.fromEntries((await rows()).map((r) => [r.original_filename, r]));
  assert.equal(by['p10_a.png'].status, 'OK');
  assert.equal(by['p10_a.png'].seq, 7);
  assert.equal(by['p10_a.png'].attempts, 2);
  assert.equal(by['p10_b.png'].status, 'ERROR');
  assert.equal(seen.filter((s) => s.file === 'p10_b.png').length, 0);
});
