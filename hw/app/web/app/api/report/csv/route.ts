// G11: date,unit,total,ok,warn,alert,invalid,error,ok_rate — same numbers as report-row.
import { NextResponse } from 'next/server';
import { apiUser } from '@/lib/session';
import { getReportCsv, reportDate } from '@/lib/report-data';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await apiUser('report');
  if (auth.deny) return auth.deny;
  const date = reportDate(new URL(req.url).searchParams.get('date'));
  if (!date) return NextResponse.json({ error: 'วันที่ไม่ถูกต้อง' }, { status: 400 });
  return new NextResponse(await getReportCsv(date), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="report-${date}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
