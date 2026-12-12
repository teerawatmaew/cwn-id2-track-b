import Forbidden from '@/components/Forbidden';
import TelemetryLive from '@/components/TelemetryLive';
import { pageUser } from '@/lib/session';
import { getTelemetry } from '@/lib/report-data';

export const dynamic = 'force-dynamic';

export default async function TelemetryPage() {
  const { forbidden } = await pageUser('/telemetry');
  if (forbidden) return <Forbidden />;
  return (
    <>
      <h1>สถานะระบบ</h1>
      <TelemetryLive initial={JSON.parse(JSON.stringify(await getTelemetry()))} />
    </>
  );
}
