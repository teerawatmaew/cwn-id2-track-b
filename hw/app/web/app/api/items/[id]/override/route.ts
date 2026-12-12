// FR-09 / G8: reviewer changes the current status with a reason (≥ 10 code points after trim).
// `overrides` is append-only; `original_status` is never written here.
import { NextResponse } from 'next/server';
import { tx } from '@/lib/db';
import { apiUser } from '@/lib/session';
import { checkOverride } from '@/lib/rules';

export const dynamic = 'force-dynamic';

class Rejected extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await apiUser('override');
  if (auth.deny) return auth.deny;
  const id = (await params).id;
  const type = req.headers.get('content-type') ?? '';
  let body: Record<string, unknown> = {};
  if (type.includes('application/json')) body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  else {
    const form = await req.formData().catch(() => null);
    if (form) body = { status: form.get('status'), reason: form.get('reason') };
  }
  const next = typeof body.status === 'string' ? body.status.trim().toUpperCase() : body.status;
  const reason = body.reason;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'ไม่พบรายการ' }, { status: 404 });

  try {
    const item = await tx(async (c) => {
      const { rows } = await c.query<{ status: string }>(`SELECT status FROM items WHERE id = $1 FOR UPDATE`, [id]);
      if (!rows[0]) throw new Rejected(404, 'ไม่พบรายการ');
      const before = rows[0].status;
      const error = checkOverride(before, next, reason);
      if (error) throw new Rejected(400, error);
      const { rows: saved } = await c.query<{ edited_at: Date }>(
        `INSERT INTO overrides (item_id, edited_by, status_before, status_after, reason) VALUES ($1, $2, $3, $4, $5)
         RETURNING edited_at`,
        [id, auth.user.id, before, next, String(reason).trim()],
      );
      const { rows: updated } = await c.query(
        `UPDATE items SET status = $2 WHERE id = $1
         RETURNING id, original_filename AS item, unit_code AS unit, status, original_status`,
        [id, next],
      );
      // G8: show who changed it and when (stored in `overrides`).
      return {
        ...updated[0],
        status_before: before,
        edited_by: auth.user.username,
        edited_at: new Date(saved[0].edited_at).toISOString(),
      };
    });
    return NextResponse.json({ ok: true, item });
  } catch (err) {
    if (err instanceof Rejected) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error('[override] failed', err);
    return NextResponse.json({ error: 'บันทึกไม่สำเร็จ' }, { status: 500 });
  }
}
