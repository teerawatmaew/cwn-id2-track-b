'use client';
import { useEffect, useState } from 'react';

interface Tele {
  pending: number;
  pending_urgent: number;
  paused: boolean;
  upstreams: { upstream: string; state: string; count: number }[];
}

export default function TelemetryLive({ initial }: { initial: Tele }) {
  const [t, setT] = useState(initial);
  useEffect(() => {
    const id = setInterval(async () => {
      const res = await fetch('/api/telemetry', { cache: 'no-store' }).catch(() => null);
      if (res?.ok) setT(await res.json());
    }, 2000);
    return () => clearInterval(id);
  }, []);
  return (
    <>
      <div className="card">
        งานปกติที่รอประมวลผล: <strong data-testid="telemetry-pending">{t.pending}</strong>
        <span className="muted"> · ด่วนที่รอ {t.pending_urgent}</span>
      </div>
      <table>
        <thead>
          <tr>
            <th>Upstream</th>
            <th>สถานะ</th>
            <th>จำนวนคำตอบ</th>
          </tr>
        </thead>
        <tbody>
          {t.upstreams.map((u) => (
            <tr key={u.upstream} data-testid="upstream-row" data-upstream={u.upstream} data-state={u.state} data-count={u.count}>
              <td>{u.upstream}</td>
              <td>{u.state}</td>
              <td>{u.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
