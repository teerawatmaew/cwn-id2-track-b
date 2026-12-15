'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

export interface Row {
  id: string;
  batch_id: string;
  item: string;
  unit: string;
  urgent: boolean;
  status: string;
  original_status: string | null;
  seq: number | null;
  attempts: number;
  upstream: string | null;
  request_id: string | null;
  label: string | null;
  p_pct: number | null;
  summary_th: string | null;
}

const OVERRIDABLE = ['OK', 'WARN', 'ALERT', 'INVALID'];

/** Result rows (newest first, no paging) with the reviewer's override dialog. `refresh` re-reads rows. */
export default function ResultsTable({
  initial,
  canOverride,
  refresh,
  pollMs = 0,
  onChanged,
  showTrace = false,
}: {
  initial: Row[];
  canOverride: boolean;
  refresh: () => Promise<Row[] | null>;
  pollMs?: number;
  onChanged?: () => void;
  /** AI_MODE=gpu: print upstream · request_id under the file name (GPU scene gpu-e2e checks them in nginx_access.log). */
  showTrace?: boolean;
}) {
  const [rows, setRows] = useState(initial);
  const [target, setTarget] = useState<Row | null>(null);

  const reload = useCallback(async () => {
    const next = await refresh().catch(() => null);
    if (next) setRows(next);
    onChanged?.();
  }, [refresh, onChanged]);

  useEffect(() => setRows(initial), [initial]);
  useEffect(() => {
    if (!pollMs) return;
    const t = setInterval(() => {
      if (!target) reload();
    }, pollMs);
    return () => clearInterval(t);
  }, [pollMs, reload, target]);

  return (
    <>
      <table>
        <thead>
          <tr>
            <th>ไฟล์</th>
            <th>หน่วยงาน</th>
            <th>ด่วน</th>
            <th>สถานะ</th>
            <th>label</th>
            <th>p (%)</th>
            <th>สรุป</th>
            <th>ลำดับ</th>
            <th>ชุด</th>
            {canOverride && <th></th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.id}
              data-testid="result-row"
              data-item={r.item}
              data-unit={r.unit}
              data-urgent={String(r.urgent)}
              data-status={r.status}
              data-original-status={r.original_status ?? ''}
              data-seq={r.seq ?? ''}
              data-attempts={r.attempts}
              data-upstream={r.upstream ?? ''}
              data-request-id={r.request_id ?? ''}
              data-p-pct={r.p_pct ?? undefined}
              data-label={r.label ?? undefined}
            >
              <td>
                {r.item}
                {showTrace && r.request_id && (
                  <div className="mono muted">
                    {r.upstream} · {r.request_id}
                  </div>
                )}
              </td>
              <td>{r.unit}</td>
              <td>{r.urgent ? 'ด่วน' : '-'}</td>
              <td>
                <span className={`st st-${r.status}`}>{r.status}</span>
                {r.original_status && r.original_status !== r.status && (
                  <span className="muted"> (เดิม {r.original_status})</span>
                )}
              </td>
              <td data-testid="result-label">{r.label ?? '-'}</td>
              <td>{r.p_pct ?? '-'}</td>
              <td>{r.summary_th ?? ''}</td>
              <td>{r.seq ?? '-'}</td>
              <td>
                <Link href={`/batches/${r.batch_id}`} data-testid="batch-link">
                  ดูชุด
                </Link>
              </td>
              {canOverride && (
                <td>
                  {OVERRIDABLE.includes(r.status) && (
                    <button type="button" className="secondary" data-testid="override-open" onClick={() => setTarget(r)}>
                      แก้ผล
                    </button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="muted">ยังไม่มีรายการ</p>}
      {target && (
        <OverrideDialog
          row={target}
          onClose={() => setTarget(null)}
          onDone={() => {
            setTarget(null);
            reload();
          }}
        />
      )}
    </>
  );
}

function OverrideDialog({ row, onClose, onDone }: { row: Row; onClose: () => void; onDone: () => void }) {
  const options = OVERRIDABLE.filter((s) => s !== row.status);
  const [status, setStatus] = useState(options[0]);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/items/${row.id}/override`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, reason }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) return onDone();
      setError(body.error || 'บันทึกไม่สำเร็จ');
    } catch {
      setError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
    }
    setBusy(false);
  }

  return (
    <div className="modal-bg">
      <div className="modal" role="dialog" aria-modal="true" aria-label="แก้ผล" data-item={row.item}>
        <h2 style={{ marginTop: 0 }}>แก้ผล: {row.item}</h2>
        <div className="form">
          <label>
            สถานะใหม่
            <select value={status} onChange={(e) => setStatus(e.target.value)} data-testid="override-status">
              {options.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label>
            เหตุผล (อย่างน้อย 10 ตัวอักษร)
            <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="override-reason" />
          </label>
          {error && (
            <div className="error" data-testid="override-error" role="alert">
              {error}
            </div>
          )}
          <div className="row-actions">
            <button type="button" className="secondary" onClick={onClose}>
              ยกเลิก
            </button>
            <button type="button" data-testid="override-submit" onClick={submit} disabled={busy}>
              บันทึก
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
