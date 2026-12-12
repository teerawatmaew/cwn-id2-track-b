import { NextResponse } from 'next/server';
import { apiUser } from '@/lib/session';
import { listResults } from '@/lib/report-data';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await apiUser('viewResults');
  if (auth.deny) return auth.deny;
  return NextResponse.json({ items: await listResults(auth.user) });
}
