// Outbox Dispatcher (DESIGN 3 · 5 · 6). Runs inside the web process: 4 workers claim QUEUED
// items in G4 order (one transaction that locks the dispatcher_state row), send each image to
// NGINX at AI_BASE_URL and retry by G5. Thresholds come from lib/rules.ts and the reply is
// parsed by lib/answer.ts; nothing here re-implements a rule.
//
// Start it once per server (e.g. from instrumentation.ts):
//   if (process.env.NEXT_RUNTIME === 'nodejs') (await import('./dispatcher')).startDispatcher();
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import pg from 'pg';
import type { Pool } from 'pg';
import { MAX_ATTEMPTS, AI_TIMEOUT_MS, afterFailure, evaluateStatus, pickQueue, timedOut } from '../lib/rules';
import type { FinalStatus } from '../lib/rules';
import { parseCompletion } from '../lib/answer';
import type { ParseResult, RawAnswer } from '../lib/answer';
import { UpstreamNames, splitUpstream } from './upstreams';

export const DEFAULT_WORKERS = 4;
export const USER_TEXT = 'ประเมินภาพนี้ ตอบ JSON {"label": "damaged|undamaged", "summary_th": "..."}';
const FALLBACK_SYSTEM_PROMPT = [
  'คุณเป็นระบบประเมินภาพถ่ายดาวเทียมของอาคารหลังพายุ',
  'ตอบเป็น JSON ที่ถูกต้องเพียงหนึ่งก้อน โดยเรียงช่องตามนี้: {"label": "damaged|undamaged", "summary_th": "สรุปภาษาไทยหนึ่งประโยค"}',
  'summary_th ต้องเป็นภาษาไทยหนึ่งประโยค ห้ามใส่ตัวเลขความมั่นใจหรือข้อความนอก JSON',
].join('\n');

// ---------------------------------------------------------------- config

export interface DispatcherConfig {
  url: string;
  apiKey: string;
  model: string;
  workers: number;
  /** Idle wait between claim attempts when nothing can be claimed. */
  pollMs: number;
  /** Pause between a failed send and the next one (same item). */
  retryDelayMs: number;
  /** The request is aborted at this point (just past 60 s); G5 itself is judged by rules.timedOut(). */
  abortMs: number;
  uploadDir: string;
  /** > 0: resize to N × N PNG like training (image_size in train-config.json). 0: send as stored. */
  imageSize: number;
  /** Re-encode larger files as PNG (same pixels) so padded uploads stay small on the wire. */
  reencodeAbove: number;
  systemPrompt: string;
}

/** System prompt shared with training (ai/train/prompt.md, copied to dispatcher/prompt.md). */
export function loadSystemPrompt(env: NodeJS.ProcessEnv = process.env): string {
  const candidates = [env.AI_PROMPT_FILE, join(process.cwd(), 'dispatcher', 'prompt.md'), join(process.cwd(), 'web', 'dispatcher', 'prompt.md')];
  for (const p of candidates) {
    if (p && existsSync(p)) return readFileSync(p, 'utf8').trim();
  }
  return FALLBACK_SYSTEM_PROMPT;
}

const intEnv = (v: string | undefined, dflt: number): number => {
  const n = Number.parseInt(v ?? '', 10);
  return Number.isFinite(n) && n >= 0 ? n : dflt;
};

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): DispatcherConfig {
  const base = (env.AI_BASE_URL || 'http://nginx:8080').replace(/\/+$/, '');
  const url = /\/v1$/.test(base) ? `${base}/chat/completions` : `${base}/v1/chat/completions`;
  return {
    url,
    apiKey: env.AI_API_KEY || '',
    model: env.AI_MODEL || 'stormeye',
    workers: Math.max(1, intEnv(env.DISPATCHER_WORKERS, DEFAULT_WORKERS)),
    pollMs: Math.max(10, intEnv(env.DISPATCHER_POLL_MS, 200)),
    retryDelayMs: intEnv(env.DISPATCHER_RETRY_DELAY_MS, 100),
    abortMs: AI_TIMEOUT_MS + 1,
    uploadDir: env.UPLOAD_DIR || '/data/uploads',
    imageSize: intEnv(env.AI_IMAGE_SIZE, env.AI_MODE === 'gpu' ? 448 : 0),
    reencodeAbove: 1_000_000,
    systemPrompt: loadSystemPrompt(env),
  };
}

// ---------------------------------------------------------------- image

export interface ImagePayload {
  dataUrl: string;
  bytes: number;
}

export function sniffMime(buf: Buffer): 'image/png' | 'image/jpeg' | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  return null;
}

