import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { clearedCookie, destroySession, SESSION_COOKIE } from '@/lib/session';

export const dynamic = 'force-dynamic';

async function logout() {
  const jar = await cookies();
  await destroySession(jar.get(SESSION_COOKIE)?.value);
}

export async function POST() {
  await logout();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(clearedCookie());
  return res;
}

export async function GET(req: Request) {
  await logout();
  const res = NextResponse.redirect(new URL('/login', req.url), 303);
  res.cookies.set(clearedCookie());
  return res;
}
