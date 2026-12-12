'use client';
import { useRef, useState } from 'react';

export default function SubmitForm() {
  const fileRef = useRef<HTMLInputElement>(null);
  const urgentRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function send() {
    const files = Array.from(fileRef.current?.files ?? []);
    setError('');
    if (files.length === 0) {
      setError('กรุณาเลือกไฟล์ภาพอย่างน้อย 1 ไฟล์');
      return;
    }
    const fd = new FormData();
    for (const f of files) fd.append('files', f);
    fd.append('urgent', urgentRef.current?.checked ? 'true' : 'false');
    setBusy(true);
    try {
      const res = await fetch('/api/submit', { method: 'POST', body: fd });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.redirect) {
        window.location.href = body.redirect;
        return;
      }
      const retry = res.headers.get('Retry-After');
      setError((body.error || 'ส่งงานไม่สำเร็จ') + (res.status === 429 && retry ? ` (ลองใหม่ได้ในอีก ${retry} วินาที)` : ''));
    } catch {
      setError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
    }
    setBusy(false);
  }

  return (
    <div className="form card">
      <label>
        ไฟล์ภาพ (JPG / PNG)
        <input ref={fileRef} type="file" multiple accept="image/png,image/jpeg" data-testid="submit-files" />
      </label>
      <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <input ref={urgentRef} type="checkbox" data-testid="submit-urgent" />
        ชุดด่วน (1–5 ไฟล์)
      </label>
      {error && (
        <div className="error" data-testid="submit-error" role="alert">
          {error}
        </div>
      )}
      <button type="button" data-testid="submit-send" onClick={send} disabled={busy}>
        ส่งงาน
      </button>
    </div>
  );
}
