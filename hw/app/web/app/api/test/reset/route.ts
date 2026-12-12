import { NextResponse } from 'next/server';
import { resetAll, testApiDenied } from '@/lib/test-api';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const denied = testApiDenied(req);
  if (denied) return denied;
  await resetAll();
  return NextResponse.json({ ok: true });
}
