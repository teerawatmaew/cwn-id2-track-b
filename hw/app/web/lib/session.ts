// Cookie sessions: a random token in an HttpOnly SameSite=Lax cookie, only its SHA-256 in `sessions`.
import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { NextResponse } from 'next/server';
import { query } from './db';
import { apiAccess, pageAccess } from './access';
import type { Action, Role, SessionUser } from './access';

export const SESSION_COOKIE = 'stormeye_session';
export const SESSION_TTL_S = 12 * 60 * 60;

export interface User extends SessionUser {
  id: number;
  username: string;
  role: Role;
  unit_code: string | null;
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export async function createSession(userId: number): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await query(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))`, [
    sha256(token),
    userId,
    SESSION_TTL_S,
  ]);
  await query(`DELETE FROM sessions WHERE expires_at < now()`);
  return token;
}

export async function destroySession(token: string | undefined): Promise<void> {
  if (token) await query(`DELETE FROM sessions WHERE token_hash = $1`, [sha256(token)]);
}

export async function userFromToken(token: string | undefined | null): Promise<User | null> {
  if (!token) return null;
  const rows = await query<User>(
    `SELECT u.id, u.username, u.role, u.unit_code
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [sha256(token)],
  );
  return rows[0] ?? null;
}

/** Cookie attributes for Set-Cookie (NextResponse.cookies.set). */
export function sessionCookie(token: string) {
  return {
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: SESSION_TTL_S,
    secure: process.env.COOKIE_SECURE === '1',
  };
}

export function clearedCookie() {
  return { ...sessionCookie(''), maxAge: 0 };
}

/** Current user in a Server Component, route handler or server action. */
export async function currentUser(): Promise<User | null> {
  const jar = await cookies();
  return userFromToken(jar.get(SESSION_COOKIE)?.value);
}

/**
 * Page guard (G12) for Server Components: redirects to /login when logged out.
 * Returns `{ user, forbidden }`; render a 403 message when `forbidden` is true
 * (middleware.ts already answers HTTP 403 before the page renders).
 */
export async function pageUser(path: string): Promise<{ user: User | null; forbidden: boolean }> {
  const user = await currentUser();
  const access = pageAccess(user, path);
  if (access === '/login') redirect('/login');
  return { user, forbidden: access === 403 };
}

/** API guard (G12): the user, or a 401 / 403 JSON response to return as is. */
export async function apiUser(action: Action): Promise<{ user: User; deny?: undefined } | { user?: undefined; deny: NextResponse }> {
  const user = await currentUser();
  const code = apiAccess(user, action);
  if (code === 401) return { deny: NextResponse.json({ error: 'กรุณาเข้าสู่ระบบ' }, { status: 401 }) };
  if (code === 403) return { deny: NextResponse.json({ error: 'ไม่มีสิทธิ์' }, { status: 403 }) };
  return { user: user! };
}
