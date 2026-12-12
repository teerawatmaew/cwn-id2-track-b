// Read models shared by API routes and Server Components: results, batch summary, daily report,
// telemetry. Every query that returns items is filtered by the G12 unit scope of the user.
import { query } from './db';
import { bangkokDate, buildReport, reportCsv } from './report';
import type { ReportRow } from './report';
import { unitScope, canSeeUnit } from './access';
import type { SessionUser } from './access';
import { FINAL_STATUSES } from './rules';

export interface ResultRow {
  id: string;
  batch_id: string;
  item: string;
  unit: string;
  urgent: boolean;
  status: string;
  original_status: string | null;
  seq: number | null;
  attempts: number;
  upstream: string | null;
  request_id: string | null;
  label: string | null;
  p_pct: number | null;
  summary_th: string | null;
  submit_date: string;
  created_at: Date;
  finished_at: Date | null;
}

const RESULT_COLS = `
  i.id, i.batch_id, i.original_filename AS item, i.unit_code AS unit, i.urgent, i.status, i.original_status,
  i.seq, i.attempts, i.x_upstream AS upstream, i.x_request_id AS request_id, i.label, i.p_pct, i.summary_th,
  to_char(i.submit_date, 'YYYY-MM-DD') AS submit_date, i.created_at, i.finished_at`;

/** Every item the user may see, newest first, no paging (FR-07). */
export async function listResults(user: SessionUser | null): Promise<ResultRow[]> {
  const scope = unitScope(user);
  if (scope === false) return [];
  return query<ResultRow>(
    `SELECT ${RESULT_COLS} FROM items i
      WHERE ($1::text IS NULL OR i.unit_code = $1)
      ORDER BY i.created_at DESC, i.enqueue_order DESC`,
    [scope],
  );
}

export interface BatchSummary {
  id: string;
  unit: string;
  urgent: boolean;
  item_count: number;
  created_at: Date;
  counts: Record<string, number>; // QUEUED · PROCESSING · OK · WARN · ALERT · INVALID · ERROR
  done: boolean;
  top: { id: string; item: string; p_pct: number; seq: number | null; summary_th: string | null }[];
  items: ResultRow[];
}

/** FR-08 batch summary, or 'missing' / 'forbidden'. */
export async function getBatch(id: string, user: SessionUser | null): Promise<BatchSummary | 'missing' | 'forbidden'> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return 'missing';
  const [batch] = await query<{ id: string; unit: string; urgent: boolean; item_count: number; created_at: Date }>(
    `SELECT id, unit_code AS unit, urgent, item_count, created_at FROM batches WHERE id = $1`,
    [id],
  );
  if (!batch) return 'missing';
  if (!canSeeUnit(user, batch.unit)) return 'forbidden';
  const counts: Record<string, number> = { QUEUED: 0, PROCESSING: 0, OK: 0, WARN: 0, ALERT: 0, INVALID: 0, ERROR: 0 };
  for (const r of await query<{ status: string; n: number }>(
    `SELECT status, count(*)::int AS n FROM items WHERE batch_id = $1 GROUP BY status`,
    [id],
  )) {
    counts[r.status] = r.n;
  }
  const top = await query<BatchSummary['top'][number]>(
    `SELECT id, original_filename AS item, p_pct, seq, summary_th FROM items
      WHERE batch_id = $1 AND p_pct IS NOT NULL
      ORDER BY p_pct DESC, seq ASC NULLS LAST, enqueue_order ASC LIMIT 3`,
    [id],
  );
  const items = await query<ResultRow>(
    `SELECT ${RESULT_COLS} FROM items i WHERE i.batch_id = $1 ORDER BY i.enqueue_order ASC`,
    [id],
  );
  return { ...batch, counts, done: counts.QUEUED + counts.PROCESSING === 0, top, items };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** YYYY-MM-DD from the query string, or today in Asia/Bangkok. */
export function reportDate(raw: string | null | undefined): string | null {
  if (!raw) return bangkokDate();
  if (!DATE_RE.test(raw)) return null;
  const d = new Date(raw + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === raw ? raw : null;
}

/** G9–G10 rows (one per unit) for a submit date, after overrides (current status). */
export async function getReport(date: string): Promise<ReportRow[]> {
  const units = (await query<{ code: string }>(`SELECT code FROM units ORDER BY code`)).map((u) => u.code);
  const counts = await query<{ unit: string; status: string; count: number }>(
    `SELECT unit_code AS unit, status, count(*)::int AS count FROM items
      WHERE submit_date = $1::date AND status = ANY($2::text[])
      GROUP BY unit_code, status`,
    [date, FINAL_STATUSES],
  );
  return buildReport(units, counts);
}

/** G11 CSV for a submit date. */
export async function getReportCsv(date: string): Promise<string> {
  return reportCsv(date, await getReport(date));
}

export interface UpstreamRow {
  upstream: string;
  state: 'up' | 'down';
  count: number;
  last_response_at: string | null;
}

export interface Telemetry {
  pending: number; // normal items QUEUED + PROCESSING (same P as G6)
  pending_urgent: number;
  paused: boolean;
  upstreams: UpstreamRow[];
  at: string;
}

const RECENT_MS = 30_000;

export async function getTelemetry(): Promise<Telemetry> {
  const [q] = await query<{ pending: number; pending_urgent: number }>(
    `SELECT count(*) FILTER (WHERE NOT urgent)::int AS pending, count(*) FILTER (WHERE urgent)::int AS pending_urgent
       FROM items WHERE status IN ('QUEUED', 'PROCESSING')`,
  );
  const [state] = await query<{ paused: boolean }>(`SELECT paused FROM dispatcher_state WHERE id = 1`);
  const stats = await query<{
    upstream: string;
    response_count: number;
    last_response_at: Date | null;
    last_ok_at: Date | null;
    last_fail_at: Date | null;
    now: Date;
  }>(`SELECT upstream, response_count, last_response_at, last_ok_at, last_fail_at, now() AS now FROM upstream_stats ORDER BY upstream`);

  // Rows that have seen traffic, padded with idle registered rows so at least 2 are listed.
  const active = stats.filter((s) => s.response_count > 0 || s.last_fail_at);
  const idle = stats.filter((s) => !active.includes(s));
  const shown = [...active, ...idle.slice(0, Math.max(0, 2 - active.length))].sort((a, b) =>
    a.upstream.localeCompare(b.upstream),
  );

  const t = (d: Date | null) => (d ? d.getTime() : 0);
  const now = stats[0]?.now ? t(stats[0].now) : Date.now();
  const recent = (s: (typeof stats)[number]) => now - t(s.last_response_at) <= RECENT_MS && !!s.last_response_at;
  const upstreams = shown.map((s): UpstreamRow => {
    const lastFailed = !!s.last_fail_at && t(s.last_fail_at) >= t(s.last_ok_at);
    const othersRecent = shown.some((o) => o !== s && recent(o));
    const down = lastFailed || (!recent(s) && othersRecent);
    return {
      upstream: s.upstream,
      state: down ? 'down' : 'up',
      count: s.response_count,
      last_response_at: s.last_response_at ? s.last_response_at.toISOString() : null,
    };
  });
  return {
    pending: q?.pending ?? 0,
    pending_urgent: q?.pending_urgent ?? 0,
    paused: !!state?.paused,
    upstreams,
    at: new Date().toISOString(),
  };
}
