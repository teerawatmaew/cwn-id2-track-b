// Test API guard: ENABLE_TEST_API=1 and X-Test-Key must equal TEST_KEY (otherwise 404 / 403).
import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { query, tx } from './db';
import { clearUploads } from './uploads';

export function testApiDenied(req: Request): NextResponse | null {
  if (process.env.ENABLE_TEST_API !== '1') return NextResponse.json({ error: 'not found' }, { status: 404 });
  const expected = Buffer.from(process.env.TEST_KEY ?? '');
  const given = Buffer.from(req.headers.get('x-test-key') ?? '');
  if (expected.length === 0 || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }
  return null;
}

/** Wipe items, results, overrides and stats; keep users and sessions; dispatcher running, seq back to 0. */
export async function resetAll(): Promise<void> {
  await tx(async (c) => {
    // Same lock order as the Dispatcher claim (dispatcher_state row first, then items): taking
    // TRUNCATE's lock on items first deadlocked against a claim that already held this row.
    await c.query(`INSERT INTO dispatcher_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING`);
    await c.query('SELECT 1 FROM dispatcher_state WHERE id = 1 FOR UPDATE');
    await c.query('TRUNCATE overrides, attempts, items, batches');
    await c.query('UPDATE dispatcher_state SET paused = false, consecutive_urgent = 0, next_seq = 0 WHERE id = 1');
    await c.query(
      `UPDATE upstream_stats SET response_count = 0, last_response_at = NULL, last_ok_at = NULL, last_fail_at = NULL`,
    );
  });
  await clearUploads();
}

export async function setPaused(paused: boolean): Promise<boolean> {
  const rows = await query<{ paused: boolean }>(
    `INSERT INTO dispatcher_state (id, paused) VALUES (1, $1)
     ON CONFLICT (id) DO UPDATE SET paused = EXCLUDED.paused RETURNING paused`,
    [paused],
  );
  return rows[0].paused;
}
