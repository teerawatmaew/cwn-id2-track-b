'use client';
import ResultsTable from './ResultsTable';
import type { Row } from './ResultsTable';

async function fetchResults(): Promise<Row[] | null> {
  const res = await fetch('/api/results', { cache: 'no-store' });
  return res.ok ? (await res.json()).items : null;
}

export default function ResultsLive({ initial, canOverride }: { initial: Row[]; canOverride: boolean }) {
  return <ResultsTable initial={initial} canOverride={canOverride} refresh={fetchResults} pollMs={3000} />;
}
