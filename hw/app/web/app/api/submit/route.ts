// FR-02 / FR-03: POST multipart (files[] · urgent). The whole batch is checked first (G1 · G3 · G2,
// with S and cloud pixels read from the real pixels), then G6 runs under an advisory lock in the
// same transaction as the INSERTs. Any rejection saves nothing.
import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { tx, QUEUE_LOCK_KEY } from '@/lib/db';
import { apiUser } from '@/lib/session';
import { checkBatchSize, checkQueueCap } from '@/lib/rules';
import { checkImageFile } from '@/lib/image';
import type { ImageStats } from '@/lib/image';
import { baseName, removeBatchUploads, saveUpload, uploadPath } from '@/lib/uploads';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const TRUE = new Set(['1', 'true', 'on', 'yes']);

class QueueFull extends Error {
  constructor(readonly retryAfter: number) {
    super('queue full');
  }
}

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  const auth = await apiUser('submit');
  if (auth.deny) return auth.deny;
  const user = auth.user;
  if (!user.unit_code) return bad('บัญชีนี้ไม่มีหน่วยงาน', 403);

  const form = await req.formData().catch(() => null);
  if (!form) return bad('ต้องส่งแบบ multipart/form-data');
  const files = [...form.getAll('files'), ...form.getAll('files[]'), ...form.getAll('file')].filter(
    (f): f is File => typeof f === 'object' && f !== null && 'arrayBuffer' in f,
  );
  const urgent = TRUE.has(String(form.get('urgent') ?? '').toLowerCase());

  // G1 · G3
  const sizeError = checkBatchSize(files.length, urgent);
  if (sizeError) return bad(sizeError);

  // G2 for every file, plus S · W · P from the decoded pixels.
  const accepted: { name: string; buf: Buffer; stats: ImageStats }[] = [];
  for (const f of files) {
    const name = baseName(f.name || 'image');
    const buf = Buffer.from(await f.arrayBuffer());
    const check = await checkImageFile(name, buf);
    if (!check.ok) return bad(check.error);
    accepted.push({ name, buf, stats: check.stats });
  }

  const batchId = randomUUID();
  try {
    await tx(async (c) => {
      await c.query('SELECT pg_advisory_xact_lock($1)', [QUEUE_LOCK_KEY]);
      // G6: P = normal items QUEUED + PROCESSING across the system; urgent batches skip the cap.
      if (!urgent) {
        const { rows } = await c.query<{ p: number }>(
          `SELECT count(*)::int AS p FROM items WHERE NOT urgent AND status IN ('QUEUED', 'PROCESSING')`,
        );
        const cap = checkQueueCap(rows[0].p, accepted.length, urgent);
        if (!cap.ok) throw new QueueFull(cap.retryAfter);
      }
      const { rows: clock } = await c.query<{ ts: Date; d: string }>(
        `SELECT clock_timestamp() AS ts, to_char(clock_timestamp() AT TIME ZONE 'Asia/Bangkok', 'YYYY-MM-DD') AS d`,
      );
      const { ts, d } = clock[0];
      await c.query(
        `INSERT INTO batches (id, unit_code, submitted_by, urgent, item_count, created_at) VALUES ($1, $2, $3, $4, $5, $6)`,
        [batchId, user.unit_code, user.id, urgent, accepted.length, ts],
      );
      for (const a of accepted) {
        const itemId = randomUUID();
        const file = uploadPath(batchId, itemId, a.stats.type);
        await saveUpload(file, a.buf);
        await c.query(
          `INSERT INTO items (id, batch_id, unit_code, submit_date, original_filename, size_bytes, storage_path,
                              short_side, cloud_px, total_px, urgent, status, attempts, created_at)
           VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, $9, $10, $11, 'QUEUED', 0, $12)`,
          [
            itemId, batchId, user.unit_code, d, a.name, a.buf.length, file,
            a.stats.shortSide, a.stats.cloudPx.toString(), a.stats.totalPx.toString(), urgent, ts,
          ],
        );
      }
    });
  } catch (err) {
    await removeBatchUploads(batchId).catch(() => {});
    if (err instanceof QueueFull) {
      return NextResponse.json(
        { error: `คิวงานปกติเต็ม กรุณาส่งใหม่ในอีก ${err.retryAfter} วินาที`, retryAfter: err.retryAfter },
        { status: 429, headers: { 'Retry-After': String(err.retryAfter) } },
      );
    }
    console.error('[submit] failed', err);
    return bad('บันทึกชุดไม่สำเร็จ', 500);
  }

  return NextResponse.json(
    { ok: true, id: batchId, batchId, count: accepted.length, urgent, redirect: `/batches/${batchId}` },
    { status: 201 },
  );
}