export function resolveStoragePath(storagePath: string, uploadDir: string): string {
  if (isAbsolute(storagePath)) return storagePath;
  const inUploads = join(uploadDir, storagePath);
  return existsSync(inUploads) ? inUploads : join(process.cwd(), storagePath);
}

export async function encodeImage(buf: Buffer, cfg: Pick<DispatcherConfig, 'imageSize' | 'reencodeAbove'>): Promise<ImagePayload> {
  let out = buf;
  let mime = sniffMime(buf);
  if (cfg.imageSize > 0 || buf.length > cfg.reencodeAbove || !mime) {
    const sharp = (await import('sharp')).default;
    let img = sharp(buf).toColourspace('srgb').removeAlpha();
    if (cfg.imageSize > 0) img = img.resize(cfg.imageSize, cfg.imageSize, { fit: 'fill', kernel: 'cubic' });
    out = await img.png().toBuffer();
    mime = 'image/png';
  }
  return { dataUrl: `data:${mime};base64,${out.toString('base64')}`, bytes: out.length };
}

// ---------------------------------------------------------------- one send (DESIGN 5)

export interface SendItem {
  id: string;
  original_filename: string;
}

export interface SendResult {
  ok: boolean;
  httpStatus: number | null;
  upstream: string | null;
  requestId: string | null;
  latencyMs: number;
  /** An HTTP answer arrived in time with status 200 (the upstream itself is healthy). */
  upstreamOk: boolean;
  error: string | null;
  parsed: ParseResult | null;
}

export interface SendDeps {
  fetch: typeof fetch;
  now: () => number;
}

export function requestBody(cfg: Pick<DispatcherConfig, 'model' | 'systemPrompt'>, image: ImagePayload) {
  return {
    model: cfg.model,
    temperature: 0,
    max_tokens: 128,
    logprobs: true,
    top_logprobs: 1,
    stream: false,
    messages: [
      { role: 'system', content: cfg.systemPrompt },
      {
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: image.dataUrl } },
          { type: 'text', text: USER_TEXT },
        ],
      },
    ],
  };
}

/** HTTP header values must be Latin-1; non-ASCII file names are percent-encoded. */
export function headerSafe(s: string): string {
  return /^[\x20-\x7e]*$/.test(s) ? s : encodeURIComponent(s);
}

/**
 * One POST /v1/chat/completions. Failure (G5) = no connection, HTTP ≠ 200, slower than 60 s, or a
 * reply lib/answer.ts cannot parse. Elapsed time is the real milliseconds until the whole body is
 * read: exactly 60,000 ms is on time, 60,001 ms is late. The request is aborted 1 ms past 60 s,
 * so anything still waiting then is already late.
 */
