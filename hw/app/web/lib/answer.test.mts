// Unit tests of lib/answer.ts (DESIGN 5.3 · TEST-DATA TC-ANS-1 · TC-ANS-2 · mock round trip).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './_ts-hook.test.mts';

const { parseAnswer, parseCompletion, confPctFromLogprobs, labelTokens } = await import('./answer.ts');
const { evaluateStatus } = await import('./rules.ts');

/** Same reply shape the mock sends: the label value is one token with ln(min(conf + 0.5, 100) / 100). */
function mockReply(p: number) {
  const label = p >= 50 ? 'damaged' : 'undamaged';
  const conf = label === 'damaged' ? p : 100 - p;
  const summary = `สรุปจำลอง p${p}`;
  const tokens = [
    { token: '{"', logprob: -0.0001 },
    { token: 'label', logprob: -0.0002 },
    { token: '": "', logprob: -0.0001 },
    { token: label, logprob: Math.log(Math.min(conf + 0.5, 100) / 100) },
    { token: '", "', logprob: -0.0001 },
    { token: 'summary_th', logprob: -0.0001 },
    { token: '": "', logprob: -0.0001 },
    { token: summary, logprob: -0.3 },
    { token: '"}', logprob: -0.0001 },
  ];
  return {
    model: 'stormeye',
    choices: [{ message: { role: 'assistant', content: tokens.map((t) => t.token).join('') }, logprobs: { content: tokens } }],
    usage: { prompt_tokens: 140, completion_tokens: tokens.length },
  };
}

test('TC-ANS-2: label split in 2 tokens → conf 95 → p_pct 95', () => {
  const content = '{"label": "damaged", "summary_th": "อาคารถูกน้ำท่วมรอบด้าน"}';
  const lp = [
    { token: '{"', logprob: -0.0001 },
    { token: 'label', logprob: -0.0002 },
    { token: '": "', logprob: -0.0001 },
    { token: 'dam', logprob: -0.041 },
    { token: 'aged', logprob: -0.0003 },
    { token: '",', logprob: -0.0001 },
    { token: ' "summary_th": "อาคารถูกน้ำท่วมรอบด้าน"}', logprob: -0.5 },
  ];
  const r = parseAnswer(content, lp, 31);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.confPct, 95);
  assert.equal(r.pPct, 95);
  assert.deepEqual(r.answer, { label: 'damaged', p_pct: 95, summary_len: 22 });
  assert.deepEqual(r.raw.logprobs.map((t) => t.token), ['dam', 'aged']);
  assert.equal(r.raw.text, content);
  assert.equal(r.raw.completion_tokens, 31);
});

test('TC-ANS-1: not JSON · label "flooded" · no summary_th → failure', () => {
  const lp = [{ token: 'x', logprob: -0.1 }];
  for (const content of [
    'ไม่ใช่ JSON',
    '{"label": "flooded", "summary_th": "น้ำท่วม"}',
    '{"label": "damaged"}',
    '{"label": "damaged", "summary_th": 5}',
    '["damaged"]',
    'null',
    '```json\n{"label": "damaged", "summary_th": "x"}\n```',
  ]) {
    const r = parseAnswer(content, lp);
    assert.equal(r.ok, false, content);
  }
  assert.equal(parseAnswer(undefined, lp).ok, false);
});

test('valid JSON but no logprobs for the label value → failure', () => {
  const content = '{"label": "damaged", "summary_th": "x"}';
  assert.equal(parseAnswer(content, undefined).ok, false);
  assert.equal(parseAnswer(content, []).ok, false);
  assert.equal(parseAnswer(content, [{ token: 'nothing here', logprob: -1 }]).ok, false);
});

test('mock round trip: p 0–100 → same p_pct and label edge 49/50', () => {
  for (let p = 0; p <= 100; p++) {
    const r = parseCompletion(mockReply(p));
    assert.equal(r.ok, true, `p${p}`);
    if (!r.ok) continue;
    assert.equal(r.pPct, p, `p${p}`);
    assert.equal(r.label, p >= 50 ? 'damaged' : 'undamaged');
    assert.equal(r.summaryTh, `สรุปจำลอง p${p}`);
    assert.equal(r.raw.logprobs.length, 1);
    assert.equal(r.raw.completion_tokens, 9);
  }
});

test('mock replies of TC-SUM-1 give OK · WARN · ALERT · ALERT', () => {
  process.env.BUG_MODE = '0';
  const got = [10, 45, 72, 90].map((p) => {
    const r = parseCompletion(mockReply(p));
    assert.ok(r.ok);
    return evaluateStatus({ pPct: r.pPct, shortSide: 128, cloudPx: 0n, totalPx: 16_384n });
  });
  delete process.env.BUG_MODE;
  assert.deepEqual(got, ['OK', 'WARN', 'ALERT', 'ALERT']);
});

test('summary_len counts code points after trim', () => {
  const content = '{"label": "undamaged", "summary_th": "  เมฆบังบางส่วน  "}';
  const r = parseAnswer(content, [{ token: content, logprob: -0.01 }]);
  assert.ok(r.ok);
  if (r.ok) assert.equal(r.summaryLen, 13);
});

test('confPct clamps to 0–100', () => {
  assert.equal(confPctFromLogprobs([]), 100);
  assert.equal(confPctFromLogprobs([0.5]), 100);
  assert.equal(confPctFromLogprobs([-1000]), 0);
  assert.equal(confPctFromLogprobs([-0.041, -0.0003]), 95);
});

test('label tokens: whitespace variations and overlap at the edges', () => {
  const t = (s: string[]) => s.map((token) => ({ token, logprob: -0.1 }));
  assert.deepEqual(labelTokens(t(['{"label"', ':"', 'un', 'damaged', '"}']))?.map((x) => x.token), ['un', 'damaged']);
  assert.deepEqual(labelTokens(t(['{"label" : "d', 'amaged"']))?.map((x) => x.token), ['{"label" : "d', 'amaged"']);
  assert.equal(labelTokens(t(['{"lab": "x"}'])), null);
});

test('parseCompletion handles missing choices', () => {
  assert.equal(parseCompletion({}).ok, false);
  assert.equal(parseCompletion(null).ok, false);
  assert.equal(parseCompletion({ choices: [{ message: { content: '{"label":"damaged","summary_th":"x"}' } }] }).ok, false);
});
