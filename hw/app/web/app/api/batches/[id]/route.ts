// FR-08: batch summary (counts per status + top 3 summary_th by p_pct desc, seq asc) and its items.
import { NextResponse } from 'next/server';
import { apiUser } from '@/lib/session';
import { getBatch } from '@/lib/report-data';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await apiUser('viewResults');
  if (auth.deny) return auth.deny;
  const batch = await getBatch((await params).id, auth.user);
  if (batch === 'missing') return NextResponse.json({ error: 'ไม่พบชุดงาน' }, { status: 404 });
  if (batch === 'forbidden') return NextResponse.json({ error: 'ไม่มีสิทธิ์' }, { status: 403 });
  return NextResponse.json(batch);
}
