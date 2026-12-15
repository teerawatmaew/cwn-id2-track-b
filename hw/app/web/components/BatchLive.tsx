'use client';
import { useCallback, useEffect, useState } from 'react';
import ResultsTable from './ResultsTable';
import type { Row } from './ResultsTable';

export interface BatchData {
  id: string;
  unit: string;
  urgent: boolean;
  item_count: number;
  counts: Record<string, number>;
  done: boolean;
  top: { id: string; item: string; p_pct: number; seq: number | null; summary_th: string | null }[];
  items: Row[];
}

const FINAL = ['OK', 'WARN', 'ALERT', 'INVALID', 'ERROR'] as const;

export default function BatchLive({
  initial,
  canOverride,
  showTrace = false,
}: {
  initial: BatchData;
  canOverride: boolean;
  showTrace?: boolean;
}) {
  const [batch, setBatch] = useState(initial);

  const load = useCallback(async (): Promise<BatchData | null> => {
    const res = await fetch(`/api/batches/${initial.id}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const next: BatchData = await res.json();
    setBatch(next);
    return next;
  }, [initial.id]);

  useEffect(() => {
    if (batch.done) return;
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [batch.done, load]);

  const c = batch.counts;
  const total = FINAL.reduce((n, s) => n + (c[s] ?? 0), 0);
  return (
    <>
      <div
        className="card"
        data-testid="batch-summary"
        data-batch={batch.id}
        data-done={String(batch.done)}
        data-total={batch.item_count}
        data-n-ok={c.OK ?? 0}
        data-n-warn={c.WARN ?? 0}
        data-n-alert={c.ALERT ?? 0}
        data-n-invalid={c.INVALID ?? 0}
        data-n-error={c.ERROR ?? 0}
      >
        <h2 style={{ marginTop: 0 }}>สรุปชุดงาน</h2>
        <div className="counts">{FINAL.map((s) => `${s} ${c[s] ?? 0}`).join(' · ')}</div>
        <p className="muted">
          {batch.done ? 'ประมวลผลครบแล้ว' : 'กำลังประมวลผล…'} ({total}/{batch.item_count})
        </p>
        <ol>
          {batch.top.map((t) => (
            <li key={t.id} data-testid="batch-summary-item" data-item={t.item} data-p-pct={t.p_pct}>
              {t.item} · p {t.p_pct}% · {t.summary_th}
            </li>
          ))}
        </ol>
      </div>
      <ResultsTable
        initial={batch.items}
        canOverride={canOverride}
        showTrace={showTrace}
        refresh={async () => (await load())?.items ?? null}
      />
    </>
  );
}
