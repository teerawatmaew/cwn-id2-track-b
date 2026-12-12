import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/session';
import { homePath } from '@/lib/access';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'not logged in' }, { status: 401 });
  return NextResponse.json({ user, home: homePath(user.role) });
}
