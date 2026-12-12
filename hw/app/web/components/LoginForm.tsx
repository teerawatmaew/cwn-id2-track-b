'use client';
import { useState } from 'react';

export default function LoginForm() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: f.get('username'), password: f.get('password') }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.ok) {
        window.location.href = body.home || '/';
        return;
      }
      setError(body.error || 'เข้าสู่ระบบไม่สำเร็จ');
    } catch {
      setError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
    }
    setBusy(false);
  }

  return (
    <form className="form card" onSubmit={onSubmit}>
      <label>
        ชื่อผู้ใช้
        <input type="text" name="username" data-testid="login-username" autoComplete="username" required />
      </label>
      <label>
        รหัสผ่าน
        <input type="password" name="password" data-testid="login-password" autoComplete="current-password" required />
      </label>
      {error && (
        <div className="error" data-testid="login-error" role="alert">
          {error}
        </div>
      )}
      <button type="submit" data-testid="login-submit" disabled={busy}>
        เข้าสู่ระบบ
      </button>
    </form>
  );
}
