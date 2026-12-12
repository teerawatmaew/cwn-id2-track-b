// G12 at page level. API routes check access themselves (401/403), so /api is not matched here.
// The session lives in PostgreSQL, which the Edge middleware cannot reach, so the role is read
// from this server's own /api/auth/me. No cookie → /login · wrong role → 403.
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { actionFor, homePath, pageAccess } from './lib/access';
import type { Role, SessionUser } from './lib/access';

const SESSION_COOKIE = 'stormeye_session';
const INTERNAL_URL = process.env.INTERNAL_URL || `http://127.0.0.1:${process.env.PORT || 3000}`;

async function lookupUser(req: NextRequest): Promise<SessionUser | null | 'unknown'> {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const res = await fetch(`${INTERNAL_URL}/api/auth/me`, {
      headers: { cookie: `${SESSION_COOKIE}=${token}` },
      cache: 'no-store',
    });
    if (res.status === 401) return null;
    if (!res.ok) return 'unknown';
    const body = (await res.json()) as { user?: { role: Role; unit_code: string | null } };
    return body.user ?? null;
  } catch {
    return 'unknown'; // let the page's own guard (lib/session.ts pageUser) decide
  }
}

const toLogin = (req: NextRequest) => NextResponse.redirect(new URL('/login', req.url));

export async function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;
  if (path === '/') {
    const user = await lookupUser(req);
    if (user === 'unknown') return NextResponse.next();
    return user ? NextResponse.redirect(new URL(homePath(user.role), req.url)) : toLogin(req);
  }
  const action = actionFor(path);
  if (action === null || action === 'public') return NextResponse.next();
  const user = await lookupUser(req);
  if (user === 'unknown') return NextResponse.next();
  const access = pageAccess(user, path);
  if (access === '/login') return toLogin(req);
  if (access === 403) {
    return new NextResponse('<!doctype html><meta charset="utf-8"><title>403</title><h1>403 · ไม่มีสิทธิ์เข้าหน้านี้</h1><p><a href="/login">เข้าสู่ระบบด้วยบัญชีอื่น</a></p>', {
      status: 403,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api/|_next/|favicon\\.ico|logo\\.png|.*\\.(?:png|jpg|jpeg|svg|ico|css|js|map|txt)$).*)'],
};
