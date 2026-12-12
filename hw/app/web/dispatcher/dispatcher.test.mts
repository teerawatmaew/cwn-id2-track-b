// Unit tests of the Dispatcher's send path (DESIGN 5 · G5) and X-Upstream mapping. No database.
// Run from web/: node --no-warnings --test dispatcher/*.test.mts
import '../lib/_ts-hook.test.mts';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const d = await import('./index.ts');
const { splitUpstream, hostPort, UpstreamNames } = await import('./upstreams.ts');

const cfg = {
  url: 'http://nginx:8080/v1/chat/completions',
  apiKey: 'hw-mock-key',
  model: 'stormeye',
  systemPrompt: 'SYS',
  abortMs: 60_001,
};
const image = { dataUrl: 'data:image/png;base64,AAAA', bytes: 3 };
const item = { id: '00000000-0000-4000-8000-000000000001', original_filename: 'p72_a.png' };

function mockReply(pPct: number) {
  const label = pPct >= 50 ? 'damaged' : 'undamaged';
  const conf = label === 'damaged' ? pPct : 100 - pPct;
  return {
    choices: [{
      message: { role: 'assistant', content: JSON.stringify({ label, summary_th: `สรุปจำลอง p${pPct}` }) },
      logprobs: { content: [
        { token: '{"', logprob: 0 }, { token: 'label', logprob: 0 }, { token: '": "', logprob: 0 },
        { token: label, logprob: Math.log(Math.min(conf + 0.5, 100) / 100) }, { token: '",', logprob: 0 },
      ] },
    }],
    usage: { prompt_tokens: 10, completion_tokens: 20 },
  };
}

/** fetch stub: the fake clock advances by `ms` before the reply arrives. */
function fakeUpstream(ms: number, status = 200, body: unknown = mockReply(72), seen: RequestInit[] = []) {
  let clock = 1_000_000;
  const deps = {
    now: () => clock,
    fetch: (async (_url: string, init: RequestInit) => {
      seen.push(init);
      clock += ms;
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
        status,
        headers: { 'x-upstream': '172.18.0.4:8000', 'x-request-id': 'a'.repeat(32) },
      });
    }) as typeof fetch,
  };
  return deps;
}

test('G5 time: replies up to exactly 60 s succeed, anything slower fails (real ms, no rounding)', async () => {
  for (const [ms, ok] of [[59_000, true], [59_999, true], [60_000, true], [60_001, false], [60_400, false], [60_999, false], [61_000, false], [61_500, false]] as const) {
    const r = await d.sendOnce(cfg, fakeUpstream(ms), item, 1, image);
    assert.equal(r.ok, ok, `${ms} ms`);
    if (!ok) assert.match(r.error ?? '', /timeout/);
  }
});

test('G5 time: a request with no reply is aborted and counts as a failure', async () => {
  let clock = 0;
  const deps = {
    now: () => clock,
    fetch: ((_u: string, init: RequestInit) =>
      new Promise((_res, rej) => {
        init.signal?.addEventListener('abort', () => {
          clock = 60_001;
          rej(new DOMException('aborted', 'AbortError'));
        });
      })) as typeof fetch,
  };
  const r = await d.sendOnce({ ...cfg, abortMs: 20 }, deps, item, 2, image);
  assert.equal(r.ok, false);
  assert.equal(r.httpStatus, null);
  assert.match(r.error ?? '', /timeout/);
});

test('request follows DESIGN 5.1: headers, model, logprobs, base64 image, user text', async () => {
  const seen: RequestInit[] = [];
  const r = await d.sendOnce(cfg, fakeUpstream(200, 200, mockReply(72), seen), item, 3, image);
  assert.equal(r.ok, true);
  const h = seen[0].headers as Record<string, string>;
  assert.equal(h.Authorization, 'Bearer hw-mock-key');
  assert.equal(h['X-Item-Id'], item.id);
  assert.equal(h['X-Item-Filename'], 'p72_a.png');
  assert.equal(h['X-Attempt'], '3');
  const body = JSON.parse(String(seen[0].body));
  assert.equal(body.model, 'stormeye');
  assert.equal(body.temperature, 0);
  assert.equal(body.max_tokens, 128);
  assert.equal(body.logprobs, true);
  assert.equal(body.top_logprobs, 1);
  assert.equal(body.stream, false);
  assert.equal(body.messages[0].content, 'SYS');
  assert.equal(body.messages[1].content[0].image_url.url, image.dataUrl);
  assert.equal(body.messages[1].content[1].text, d.USER_TEXT);
});

test('success keeps X-Upstream, X-Request-Id and the parsed answer', async () => {
  const r = await d.sendOnce(cfg, fakeUpstream(200), item, 1, image);
  assert.equal(r.ok, true);
  assert.equal(r.httpStatus, 200);
  assert.equal(r.upstream, '172.18.0.4:8000');
  assert.equal(r.requestId, 'a'.repeat(32));
  assert.ok(r.parsed?.ok);
  if (r.parsed?.ok) {
    assert.equal(r.parsed.pPct, 72);
    assert.equal(r.parsed.label, 'damaged');
    assert.equal(r.parsed.summaryTh, 'สรุปจำลอง p72');
  }
});

