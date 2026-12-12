import ResultsLive from '@/components/ResultsLive';
import Forbidden from '@/components/Forbidden';
import { pageUser } from '@/lib/session';
import { listResults } from '@/lib/report-data';

export const dynamic = 'force-dynamic';

export default async function ResultsPage() {
  const { user, forbidden } = await pageUser('/results');
  if (forbidden || !user) return <Forbidden />;
  const rows = JSON.parse(JSON.stringify(await listResults(user)));
  return (
    <>
      <h1>ผลการประเมิน</h1>
      <ResultsLive initial={rows} canOverride={user.username === 'reviewer1'} />
    </>
  );
}
