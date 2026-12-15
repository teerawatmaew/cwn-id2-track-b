import Forbidden from '@/components/Forbidden';
import BatchLive from '@/components/BatchLive';
import { pageUser } from '@/lib/session';
import { getBatch } from '@/lib/report-data';

export const dynamic = 'force-dynamic';

export default async function BatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, forbidden } = await pageUser(`/batches/${id}`);
  if (forbidden || !user) return <Forbidden />;
  const batch = await getBatch(id, user);
  if (batch === 'forbidden') return <Forbidden />;
  if (batch === 'missing')
    return (
      <div className="card" data-testid="batch-missing">
        <h1>ไม่พบชุดงาน</h1>
      </div>
    );
  return (
    <>
      <h1>
        ชุดงาน <span className="mono">{batch.id}</span> · {batch.unit}
        {batch.urgent ? ' · ด่วน' : ''}
      </h1>
      <BatchLive
        initial={JSON.parse(JSON.stringify(batch))}
        canOverride={user.username === 'reviewer1'}
        showTrace={process.env.AI_MODE === 'gpu'}
      />
    </>
  );
}
