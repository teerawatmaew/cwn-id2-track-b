// One PostgreSQL pool per server process (kept on globalThis so Next dev reloads reuse it).
import pg from 'pg';
import type { PoolClient, QueryResultRow } from 'pg';

const g = globalThis as unknown as { __stormeyePool?: pg.Pool };

export function pool(): pg.Pool {
  if (!g.__stormeyePool) {
    g.__stormeyePool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
    g.__stormeyePool.on('error', (err) => console.error('[db] idle client error', err));
  }
  return g.__stormeyePool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = []): Promise<T[]> {
  const res = await pool().query<T>(text, params);
  return res.rows;
}

/** Run `fn` inside BEGIN … COMMIT; any throw rolls back. */
export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Advisory lock key shared by every writer of the normal queue (G6). */
export const QUEUE_LOCK_KEY = 6_2026_0006;