export async function sendOnce(
  cfg: Pick<DispatcherConfig, 'url' | 'apiKey' | 'model' | 'systemPrompt' | 'abortMs'>,
  deps: SendDeps,
  item: SendItem,
  attempt: number,
  image: ImagePayload,
): Promise<SendResult> {
  const started = deps.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), cfg.abortMs);
  const fail = (r: Partial<SendResult> & { error: string }): SendResult => ({
    ok: false,
    httpStatus: null,
    upstream: null,
    requestId: null,
    latencyMs: deps.now() - started,
    upstreamOk: false,
    parsed: null,
    ...r,
  });
  try {
    const res = await deps.fetch(cfg.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
        'X-Item-Id': item.id,
        'X-Item-Filename': headerSafe(item.original_filename),
        'X-Attempt': String(attempt),
      },
      body: JSON.stringify(requestBody(cfg, image)),
      signal: ctrl.signal,
    });
    const text = await res.text();
    const latencyMs = deps.now() - started;
    const head = {
      httpStatus: res.status,
      upstream: res.headers.get('x-upstream'),
      requestId: res.headers.get('x-request-id'),
      latencyMs,
    };
    const late = timedOut(latencyMs);
    if (late) return fail({ ...head, error: `timeout: reply after ${latencyMs} ms` });
    if (res.status !== 200) return fail({ ...head, error: `HTTP ${res.status}` });
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return fail({ ...head, upstreamOk: true, error: 'response body is not JSON' });
    }
    const parsed = parseCompletion(body);
    if (!parsed.ok) return fail({ ...head, upstreamOk: true, parsed, error: `bad answer: ${parsed.error}` });
    return { ...head, ok: true, upstreamOk: true, error: null, parsed };
  } catch (e) {
    const msg = ctrl.signal.aborted ? `timeout: no reply within ${cfg.abortMs} ms` : `connect: ${(e as Error)?.message ?? e}`;
    return fail({ error: msg });
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------- claim (G4)

export interface ClaimedItem extends SendItem {
  storage_path: string;
  urgent: boolean;
  seq: number;
  attempts: number;
  short_side: number;
  cloud_px: string;
  total_px: string;
}

/**
 * Claim the next item by G4 in one transaction: lock dispatcher_state, ask pickQueue() which
 * queue is due, take the oldest QUEUED item of that queue (created_at, enqueue_order), give it
 * seq = ++next_seq on its first claim, mark it PROCESSING with attempts + 1, save
 * consecutive_urgent. Returns null when paused or nothing is waiting. HTTP is sent after COMMIT.
 */
export async function claimNext(pool: Pool): Promise<ClaimedItem | null> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const st = await client.query<{ paused: boolean; consecutive_urgent: number; next_seq: number }>(
      'SELECT paused, consecutive_urgent, next_seq FROM dispatcher_state WHERE id = 1 FOR UPDATE',
    );
    const state = st.rows[0];
    if (!state || state.paused) {
      await client.query('ROLLBACK');
      return null;
    }
    const waiting = await client.query<{ u: boolean; n: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM items WHERE status = 'QUEUED' AND urgent) AS u,
              EXISTS (SELECT 1 FROM items WHERE status = 'QUEUED' AND NOT urgent) AS n`,
    );
    const pick = pickQueue(state.consecutive_urgent, waiting.rows[0].u, waiting.rows[0].n);
    if (!pick.queue) {
      await client.query('ROLLBACK');
      return null;
    }
    const next = await client.query<{ id: string; seq: number | null }>(
      `SELECT id, seq FROM items WHERE status = 'QUEUED' AND urgent = $1
        ORDER BY created_at, enqueue_order LIMIT 1 FOR UPDATE SKIP LOCKED`,
      [pick.queue === 'urgent'],
    );
    const row = next.rows[0];
    if (!row) {
      await client.query('ROLLBACK');
      return null;
    }
    const nextSeq = row.seq == null ? state.next_seq + 1 : state.next_seq;
    const claimed = await client.query<ClaimedItem>(
      `UPDATE items SET status = 'PROCESSING', seq = COALESCE(seq, $2), attempts = attempts + 1
        WHERE id = $1
        RETURNING id, original_filename, storage_path, urgent, seq, attempts, short_side,
                  cloud_px::text AS cloud_px, total_px::text AS total_px`,
      [row.id, nextSeq],
    );
    await client.query('UPDATE dispatcher_state SET consecutive_urgent = $1, next_seq = $2 WHERE id = 1', [
      pick.consecutiveUrgent,
      nextSeq,
    ]);
    await client.query('COMMIT');
    return claimed.rows[0];
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/**
 * After a restart nothing is in flight: items left PROCESSING go back to QUEUED (seq and attempts
 * kept), or to ERROR if their last allowed send already happened. Call before the workers start.
 */
export async function recoverInterrupted(pool: Pool): Promise<void> {
  await pool.query(
    `UPDATE items SET status = 'ERROR', original_status = COALESCE(original_status, 'ERROR'),
            last_error = COALESCE(last_error, 'interrupted'), finished_at = now()
      WHERE status = 'PROCESSING' AND attempts >= $1`,
    [MAX_ATTEMPTS],
  );
  await pool.query(`UPDATE items SET status = 'QUEUED' WHERE status = 'PROCESSING'`);
}

// ---------------------------------------------------------------- dispatcher

export interface DispatcherOptions {
  pool?: Pool;
  config?: Partial<DispatcherConfig>;
  fetch?: typeof fetch;
  now?: () => number;
  readImage?: (path: string) => Promise<Buffer>;
  upstreamNames?: UpstreamNames;
  log?: (msg: string) => void;
  /** Re-queue items left PROCESSING by a previous run (default true). */
  recover?: boolean;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class Dispatcher {
  readonly cfg: DispatcherConfig;
  readonly pool: Pool;
  private readonly ownPool: boolean;
  private readonly deps: SendDeps;
  private readonly readImage: (path: string) => Promise<Buffer>;
  private readonly names: UpstreamNames;
  private readonly log: (msg: string) => void;
  private readonly recover: boolean;
  private running = false;
  private loops: Promise<void>[] = [];
  private namesRefreshedAt = 0;
  private lastClaimError = 0;

  constructor(opts: DispatcherOptions = {}) {
    this.cfg = { ...configFromEnv(), ...opts.config };
    this.ownPool = !opts.pool;
    this.pool = opts.pool ?? new pg.Pool({ connectionString: process.env.DATABASE_URL, max: this.cfg.workers + 2 });
    this.deps = { fetch: opts.fetch ?? fetch, now: opts.now ?? Date.now };
    this.readImage = opts.readImage ?? ((p) => readFile(p));
    this.names = opts.upstreamNames ?? new UpstreamNames();
    this.log = opts.log ?? ((m) => console.log(`[dispatcher] ${m}`));
    this.recover = opts.recover ?? true;
  }

  get isRunning(): boolean {
    return this.running;
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    if (this.recover) {
      try {
        await recoverInterrupted(this.pool);
      } catch (e) {
        this.log(`recover failed: ${(e as Error).message}`);
      }
    }
    await this.refreshNames(true);
    this.loops = Array.from({ length: this.cfg.workers }, (_, i) => this.worker(i));
    this.log(`started ${this.cfg.workers} workers → ${this.cfg.url}`);
  }

  /** Stop claiming; resolves when every in-flight item is finished. */
  async stop(): Promise<void> {
    this.running = false;
    await Promise.all(this.loops);
    this.loops = [];
    if (this.ownPool) await this.pool.end();
  }

  private async worker(n: number): Promise<void> {
    while (this.running) {
      let item: ClaimedItem | null = null;
      try {
        item = await claimNext(this.pool);
      } catch (e) {
        if (Date.now() - this.lastClaimError > 10_000) this.log(`worker ${n}: claim failed: ${(e as Error).message}`);
        this.lastClaimError = Date.now();
      }
      if (!item) {
        await sleep(this.cfg.pollMs);
        continue;
      }
      try {
        await this.processItem(item);
      } catch (e) {
        this.log(`worker ${n}: item ${item.id} failed: ${(e as Error).message}`);
        await this.pool
          .query(
            `UPDATE items SET status = 'ERROR', original_status = COALESCE(original_status, 'ERROR'),
                    last_error = $2, finished_at = now()
              WHERE id = $1 AND status = 'PROCESSING'`,
            [item.id, `dispatcher: ${(e as Error).message}`],
          )
          .catch(() => {});
      }
    }
  }

  /** Send one claimed item until it succeeds or G5 gives up. attempts is already counted for the first send. */
  async processItem(item: ClaimedItem): Promise<void> {
    let image: ImagePayload | null = null;
    let imageError: string | null = null;
    try {
      image = await encodeImage(await this.readImage(resolveStoragePath(item.storage_path, this.cfg.uploadDir)), this.cfg);
    } catch (e) {
      imageError = `image: ${(e as Error).message}`;
    }

    for (let attempt = item.attempts; ; ) {
      const r: SendResult = image
        ? await sendOnce(this.cfg, this.deps, item, attempt, image)
        : { ok: false, httpStatus: null, upstream: null, requestId: null, latencyMs: 0, upstreamOk: false, error: imageError, parsed: null };
      await this.recordAttempt(item.id, attempt, r);
      await this.recordUpstream(r);

      if (r.ok && r.parsed?.ok) {
        await this.saveResult(item, attempt, r);
        return;
      }
      if (afterFailure(attempt) === 'ERROR') {
        await this.saveError(item, attempt, r);
        return;
      }
      attempt += 1;
      const still = await this.pool.query(
        `UPDATE items SET attempts = $2, x_upstream = $3, x_request_id = $4, last_error = $5
          WHERE id = $1 AND status = 'PROCESSING'`,
        [item.id, attempt, r.upstream, r.requestId, r.error],
      );
      if (!still.rowCount) return; // removed by /api/test/reset meanwhile
      if (this.cfg.retryDelayMs > 0) await sleep(this.cfg.retryDelayMs);
    }
  }

  private async saveResult(item: ClaimedItem, attempt: number, r: SendResult): Promise<void> {
    const p = r.parsed;
    if (!p?.ok) return;
    const status: FinalStatus = evaluateStatus({
      pPct: p.pPct,
      shortSide: item.short_side,
      cloudPx: item.cloud_px,
      totalPx: item.total_px,
    });
    await this.pool.query(
      `UPDATE items SET status = $2, original_status = COALESCE(original_status, $2), attempts = $3,
              label = $4, conf_pct = $5, p_pct = $6, summary_th = $7, summary_len = $8, raw = $9,
              x_upstream = $10, x_request_id = $11, last_error = NULL, finished_at = now()
        WHERE id = $1 AND status = 'PROCESSING'`,
      [item.id, status, attempt, p.label, p.confPct, p.pPct, p.summaryTh, p.summaryLen, JSON.stringify(p.raw), r.upstream, r.requestId],
    );
  }

  private async saveError(item: ClaimedItem, attempt: number, r: SendResult): Promise<void> {
    const raw: RawAnswer | null = r.parsed && !r.parsed.ok ? r.parsed.raw : null;
    await this.pool.query(
      `UPDATE items SET status = 'ERROR', original_status = COALESCE(original_status, 'ERROR'), attempts = $2,
              raw = $3, x_upstream = $4, x_request_id = $5, last_error = $6, finished_at = now()
        WHERE id = $1 AND status = 'PROCESSING'`,
      [item.id, attempt, raw ? JSON.stringify(raw) : null, r.upstream, r.requestId, r.error],
    );
  }

  private async recordAttempt(itemId: string, attempt: number, r: SendResult): Promise<void> {
    try {
      await this.pool.query(
        `INSERT INTO attempts (item_id, attempt_no, http_status, x_upstream, x_request_id, latency_ms)
         SELECT $1, $2, $3, $4, $5, $6 WHERE EXISTS (SELECT 1 FROM items WHERE id = $1)`,
        [itemId, attempt, r.httpStatus, r.upstream, r.requestId, Math.round(r.latencyMs)],
      );
    } catch (e) {
      this.log(`attempt log for ${itemId} failed: ${(e as Error).message}`);
    }
  }

  private async refreshNames(force = false): Promise<void> {
    if (!force && Date.now() - this.namesRefreshedAt < 15_000) return;
    this.namesRefreshedAt = Date.now();
    try {
      const rows = await this.pool.query<{ upstream: string }>('SELECT upstream FROM upstream_stats');
      await this.names.refresh(rows.rows.map((r) => r.upstream));
    } catch (e) {
      this.log(`upstream names refresh failed: ${(e as Error).message}`);
    }
  }

  /**
   * upstream_stats counts every HTTP answer by the server that gave it (the last address in
   * X-Upstream). Servers NGINX tried before it did not answer, so they only get last_fail_at.
   */
  private async recordUpstream(r: SendResult): Promise<void> {
    const hops = splitUpstream(r.upstream);
    if (!hops.length) return;
    await this.refreshNames();
    try {
      for (const addr of hops.slice(0, -1)) {
        await this.pool.query(
          `INSERT INTO upstream_stats (upstream, last_fail_at) VALUES ($1, now())
           ON CONFLICT (upstream) DO UPDATE SET last_fail_at = now()`,
          [this.names.keyFor(addr)],
        );
      }
      if (r.httpStatus == null) return;
      await this.pool.query(
        `INSERT INTO upstream_stats (upstream, response_count, last_response_at, last_ok_at, last_fail_at)
         VALUES ($1, 1, now(), CASE WHEN $2::boolean THEN now() END, CASE WHEN $2::boolean THEN NULL ELSE now() END)
         ON CONFLICT (upstream) DO UPDATE SET
           response_count = upstream_stats.response_count + 1,
           last_response_at = EXCLUDED.last_response_at,
           last_ok_at = COALESCE(EXCLUDED.last_ok_at, upstream_stats.last_ok_at),
           last_fail_at = COALESCE(EXCLUDED.last_fail_at, upstream_stats.last_fail_at)`,
        [this.names.keyFor(hops[hops.length - 1]), r.upstreamOk],
      );
    } catch (e) {
      this.log(`upstream_stats update failed: ${(e as Error).message}`);
    }
  }
}

// ---------------------------------------------------------------- singleton for the web server

const g = globalThis as typeof globalThis & { __stormeyeDispatcher?: Dispatcher };

/** Start the shared Dispatcher once per process (no-op when DISPATCHER_DISABLED=1). */
export async function startDispatcher(opts: DispatcherOptions = {}): Promise<Dispatcher | null> {
  if (process.env.DISPATCHER_DISABLED === '1') return null;
  if (!g.__stormeyeDispatcher) {
    g.__stormeyeDispatcher = new Dispatcher(opts);
    await g.__stormeyeDispatcher.start();
  }
  return g.__stormeyeDispatcher;
}

export async function stopDispatcher(): Promise<void> {
  const d = g.__stormeyeDispatcher;
  g.__stormeyeDispatcher = undefined;
  if (d) await d.stop();
}

export function getDispatcher(): Dispatcher | null {
  return g.__stormeyeDispatcher ?? null;
}

/** dispatcher_state.paused (used by POST /api/test/dispatcher). In-flight items still finish. */
export async function setPaused(pool: Pool, paused: boolean): Promise<void> {
  await pool.query('UPDATE dispatcher_state SET paused = $1 WHERE id = 1', [paused]);
}
