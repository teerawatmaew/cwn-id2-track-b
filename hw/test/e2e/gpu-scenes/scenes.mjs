#!/usr/bin/env node
// GPU scenes (README ขั้นที่ 6): gpu-e2e · gpu-load · gpu-failover, recorded with Playwright against the web on
// our machine (AI_MODE=gpu) and converted by ../tools/to_gif.sh (10 fps, width 960, < 3 MB, <= 20 s).
//
//   node gpu-scenes/scenes.mjs e2e       ITEMS_DIR=<folder from ai/deploy/c1_items.py>
//   node gpu-scenes/scenes.mjs load      IMAGES_DIR=<hidden_eval>          (start while loadgen c3 runs)
//   node gpu-scenes/scenes.mjs failover  IMAGES_DIR=<hidden_eval> FAILOVER_CMD="ssh ... failover.py ..."
//                                        (or T0=<t0_utc ISO / epoch s>, or TIMELINE_CMD="ssh ... cat failover_timeline.json")
//
// Common env: BASE_URL (http://127.0.0.1:3430) · OUT_DIR (hw/evidence/gif) · PREFIX ('' ; rehearsal: 'rehearsal-')
//             META_DIR (gpu-scenes/out: <scene>.json with what the scene saw) · STAFF (staff1) · ADMIN (admin1)
//             PASSWORD (Hw-test-pass) · FEED_BATCH (5) · FEED_MAX_PENDING (20) · RELOAD_MS (5000) · KEEP_VIDEO=1
// See README.md in this folder.
import { chromium } from '@playwright/test';
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const HW = resolve(HERE, '../../..');
const env = process.env;
const BASE_URL = (env.BASE_URL || 'http://127.0.0.1:3430').replace(/\/+$/, '');
const OUT_DIR = resolve(env.OUT_DIR || join(HW, 'evidence/gif'));
const META_DIR = resolve(env.META_DIR || join(HERE, 'out'));
const PREFIX = env.PREFIX || '';
const PASSWORD = env.PASSWORD || 'Hw-test-pass';
const STAFF = env.STAFF || 'staff1';
const ADMIN = env.ADMIN || 'admin1';
const RELOAD_MS = Number(env.RELOAD_MS || 5000);
const VIEW = { width: Number(env.VIEW_W || 1120), height: Number(env.VIEW_H || 630) }; // recorded at 960 × 540
const VIDEO = { width: 960, height: 540 };
const IMG_RE = /\.(jpe?g|png)$/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
const iso = (ms = Date.now()) => new Date(ms).toISOString();
const log = (...a) => console.log(`[${iso().slice(11, 23)}]`, ...a);

// ------------------------------------------------------------------ web API (fetch + session cookie)

async function apiLogin(username) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: PASSWORD }),
  });
  if (res.status !== 200) throw new Error(`login ${username}: HTTP ${res.status}`);
  const cookie = (res.headers.getSetCookie?.() ?? [res.headers.get('set-cookie')]).map((c) => c.split(';')[0]).join('; ');
  return { username, cookie };
}

async function apiGet(sess, path) {
  const res = await fetch(`${BASE_URL}${path}`, { headers: { cookie: sess.cookie }, cache: 'no-store' });
  if (!res.ok) throw new Error(`GET ${path}: HTTP ${res.status}`);
  return res.json();
}

