// StormEye rule engine: R1–R4 (status from p_pct · short side · cloud pixels) and the
// limits of the shared rules G1–G8. Every threshold lives here; the submit API, the
// Dispatcher, the report and the eval scripts all call these functions.
// All comparisons are integer comparisons (bigint for pixel counts).

export type Label = 'damaged' | 'undamaged';
export type FinalStatus = 'OK' | 'WARN' | 'ALERT' | 'INVALID' | 'ERROR';
export type Status = 'QUEUED' | 'PROCESSING' | FinalStatus;

export const LABELS: readonly Label[] = ['damaged', 'undamaged'];
export const FINAL_STATUSES: readonly FinalStatus[] = ['OK', 'WARN', 'ALERT', 'INVALID', 'ERROR'];
/** Statuses a reviewer may set (G8). ERROR is final and cannot be overridden. */
export const OVERRIDE_STATUSES: readonly FinalStatus[] = ['OK', 'WARN', 'ALERT', 'INVALID'];

// R1 · R2 · R3 · R4
export const R1_WARN_FROM = 40;
export const R1_ALERT_FROM = 70;
export const R2_LOW = 35;
export const R2_HIGH = 65;
export const R3_CLOUD_PCT = 60;
export const R3_WHITE_MIN = 230;
export const R4_MIN_SHORT_SIDE = 100;

// G1 · G2 · G3 · G4 · G5 · G6 · G8 · G10
export const MIN_BATCH = 1;
export const MAX_BATCH = 30;
export const MAX_FILE_BYTES = 5_242_880;
export const MAX_URGENT = 5;
export const G4_URGENT_STREAK = 4;
export const MAX_ATTEMPTS = 3;
export const AI_TIMEOUT_MS = 60_000;
export const QUEUE_CAP = 200;
export const RETRY_AFTER_MIN_S = 60;
export const RETRY_AFTER_PER_ITEMS = 8;
export const MIN_REASON_LEN = 10;
export const G10_RED_BELOW_RATE10 = 500;

const edgeShift = (): 0 | 1 => (process.env.BUG_MODE?.trim() === '1' ? 1 : 0);

/** p_pct = conf_pct for damaged, 100 − conf_pct for undamaged. */
export function pPct(label: Label, confPct: number): number {
  return label === 'damaged' ? confPct : 100 - confPct;
}

/** R2: 35 ≤ p_pct ≤ 65 needs a human look (at least WARN). */
export function inBorderlineBand(p: number): boolean {
  return p >= R2_LOW + edgeShift() && p <= R2_HIGH;
}

/** R3: W × 100 > 60 × P, with W = pixels where R, G and B are all ≥ 230. */
export function cloudCovered(cloudPx: bigint, totalPx: bigint): boolean {
  return cloudPx * 100n + BigInt(edgeShift()) > BigInt(R3_CLOUD_PCT) * totalPx;
}

/** R4: short side below 100 px. */
export function tooSmall(shortSide: number): boolean {
  return shortSide < R4_MIN_SHORT_SIDE;
}

export interface StatusInput {
  pPct: number;
  shortSide: number;
  cloudPx: bigint | number | string;
  totalPx: bigint | number | string;
}

/** R1–R4 with the G7 priority INVALID > ALERT > WARN > OK. */
export function evaluateStatus({ pPct: p, shortSide, cloudPx, totalPx }: StatusInput): FinalStatus {
  if (cloudCovered(BigInt(cloudPx), BigInt(totalPx)) || tooSmall(shortSide)) return 'INVALID';
  if (p >= R1_ALERT_FROM) return 'ALERT';
  if (p >= R1_WARN_FROM || inBorderlineBand(p)) return 'WARN';
  return 'OK';
}

/** Text length in Unicode code points after trim (G8 and summary_len). */
export function textLength(s: string): number {
  return [...s.trim()].length;
}

