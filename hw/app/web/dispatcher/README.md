# web/dispatcher · Outbox Dispatcher (B05)

- `index.ts`: `startDispatcher()` / `stopDispatcher()` / `getDispatcher()` / `setPaused(pool, bool)`, plus `claimNext()` (G4) and `sendOnce()` (DESIGN 5, G5).
- `upstreams.ts`: maps NGINX `X-Upstream` (IP:port, or a list after failover) back to the `upstream_stats` rows (`mock-ai-0:…`, `mock-ai-1:…`) by resolving each row's host name.
- `prompt.md`: a copy of `ai/train/prompt.md` (the Docker build context is `web/`). Keep it in sync, or set `AI_PROMPT_FILE`.

Starting it (one per server process), in `web/instrumentation.ts`:

```ts
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') await (await import('./dispatcher')).startDispatcher();
}
```

Behaviour
- 4 workers (`DISPATCHER_WORKERS`). Each claim is one transaction: `dispatcher_state` row `FOR UPDATE` → `pickQueue()` from `lib/rules.ts` → oldest QUEUED item of that queue (`created_at, enqueue_order`, `FOR UPDATE SKIP LOCKED`) → `PROCESSING`, `seq = ++next_seq` on the first claim only, `attempts + 1` → COMMIT → HTTP.
- `paused = true` in `dispatcher_state` (set by `POST /api/test/dispatcher`) stops new claims; in-flight items finish.
- G5: failure = connection error · HTTP ≠ 200 · reply later than 60 s (`timedOut(elapsed ms)`: 60,000 ms on time, 60,001 ms late; the request is aborted at 60,001 ms) · reply `lib/answer.ts` cannot parse. Retries with `X-Attempt` 2, 3 and the same `seq`; after the 3rd failure → `ERROR`. Each send is a row in `attempts`.
- Success → `evaluateStatus()` → `status`, `original_status` (written once), `label`, `conf_pct`, `p_pct`, `summary_th`, `summary_len`, `raw`, `x_upstream`, `x_request_id` (as NGINX sent them).
- `upstream_stats`: `response_count + 1` for the server that answered (last address in `X-Upstream`), with `last_ok_at` on HTTP 200 in time, else `last_fail_at`; servers NGINX skipped get `last_fail_at`.
- On start, items left `PROCESSING` by a crash go back to `QUEUED` (or `ERROR` if 3 sends were made).
- Env: `AI_BASE_URL` · `AI_API_KEY` · `AI_MODEL` · `AI_MODE` (`gpu` → images resized to `AI_IMAGE_SIZE`, default 448, like training) · `UPLOAD_DIR` (default `/data/uploads`, for relative `storage_path`) · `DATABASE_URL` · `DISPATCHER_DISABLED=1`.

Tests (from `web/`, after `npm i`)

```bash
node --no-warnings --test dispatcher/dispatcher.test.mts          # unit, no DB
docker run -d --rm --name pg-test -e POSTGRES_PASSWORD=t -e POSTGRES_USER=t -e POSTGRES_DB=t -p 127.0.0.1:55437:5432 postgres:16-alpine
TEST_DATABASE_URL=postgres://t:t@127.0.0.1:55437/t node --no-warnings --test --test-concurrency=1 dispatcher/*.test.mts
```
