// FR-10: daily report per unit (G9 · G10) for ?date=YYYY-MM-DD (default: today, Asia/Bangkok).
import { NextResponse } from 'next/server';
import { apiUser } from '@/lib/session';
import { getReport, reportDate } from '@/lib/report-data';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await apiUser('report');
  if (auth.deny) return auth.deny;
  const date = reportDate(new URL(req.url).searchParams.get('date'));
  if (!date) return NextResponse.json({ error: 'วันที่ไม่ถูกต้อง' }, { status: 400 });
  return NextResponse.json({ date, rows: await getReport(date) });
}