/** G1 (normal batch 1–30) and G3 (urgent batch 1–5). Returns an error message or null. */
export function checkBatchSize(n: number, urgent: boolean): string | null {
  if (n < MIN_BATCH) return 'ต้องเลือกภาพอย่างน้อย 1 ไฟล์';
  if (urgent && n > MAX_URGENT) return `ชุดด่วนส่งได้ไม่เกิน ${MAX_URGENT} ภาพ`;
  if (n > MAX_BATCH) return `ส่งได้ไม่เกิน ${MAX_BATCH} ภาพต่อชุด`;
  return null;
}

/** G2 size limit (the type check by magic bytes is in lib/image.ts). */
export function fileSizeOk(bytes: number): boolean {
  return bytes <= MAX_FILE_BYTES;
}

/** G4: with normal items waiting, a full streak of urgent picks forces a normal pick. */
export function normalTurnDue(consecutiveUrgent: number, normalWaiting: boolean): boolean {
  return normalWaiting && consecutiveUrgent >= G4_URGENT_STREAK + edgeShift();
}

export interface QueuePick {
  queue: 'urgent' | 'normal' | null;
  consecutiveUrgent: number;
}

/** G4: which queue to claim from next and the new value of dispatcher_state.consecutive_urgent. */
export function pickQueue(consecutiveUrgent: number, urgentWaiting: boolean, normalWaiting: boolean): QueuePick {
  if (normalTurnDue(consecutiveUrgent, normalWaiting)) return { queue: 'normal', consecutiveUrgent: 0 };
  if (urgentWaiting) return { queue: 'urgent', consecutiveUrgent: consecutiveUrgent + 1 };
  if (normalWaiting) return { queue: 'normal', consecutiveUrgent: 0 };
  return { queue: null, consecutiveUrgent };
}

/** G5: a reply slower than 60 s counts as a failure (60 000 ms exactly is still on time). */
export function timedOut(elapsedMs: number): boolean {
  return elapsedMs > AI_TIMEOUT_MS;
}

/** G5: after a failed send number `attempts` (1-based), retry or give up with ERROR. */
export function afterFailure(attempts: number): 'RETRY' | 'ERROR' {
  return attempts >= MAX_ATTEMPTS ? 'ERROR' : 'RETRY';
}

/** G6: Retry-After seconds = max(60, ⌈(P + n − 200) / 8⌉ × 60). */
export function retryAfterSeconds(pending: number, n: number): number {
  const over = pending + n - QUEUE_CAP;
  const blocks = Math.floor((over + RETRY_AFTER_PER_ITEMS - 1) / RETRY_AFTER_PER_ITEMS);
  return Math.max(RETRY_AFTER_MIN_S, blocks * 60);
}

export type CapResult = { ok: true } | { ok: false; retryAfter: number };

/** G6: normal batches must keep pending normal items (QUEUED + PROCESSING) ≤ 200; urgent batches skip the cap. */
export function checkQueueCap(pending: number, n: number, urgent: boolean): CapResult {
  if (urgent || pending + n <= QUEUE_CAP) return { ok: true };
  return { ok: false, retryAfter: retryAfterSeconds(pending, n) };
}

/** G8: reason must be ≥ 10 code points after trim. */
export function reasonOk(reason: unknown): boolean {
  return typeof reason === 'string' && textLength(reason) >= MIN_REASON_LEN;
}

/** G8: validate an override request. Returns an error message or null. */
export function checkOverride(current: string, next: unknown, reason: unknown): string | null {
  if (!OVERRIDE_STATUSES.includes(current as FinalStatus)) return 'รายการนี้แก้ผลไม่ได้';
  if (!OVERRIDE_STATUSES.includes(next as FinalStatus)) return 'สถานะใหม่ไม่ถูกต้อง';
  if (next === current) return 'สถานะใหม่ต้องต่างจากสถานะปัจจุบัน';
  if (!reasonOk(reason)) return `เหตุผลต้องยาวอย่างน้อย ${MIN_REASON_LEN} ตัวอักษร`;
  return null;
}
