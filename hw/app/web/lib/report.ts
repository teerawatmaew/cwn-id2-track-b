// Daily report per unit: G9 (OK rate, round half up to 1 decimal, NA when the divisor is 0),
// G10 (red when the rounded rate < 50.0) and G11 (CSV). Rates are kept as integer tenths
// of a percent (rate10) so no floating point touches the rounding.
import { G10_RED_BELOW_RATE10 } from './rules';

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000; // Asia/Bangkok is UTC+7 all year

/** Submit date (YYYY-MM-DD) in Asia/Bangkok. */
export function bangkokDate(at: Date | string | number = new Date()): string {
  const d = new Date(at);
  return new Date(d.getTime() + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
}

/** rate10 = ⌊(2000·OK + D) / (2·D)⌋ with D = OK + WARN + ALERT; null when D = 0. */
export function rate10(ok: number, warn: number, alert: number): number | null {
  const d = ok + warn + alert;
  if (d === 0) return null;
  return Math.floor((2000 * ok + d) / (2 * d));
}

/** "70.0" · "6.3" · "NA". */
export function formatRate(r10: number | null): string {
  if (r10 === null) return 'NA';
  return `${Math.floor(r10 / 10)}.${r10 % 10}`;
}

/** G10: red when the rounded rate is below 50.0; NA is never red. */
export function alertOf(r10: number | null): 'red' | 'none' {
  return r10 !== null && r10 < G10_RED_BELOW_RATE10 ? 'red' : 'none';
}

export interface ReportRow {
  unit: string;
  total: number;
  ok: number;
  warn: number;
  alert: number;
  invalid: number;
  error: number;
  rate10: number | null;
  okRate: string;
  alertFlag: 'red' | 'none';
}

export interface StatusCount {
  unit: string;
  status: string;
  count: number | string;
}

/**
 * Build one row per unit from (unit, current status, count) tuples of one day.
 * Statuses other than the 5 final ones (QUEUED · PROCESSING) are not counted.
 */
export function buildReport(units: string[], counts: StatusCount[]): ReportRow[] {
  return units.map((unit) => {
    const n = { OK: 0, WARN: 0, ALERT: 0, INVALID: 0, ERROR: 0 } as Record<string, number>;
    for (const c of counts) if (c.unit === unit && c.status in n) n[c.status] += Number(c.count);
    const r10 = rate10(n.OK, n.WARN, n.ALERT);
    return {
      unit,
      total: n.OK + n.WARN + n.ALERT + n.INVALID + n.ERROR,
      ok: n.OK,
      warn: n.WARN,
      alert: n.ALERT,
      invalid: n.INVALID,
      error: n.ERROR,
      rate10: r10,
      okRate: formatRate(r10),
      alertFlag: alertOf(r10),
    };
  });
}

export const CSV_HEADER = 'date,unit,total,ok,warn,alert,invalid,error,ok_rate';

/** G11: CSV with the header line and one line per row (same numbers as report-row). */
export function reportCsv(date: string, rows: ReportRow[]): string {
  const lines = rows.map((r) => [date, r.unit, r.total, r.ok, r.warn, r.alert, r.invalid, r.error, r.okRate].join(','));
  return [CSV_HEADER, ...lines].join('\n') + '\n';
}