async function apiSubmit(sess, files) {
  const fd = new FormData();
  for (const f of files) {
    const type = /\.png$/i.test(f) ? 'image/png' : 'image/jpeg';
    fd.append('files', new Blob([readFileSync(f)], { type }), f.split(/[\\/]/).pop());
  }
  const res = await fetch(`${BASE_URL}/api/submit`, { method: 'POST', headers: { cookie: sess.cookie }, body: fd });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

/** Browser context logged in as `username` (cookie from the API, so the video starts on a real page). */
async function loginContext(ctx, username) {
  await ctx.clearCookies();
  const r = await ctx.request.post(`${BASE_URL}/api/auth/login`, { data: { username, password: PASSWORD } });
  if (r.status() !== 200) throw new Error(`login ${username}: HTTP ${r.status()}`);
}

// ------------------------------------------------------------------ feeder: push items through the web

function listImages(dir) {
  if (!dir || !existsSync(dir)) throw new Error(`IMAGES_DIR / ITEMS_DIR not found: ${dir}`);
  const files = readdirSync(dir).filter((f) => IMG_RE.test(f)).sort().map((f) => join(dir, f));
  if (!files.length) throw new Error(`no images in ${dir}`);
  return files;
}

/** Sends FEED_BATCH images as one normal batch whenever pending < FEED_MAX_PENDING, until stop(). */
function startFeeder(staff, admin, images) {
  const batch = Number(env.FEED_BATCH || 5);
  const maxPending = Number(env.FEED_MAX_PENDING || 20);
  const st = { running: true, batches: 0, items: 0, rejected: 0, errors: 0, next: 0 };
  const done = (async () => {
    while (st.running) {
      try {
        const t = await apiGet(admin, '/api/telemetry');
        if (t.pending < maxPending) {
          const files = Array.from({ length: batch }, () => images[st.next++ % images.length]);
          const r = await apiSubmit(staff, files);
          if (r.status === 201) {
            st.batches += 1;
            st.items += files.length;
          } else st.rejected += 1;
        }
      } catch (e) {
        st.errors += 1;
        if (st.errors < 5) log('feeder:', e.message);
      }
      await sleep(400);
    }
  })();
  return {
    stats: st,
    stop: async () => {
      st.running = false;
      await done;
      return st;
    },
  };
}

/** Telemetry samples once a second (admin API) to check what the GIF must show. */
function startSampler(admin) {
  const samples = [];
  let running = true;
  const done = (async () => {
    while (running) {
      try {
        const t = await apiGet(admin, '/api/telemetry');
        samples.push({ t: Date.now(), pending: t.pending, upstreams: t.upstreams.map((u) => ({ u: u.upstream, s: u.state, c: u.count })) });
      } catch {
        /* keep sampling */
      }
      await sleep(1000);
    }
  })();
  return {
    samples,
    stop: async () => {
      running = false;
      await done;
      return samples;
    },
  };
}

const groupOf = (u) => (/:8001$/.test(u) ? 'GPU0' : /:8002$/.test(u) ? 'GPU1' : null);
function byGroup(sample) {
  const out = {};
  for (const x of sample?.upstreams ?? []) if (groupOf(x.u)) out[groupOf(x.u)] = x;
  return out;
}

// ------------------------------------------------------------------ recording → GIF

async function openRecorder() {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const videoDir = join(META_DIR, 'video');
  mkdirSync(videoDir, { recursive: true });
  const ctx = await browser.newContext({ viewport: VIEW, recordVideo: { dir: videoDir, size: VIDEO }, locale: 'th-TH' });
  return { browser, ctx };
}

/** Close the context, cut [from, to] (ms since epoch; page creation = video second 0) and convert to GIF. */
async function finishGif(rec, page, pageCreated, from, to, name) {
  await rec.ctx.close();
  const video = await page.video().path();
  await rec.browser.close();
  const ss = Math.max(0, (from - pageCreated) / 1000);
  const dur = Math.max(1, (to - from) / 1000);
  const cut = join(META_DIR, 'video', `${name}.mp4`);
  const ff = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-ss', ss.toFixed(2), '-i', video, '-t', dur.toFixed(2),
    '-an', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', cut], { stdio: 'inherit' });
  if (ff.status !== 0) throw new Error('ffmpeg cut failed');
  mkdirSync(OUT_DIR, { recursive: true });
  const gif = join(OUT_DIR, `${PREFIX}${name}.gif`);
  const conv = spawnSync('bash', [join(HW, 'test/e2e/tools/to_gif.sh'), cut, gif], { stdio: 'inherit' });
  if (conv.status !== 0) throw new Error('to_gif.sh failed');
  if (env.KEEP_VIDEO === '1') copyFileSync(cut, join(META_DIR, `${PREFIX}${name}.mp4`));
  return gif;
}

function writeMeta(name, meta) {
  mkdirSync(META_DIR, { recursive: true });
  const p = join(META_DIR, `${PREFIX}${name}.json`);
  writeFileSync(p, JSON.stringify(meta, null, 2) + '\n');
  log('meta', p);
}

async function stampOf(page) {
  const f = page.getByTestId('build-stamp');
  return {
    text: (await f.innerText()).trim(),
    tag: await f.getAttribute('data-tag'),
    mode: await f.getAttribute('data-ai-mode'),
    commit: await f.getAttribute('data-commit'),
    vast: await f.getAttribute('data-vast-instance-id'),
    utc: await f.getAttribute('data-utc'),
  };
}

function checkStamp(stamp, problems) {
  if (stamp.mode !== 'gpu') problems.push(`build-stamp AI_MODE=${stamp.mode} (expected gpu)`);
  if (!/^hw-2b-[a-z0-9]{6}$/.test(stamp.tag || '')) problems.push(`build-stamp tag ${stamp.tag}`);
  if (!/^[0-9a-f]{7}$/.test(stamp.commit || '')) problems.push(`build-stamp commit ${stamp.commit} (set GIT_COMMIT)`);
  if (!stamp.vast) problems.push('build-stamp has no Vast instance id (set VAST_INSTANCE_ID)');
}

/** /telemetry for [from, to]; reload every RELOAD_MS so build-stamp UTC is current. */
async function recordTelemetry(page, from, to) {
  let next = from + RELOAD_MS;
  while (Date.now() < to) {
    if (Date.now() >= next) {
      await page.reload({ waitUntil: 'domcontentloaded' });
      next += RELOAD_MS;
    }
    await sleep(Math.min(200, to - Date.now()));
  }
}

// ------------------------------------------------------------------ scene: gpu-e2e (phase serve, C1)

async function sceneE2E() {
  const dir = env.ITEMS_DIR;
  const orderFile = dir && join(dir, 'order.txt');
  const files = orderFile && existsSync(orderFile)
    ? readFileSync(orderFile, 'utf8').split(/\s+/).filter(Boolean).map((n) => join(dir, n))
    : listImages(dir);
  log(`gpu-e2e: ${files.length} items from ${dir}`);
  const rec = await openRecorder();
  await loginContext(rec.ctx, STAFF);
  const page = await rec.ctx.newPage();
  const created = Date.now();
  await page.goto(`${BASE_URL}/submit`);
  await page.getByTestId('submit-send').waitFor();
  const from = Date.now();
  await page.getByTestId('submit-files').setInputFiles(files);
  await sleep(1500); // the chosen files are visible before sending
  await page.getByTestId('submit-send').click();
  await page.waitForURL(/\/batches\/[0-9a-f-]{36}/, { timeout: 30_000 });
  const batchId = page.url().split('/batches/')[1].split(/[?#]/)[0];
  log('batch', batchId);
  await page.locator('[data-testid="batch-summary"][data-done="true"]').waitFor({ timeout: Number(env.E2E_TIMEOUT_MS || 180_000) });
  await sleep(1500);
  // scroll through the 10 rows (upstream · request_id under each file name), then back to the summary
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, 120);
    await sleep(350);
  }
  await sleep(1200);
  const rows = await page.getByTestId('result-row').evaluateAll((els) =>
    els.map((e) => ({
      item: e.dataset.item,
      status: e.dataset.status,
      upstream: e.dataset.upstream,
      request_id: e.dataset.requestId,
      attempts: e.dataset.attempts,
      seq: e.dataset.seq,
      label: e.dataset.label,
      p_pct: e.dataset.pPct,
    })),
  );
  const summary = (await page.getByTestId('batch-summary').innerText()).trim();
  const stampStaff = await stampOf(page);
  // admin: /telemetry with both GPU groups
  await loginContext(rec.ctx, ADMIN);
  await page.goto(`${BASE_URL}/telemetry`);
  await page.getByTestId('upstream-row').first().waitFor();
  await sleep(3500);
  const upstreams = await page.getByTestId('upstream-row').evaluateAll((els) =>
    els.map((e) => ({ upstream: e.dataset.upstream, state: e.dataset.state, count: Number(e.dataset.count) })),
  );
  const stamp = await stampOf(page);
  const to = Date.now();
  const gif = await finishGif(rec, page, created, from, to, 'gpu-e2e');

  const problems = [];
  if (rows.length !== files.length) problems.push(`${rows.length} rows (expected ${files.length})`);
  for (const r of rows) {
    if (!['OK', 'WARN', 'ALERT', 'INVALID', 'ERROR'].includes(r.status)) problems.push(`${r.item}: status ${r.status}`);
    if (!/^[0-9a-f]{32}$/.test(r.request_id || '')) problems.push(`${r.item}: request_id ${r.request_id}`);
  }
  const groups = new Set(rows.map((r) => groupOf((r.upstream || '').split(',').pop().trim())));
  if (!groups.has('GPU0') || !groups.has('GPU1')) problems.push(`items answered by ${[...groups].join(',')} only`);
  const tele = byGroup({ upstreams: upstreams.map((u) => ({ u: u.upstream, s: u.state, c: u.count })) });
  for (const g of ['GPU0', 'GPU1']) if (tele[g]?.s !== 'up') problems.push(`/telemetry ${g} is ${tele[g]?.s ?? 'missing'}`);
  checkStamp(stamp, problems);
  writeMeta('gpu-e2e', { scene: 'gpu-e2e', base_url: BASE_URL, batch_id: batchId, gif, from: iso(from), to: iso(to), summary, rows, upstreams, stamp_staff: stampStaff, stamp_admin: stamp, problems });
  log(`batch ${batchId} · ${summary.replace(/\s+/g, ' ').slice(0, 120)}`);
  for (const r of rows) log(`  ${r.item} ${r.status} ${r.upstream} ${r.request_id}`);
  log('next: python3 hw/app/ai/deploy/e2e_report.py --batch', batchId, '--base-url', BASE_URL, '--nginx-log-cmd "..."');
  return problems;
}

// ------------------------------------------------------------------ scene: gpu-load (phase load, c3)

async function sceneLoad() {
  const images = listImages(env.IMAGES_DIR || env.ITEMS_DIR);
  const duration = Number(env.DURATION || 18) * 1000;
  const [staff, admin] = [await apiLogin(STAFF), await apiLogin(ADMIN)];
  const rec = await openRecorder();
  await loginContext(rec.ctx, ADMIN);
  const sampler = startSampler(admin);
  const feeder = startFeeder(staff, admin, images);
  await sleep(Number(env.LEAD_MS || 3000)); // let the first items reach the GPUs before second 0 of the GIF
  const page = await rec.ctx.newPage();
  const created = Date.now();
  await page.goto(`${BASE_URL}/telemetry`);
  await page.getByTestId('upstream-row').first().waitFor();
  const from = Date.now();
  const to = from + duration;
  await recordTelemetry(page, from, to);
  const stamp = await stampOf(page);
  const fed = await feeder.stop();
  const samples = await sampler.stop();
  const gif = await finishGif(rec, page, created, from, to, 'gpu-load');

  const inWin = samples.filter((s) => s.t >= from && s.t <= to);
  const first = byGroup(inWin[0]);
  const last = byGroup(inWin[inWin.length - 1]);
  const problems = [];
  for (const g of ['GPU0', 'GPU1']) {
    const d = (last[g]?.c ?? 0) - (first[g]?.c ?? 0);
    if (!(d > 0)) problems.push(`${g} counter did not increase during the recording (${first[g]?.c} -> ${last[g]?.c})`);
  }
  checkStamp(stamp, problems);
  writeMeta('gpu-load', { scene: 'gpu-load', base_url: BASE_URL, gif, from: iso(from), to: iso(to), fed, first, last, stamp, problems, samples });
  log(`fed ${fed.items} items in ${fed.batches} batches (429: ${fed.rejected}) · GPU0 ${first.GPU0?.c}->${last.GPU0?.c} · GPU1 ${first.GPU1?.c}->${last.GPU1?.c}`);
  return problems;
}

// ------------------------------------------------------------------ scene: gpu-failover (phase failover)

function parseT0(v) {
  if (!v) return null;
  if (/^\d+(\.\d+)?$/.test(v)) return Number(v) * 1000;
  const ms = Date.parse(v);
  if (Number.isNaN(ms)) throw new Error(`cannot parse T0=${v}`);
  return ms;
}

/** t0 of failover.py: T0 env · or spawn FAILOVER_CMD and take the moment its "[failover] t0" line arrives ·
 *  or poll TIMELINE_CMD until failover_timeline.json has a new t0_utc. */
async function waitT0() {
  if (env.T0) return { t0: parseT0(env.T0), child: null, how: 'T0' };
  if (env.FAILOVER_CMD) {
    const child = spawn('bash', ['-c', env.FAILOVER_CMD], { stdio: ['ignore', 'pipe', 'inherit'] });
    const exited = new Promise((r) => child.on('exit', (code) => r(code)));
    const t0 = await new Promise((res, rej) => {
      let buf = '';
      child.stdout.on('data', (d) => {
        process.stdout.write(d);
        buf += d.toString();
        const m = /\[failover\] t0 (\S+)/.exec(buf);
        if (m) {
          const local = Date.now();
          const remote = Date.parse(m[1]);
          log(`t0 line received · remote t0 ${m[1]} · local-remote ${((local - remote) / 1000).toFixed(2)} s`);
          res(env.T0_CLOCK === 'remote' ? remote : local);
          buf = '';
        }
      });
      child.on('exit', (code) => rej(new Error(`FAILOVER_CMD exited (${code}) before printing t0`)));
    });
    return { t0, child, exited, how: 'FAILOVER_CMD' };
  }
  if (env.TIMELINE_CMD) {
    const read = () => {
      const r = spawnSync('bash', ['-c', env.TIMELINE_CMD], { encoding: 'utf8' });
      try {
        return JSON.parse(r.stdout).t0_utc ?? null;
      } catch {
        return null;
      }
    };
    const old = read();
    log(`waiting for a new t0_utc (current ${old}) - start failover.py now`);
    for (;;) {
      const v = read();
      if (v && v !== old) return { t0: Date.parse(v), child: null, how: 'TIMELINE_CMD' };
      await sleep(500);
    }
  }
  throw new Error('set T0, FAILOVER_CMD or TIMELINE_CMD');
}

async function sceneFailover() {
  const images = listImages(env.IMAGES_DIR || env.ITEMS_DIR);
  const startS = Number(env.WINDOW_FROM || 25);
  const endS = Number(env.WINDOW_TO || 45);
  const stopS = Number(env.STOP_AT || 30);
  const [staff, admin] = [await apiLogin(STAFF), await apiLogin(ADMIN)];
  const rec = await openRecorder();
  await loginContext(rec.ctx, ADMIN);
  const sampler = startSampler(admin);
  const { t0, child, exited, how } = await waitT0();
  log(`t0 ${iso(t0)} (${how}) · window ${startS}-${endS} s · now t+${((Date.now() - t0) / 1000).toFixed(1)} s`);
  if (Date.now() > t0 + (startS - 3) * 1000) throw new Error('too late: less than 3 s before the window starts');
  const feeder = startFeeder(staff, admin, images); // web traffic from t0 on, so /telemetry sees GPU1 fail at second 30
  await sleep(t0 + (startS - 2.5) * 1000 - Date.now());
  const page = await rec.ctx.newPage();
  const created = Date.now();
  await page.goto(`${BASE_URL}/telemetry`);
  await page.getByTestId('upstream-row').first().waitFor();
  const from = t0 + startS * 1000;
  const to = t0 + endS * 1000;
  await sleep(from - Date.now());
  await page.reload({ waitUntil: 'domcontentloaded' }); // fresh UTC in build-stamp at second 25
  await recordTelemetry(page, from, to);
  const stamp = await stampOf(page);
  const fed = await feeder.stop();
  const samples = await sampler.stop();
  const gif = await finishGif(rec, page, created, from, to, 'gpu-failover');
  if (child) {
    log('waiting for failover.py to finish (90 s + restart) ...');
    log('failover.py exit code', await exited);
  }

  const rel = (s) => ((s.t - t0) / 1000).toFixed(1);
  const win = samples.filter((s) => s.t >= from && s.t <= to);
  const problems = [];
  const before = win.filter((s) => s.t < t0 + stopS * 1000);
  const after = win.filter((s) => s.t >= t0 + stopS * 1000);
  if (!before.some((s) => byGroup(s).GPU1?.s === 'up')) problems.push('GPU1 never shown up before second 30');
  const firstDown = after.find((s) => byGroup(s).GPU1?.s === 'down');
  if (!firstDown) problems.push('GPU1 never shown down after second 30');
  if (after.some((s) => byGroup(s).GPU0?.s !== 'up')) problems.push('GPU0 not up after second 30');
  const g0a = byGroup(after[0]).GPU0?.c ?? 0;
  const g0b = byGroup(after[after.length - 1]).GPU0?.c ?? 0;
  if (!(g0b > g0a)) problems.push(`GPU0 counter did not increase after second 30 (${g0a} -> ${g0b})`);
  checkStamp(stamp, problems);
  writeMeta('gpu-failover', {
    scene: 'gpu-failover', base_url: BASE_URL, gif, t0: iso(t0), t0_source: how, from: iso(from), to: iso(to),
    gpu1_down_at_s: firstDown ? Number(rel(firstDown)) : null, fed, stamp, problems,
    samples: samples.map((s) => ({ ...s, t_s: Number(rel(s)) })),
  });
  log(`GPU1 down at t+${firstDown ? rel(firstDown) : '-'} s · GPU0 ${g0a}->${g0b} after the stop · fed ${fed.items} items`);
  return problems;
}

// ------------------------------------------------------------------ main

const scenes = { e2e: sceneE2E, load: sceneLoad, failover: sceneFailover };
const which = process.argv[2];
if (!scenes[which]) {
  console.error('usage: node gpu-scenes/scenes.mjs e2e|load|failover   (see README.md)');
  process.exit(2);
}
scenes[which]()
  .then((problems) => {
    if (problems.length) {
      console.error(`\nCHECK FAILED (${problems.length}):\n- ` + problems.join('\n- '));
      process.exit(1);
    }
    log(`scene ${which}: all checks passed`);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
