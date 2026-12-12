// FR-01: POST {username, password} (JSON or form) → session cookie (HttpOnly · SameSite=Lax).
import { NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { verifyPassword } from '@/lib/password';
import { createSession, sessionCookie } from '@/lib/session';
import { homePath } from '@/lib/access';
import type { Role } from '@/lib/access';

export const dynamic = 'force-dynamic';

async function readCredentials(req: Request): Promise<{ username: string; password: string; form: boolean }> {
  const type = req.headers.get('content-type') ?? '';
  if (type.includes('application/json')) {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    return { username: String(body.username ?? ''), password: String(body.password ?? ''), form: false };
  }
  const form = await req.formData().catch(() => null);
  return { username: String(form?.get('username') ?? ''), password: String(form?.get('password') ?? ''), form: true };
}

export async function POST(req: Request) {
  const { username, password, form } = await readCredentials(req);
  const [row] = await query<{ id: number; username: string; password_hash: string; role: Role; unit_code: string | null }>(
    `SELECT id, username, password_hash, role, unit_code FROM users WHERE username = $1`,
    [username.trim()],
  );
  const ok = await verifyPassword(password, row?.password_hash);
  if (!row || !ok) {
    if (form) return NextResponse.redirect(new URL('/login?error=1', req.url), 303);
    return NextResponse.json({ error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' }, { status: 401 });
  }
  const token = await createSession(row.id);
  const user = { id: row.id, username: row.username, role: row.role, unit_code: row.unit_code };
  const home = homePath(row.role);
  const res = form ? NextResponse.redirect(new URL(home, req.url), 303) : NextResponse.json({ ok: true, user, home });
  res.cookies.set(sessionCookie(token));
  return res;
}
