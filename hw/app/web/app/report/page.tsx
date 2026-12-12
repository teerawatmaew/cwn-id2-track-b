import Forbidden from '@/components/Forbidden';
import DatePicker from '@/components/DatePicker';
import { pageUser } from '@/lib/session';
import { getReport, reportDate } from '@/lib/report-data';

export const dynamic = 'force-dynamic';

export default async function ReportPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { forbidden } = await pageUser('/report');
  if (forbidden) return <Forbidden />;
  const q = (await searchParams).date;
  const date = reportDate(q) ?? reportDate(null)!;
  const rows = await getReport(date);
  return (
    <>
      <h1>รายงานประจำวัน</h1>
      <div className="card" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          วันที่ส่งงาน
          <DatePicker key={date} value={date} />
        </label>
        <a className="btn" data-testid="report-export-csv" href={`/api/report/csv?date=${date}`}>
          ส่งออก CSV
        </a>
      </div>
      <table>
        <thead>
          <tr>
            <th>หน่วยงาน</th>
            <th>ทั้งหมด</th>
            <th>OK</th>
            <th>WARN</th>
            <th>ALERT</th>
            <th>INVALID</th>
            <th>ERROR</th>
            <th>อัตรา OK (%)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.unit}
              data-testid="report-row"
              data-unit={r.unit}
              data-ok-rate={r.okRate}
              data-alert={r.alertFlag}
              data-total={r.total}
              data-n-ok={r.ok}
              data-n-warn={r.warn}
              data-n-alert={r.alert}
              data-n-invalid={r.invalid}
              data-n-error={r.error}
            >
              <td>{r.unit}</td>
              <td>{r.total}</td>
              <td>{r.ok}</td>
              <td>{r.warn}</td>
              <td>{r.alert}</td>
              <td>{r.invalid}</td>
              <td>{r.error}</td>
              <td>{r.okRate}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