test('G5 failures: HTTP 500, non-JSON body, bad label, content not JSON, connection refused', async () => {
  const r500 = await d.sendOnce(cfg, fakeUpstream(10, 500, { error: 'x' }), item, 1, image);
  assert.equal(r500.ok, false);
  assert.equal(r500.httpStatus, 500);
  assert.equal(r500.upstream, '172.18.0.4:8000');
  assert.equal(r500.upstreamOk, false);

  const rText = await d.sendOnce(cfg, fakeUpstream(10, 200, '<html>'), item, 1, image);
  assert.equal(rText.ok, false);
  assert.equal(rText.upstreamOk, true);

  const flooded = mockReply(72);
  flooded.choices[0].message.content = '{"label": "flooded", "summary_th": "x"}';
  const rLabel = await d.sendOnce(cfg, fakeUpstream(10, 200, flooded), item, 1, image);
  assert.equal(rLabel.ok, false);
  assert.match(rLabel.error ?? '', /bad answer/);

  const notJson = mockReply(72);
  notJson.choices[0].message.content = 'label: damaged';
  const rNotJson = await d.sendOnce(cfg, fakeUpstream(10, 200, notJson), item, 1, image);
  assert.equal(rNotJson.ok, false);
  assert.equal(rNotJson.parsed?.ok, false);

  const refused = { now: Date.now, fetch: (async () => { throw new TypeError('fetch failed'); }) as typeof fetch };
  const rConn = await d.sendOnce(cfg, refused, item, 1, image);
  assert.equal(rConn.ok, false);
  assert.equal(rConn.httpStatus, null);
  assert.match(rConn.error ?? '', /connect/);
});

test('non-ASCII file names are sent percent-encoded', () => {
  assert.equal(d.headerSafe('p10_ok.png'), 'p10_ok.png');
  assert.equal(d.headerSafe('บ้าน.png'), encodeURIComponent('บ้าน.png'));
});

test('configFromEnv builds the endpoint and defaults to 4 workers', () => {
  const c = d.configFromEnv({ AI_BASE_URL: 'http://nginx:8080/', AI_API_KEY: 'k', AI_MODEL: 'stormeye' } as NodeJS.ProcessEnv);
  assert.equal(c.url, 'http://nginx:8080/v1/chat/completions');
  assert.equal(c.workers, 4);
  assert.equal(c.abortMs, 60_001);
  assert.equal(c.imageSize, 0);
  assert.equal(d.configFromEnv({ AI_BASE_URL: 'http://h:1/v1' } as NodeJS.ProcessEnv).url, 'http://h:1/v1/chat/completions');
  assert.equal(d.configFromEnv({ AI_MODE: 'gpu' } as NodeJS.ProcessEnv).imageSize, 448);
  assert.equal(d.configFromEnv({ AI_MODE: 'gpu', AI_IMAGE_SIZE: '384' } as NodeJS.ProcessEnv).imageSize, 384);
});

test('system prompt is the training prompt', () => {
  assert.match(d.loadSystemPrompt({ AI_PROMPT_FILE: new URL('./prompt.md', import.meta.url).pathname } as NodeJS.ProcessEnv), /summary_th/);
});

test('encodeImage: small files go as stored, resize gives N×N PNG, padded files are re-encoded', async () => {
  const sharp = (await import('sharp')).default;
  const png = await sharp({ create: { width: 128, height: 128, channels: 3, background: { r: 128, g: 128, b: 128 } } }).png().toBuffer();
  const same = await d.encodeImage(png, { imageSize: 0, reencodeAbove: 1_000_000 });
  assert.equal(same.dataUrl, `data:image/png;base64,${png.toString('base64')}`);

  const big = await d.encodeImage(png, { imageSize: 448, reencodeAbove: 1_000_000 });
  const meta = await sharp(Buffer.from(big.dataUrl.split(',')[1], 'base64')).metadata();
  assert.equal(meta.width, 448);
  assert.equal(meta.height, 448);

  const padded = Buffer.concat([png, Buffer.alloc(5_242_880 - png.length)]);
  const small = await d.encodeImage(padded, { imageSize: 0, reencodeAbove: 1_000_000 });
  assert.ok(small.bytes < 100_000);
  assert.match(small.dataUrl, /^data:image\/png;base64,/);

  const jpg = await sharp(png).jpeg().toBuffer();
  assert.match((await d.encodeImage(jpg, { imageSize: 0, reencodeAbove: 1_000_000 })).dataUrl, /^data:image\/jpeg;base64,/);
});

test('X-Upstream: split NGINX lists and map IPs back to registered names', async () => {
  assert.deepEqual(splitUpstream('172.18.0.5:8000, 172.18.0.4:8000'), ['172.18.0.5:8000', '172.18.0.4:8000']);
  assert.deepEqual(splitUpstream('127.0.0.1:8001'), ['127.0.0.1:8001']);
  assert.deepEqual(splitUpstream('a:1, b:2 : c:3'), ['a:1', 'b:2', 'c:3']);
  assert.deepEqual(splitUpstream(null), []);
  assert.deepEqual(hostPort('[::1]:8001'), { host: '::1', port: '8001' });

  let gone = false;
  const names = new UpstreamNames(async (host) => {
    if (host === 'mock-ai-0') return ['172.18.0.4'];
    if (host === 'mock-ai-1' && !gone) return ['172.18.0.5'];
    throw new Error('ENOTFOUND');
  });
  await names.refresh(['mock-ai-0:8001', 'mock-ai-1:8002', '127.0.0.1:8001']);
  assert.equal(names.keyFor('172.18.0.4:8000'), 'mock-ai-0:8001');
  assert.equal(names.keyFor('172.18.0.5:8000'), 'mock-ai-1:8002');
  assert.equal(names.keyFor('127.0.0.1:8001'), '127.0.0.1:8001');
  assert.equal(names.keyFor('10.9.9.9:8000'), '10.9.9.9:8000');
  gone = true; // container stopped: its name no longer resolves, the cached IP still maps
  await names.refresh(['mock-ai-0:8001', 'mock-ai-1:8002']);
  assert.equal(names.keyFor('172.18.0.5:8000'), 'mock-ai-1:8002');
});
