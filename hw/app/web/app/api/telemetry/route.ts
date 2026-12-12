// FR-11: pending normal items (QUEUED + PROCESSING) and per-upstream state/count. admin only.
import { NextResponse } from 'next/server';
import { apiUser } from '@/lib/session';
import { getTelemetry } from '@/lib/report-data';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await apiUser('telemetry');
  if (auth.deny) return auth.deny;
  return NextResponse.json(await getTelemetry(), { headers: { 'Cache-Control': 'no-store' } });
}
