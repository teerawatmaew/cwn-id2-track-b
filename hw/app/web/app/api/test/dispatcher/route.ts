// POST {"paused": true|false} → pause or resume the Dispatcher (dispatcher_state.paused).
import { NextResponse } from 'next/server';
import { setPaused, testApiDenied } from '@/lib/test-api';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const denied = testApiDenied(req);
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as { paused?: unknown } | null;
  if (typeof body?.paused !== 'boolean') {
    return NextResponse.json({ error: 'body ต้องเป็น {"paused": true|false}' }, { status: 400 });
  }
  return NextResponse.json({ ok: true, paused: await setPaused(body.paused) });
}
