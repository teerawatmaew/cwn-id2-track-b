// Unit tests of lib/rules.ts: every edge of R1–R4 · G1 · G3–G8 from TEST-DATA.md sections 2–3.
// Each case runs under both BUG_MODE=0 and BUG_MODE=1 (the rules read the switch per call).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './_ts-hook.test.mts';

const R = await import('./rules.ts');

const MODES = ['0', '1'] as const;
type Mode = (typeof MODES)[number];

function inMode<T>(mode: Mode, fn: () => T): T {
  const saved = process.env.BUG_MODE;
  process.env.BUG_MODE = mode;
  try {
    return fn();
  } finally {
    if (saved === undefined) delete process.env.BUG_MODE;
    else process.env.BUG_MODE = saved;
  }
}

/** Same expectation in both modes unless `mode1` is given. */
const both = <T,>(mode0: T, mode1: T = mode0) => ({ '0': mode0, '1': mode1 });

const GREY = { shortSide: 128, cloudPx: 0n, totalPx: 16_384n };
const rows = (k: number) => ({ shortSide: 100, cloudPx: BigInt(k * 100), totalPx: 10_000n }); // 100×100, k white rows

const STATUS_CASES: [id: string, p: number, img: { shortSide: number; cloudPx: bigint; totalPx: bigint }, want: Record<Mode, string>][] = [
  ['TC-R1-1 p39', 39, GREY, both('WARN')],
  ['TC-R1-2 p40', 40, GREY, both('WARN')],
  ['TC-R1-3 p41', 41, GREY, both('WARN')],
  ['TC-R1-4 p69', 69, GREY, both('WARN')],
  ['TC-R1-5 p70', 70, GREY, both('ALERT')],
  ['TC-R1-6 p71', 71, GREY, both('ALERT')],
  ['TC-R2-1 p34', 34, GREY, both('OK')],
  ['TC-R2-2 p35', 35, GREY, both('WARN', 'OK')],
  ['TC-R2-3 p36', 36, GREY, both('WARN')],
  ['TC-R3-1 p10_w59', 10, rows(59), both('OK')],
  ['TC-R3-2 p10_w60', 10, rows(60), both('OK', 'INVALID')],
  ['TC-R3-3 p10_w61', 10, rows(61), both('INVALID')],
  ['TC-R4-1 p10_s99', 10, { ...GREY, shortSide: 99 }, both('INVALID')],
  ['TC-R4-2 p10_s100', 10, { ...GREY, shortSide: 100 }, both('OK')],
  ['TC-R4-3 p10_s101', 10, { ...GREY, shortSide: 101 }, both('OK')],
  ['TC-PRI-1 p90_w61', 90, rows(61), both('INVALID')],
  ['TC-PRI-2 p90_s99', 90, { ...GREY, shortSide: 99 }, both('INVALID')],
  ['TC-PRI-3 p90_w60', 90, rows(60), both('ALERT', 'INVALID')],
  ['TC-PRI-4 p35_w60', 35, rows(60), both('WARN', 'INVALID')],
  ['TC-R2-4 p65', 65, GREY, both('WARN')],
  ['TC-R2-4 p66', 66, GREY, both('WARN')],
  ['TC-R1-7 p0', 0, GREY, both('OK')],
  ['TC-R1-7 p100', 100, GREY, both('ALERT')],
  ['TC-R4-4 p10_h99', 10, { ...GREY, shortSide: 99 }, both('INVALID')],
  ['TC-R4-4 p10_h100', 10, { ...GREY, shortSide: 100 }, both('OK')],
  ['G7 p70 no cloud', 70, GREY, both('ALERT')],
  ['TC-SUM-1 p10', 10, GREY, both('OK')],
  ['TC-SUM-1 p45', 45, GREY, both('WARN')],
  ['TC-SUM-1 p72', 72, GREY, both('ALERT')],
];

for (const mode of MODES) {
  test(`R1–R4 + G7 edges (BUG_MODE=${mode})`, () => {
    for (const [id, p, img, want] of STATUS_CASES) {
      const got = inMode(mode, () => R.evaluateStatus({ pPct: p, ...img }));
      assert.equal(got, want[mode], id);
    }
  });
}

test('evaluateStatus accepts bigint, number and string pixel counts (pg returns bigint as string)', () => {
  inMode('0', () => {
    assert.equal(R.evaluateStatus({ pPct: 10, shortSide: 100, cloudPx: '6100', totalPx: '10000' }), 'INVALID');
    assert.equal(R.evaluateStatus({ pPct: 10, shortSide: 100, cloudPx: 6000, totalPx: 10000 }), 'OK');
  });
});

test('R3 integer comparison stays exact for huge images', () => {
  const P = 9_007_199_254_740_993n; // > 2^53, not representable as a double
  inMode('0', () => {
    assert.equal(R.cloudCovered(P * 60n / 100n, P), false);
    assert.equal(R.cloudCovered(P * 60n / 100n + 1n, P), true);
  });
});

test('only p 35 and exactly 60 cloud rows change between the modes (p 0–100 × rows 0–100)', () => {
  const diffs: string[] = [];
  for (let p = 0; p <= 100; p++)
    for (let k = 0; k <= 100; k++) {
      const a = inMode('0', () => R.evaluateStatus({ pPct: p, ...rows(k) }));
      const b = inMode('1', () => R.evaluateStatus({ pPct: p, ...rows(k) }));
      if (a !== b) diffs.push(`${p}/${k}`);
    }
  assert.ok(diffs.length > 0);
  for (const d of diffs) {
    const [p, k] = d.split('/').map(Number);
    assert.ok(p === 35 || k === 60, d);
  }
  // the default grey p10 case never changes
  assert.equal(inMode('1', () => R.evaluateStatus({ pPct: 10, ...GREY })), 'OK');
});

test('BUG_MODE unset or with spaces behaves like 0 / 1', () => {
  const saved = process.env.BUG_MODE;
  try {
    delete process.env.BUG_MODE;
    assert.equal(R.evaluateStatus({ pPct: 35, ...GREY }), 'WARN');
    process.env.BUG_MODE = ' 1 ';
    assert.equal(R.evaluateStatus({ pPct: 35, ...GREY }), 'OK');
  } finally {
    if (saved === undefined) delete process.env.BUG_MODE;
    else process.env.BUG_MODE = saved;
  }
});

test('pPct from label + conf_pct', () => {
  assert.equal(R.pPct('damaged', 95), 95);
  assert.equal(R.pPct('undamaged', 51), 49);
  assert.equal(R.pPct('damaged', 50), 50);
  assert.equal(R.pPct('undamaged', 100), 0);
});

for (const mode of MODES) {
  test(`G1 · G3 batch size (BUG_MODE=${mode})`, () => {
    inMode(mode, () => {
      for (const n of [1, 2, 29, 30]) assert.equal(R.checkBatchSize(n, false), null, `normal ${n}`);
      for (const n of [0, 31]) assert.notEqual(R.checkBatchSize(n, false), null, `normal ${n}`);
      for (const n of [1, 4, 5]) assert.equal(R.checkBatchSize(n, true), null, `urgent ${n}`);
      for (const n of [0, 6]) assert.notEqual(R.checkBatchSize(n, true), null, `urgent ${n}`);
    });
  });

  test(`G2 file size (BUG_MODE=${mode})`, () => {
    inMode(mode, () => {
      assert.equal(R.fileSizeOk(5_242_879), true);
      assert.equal(R.fileSizeOk(5_242_880), true);
      assert.equal(R.fileSizeOk(5_242_881), false);
    });
  });

  test(`G5 timeout and attempts (BUG_MODE=${mode})`, () => {
    inMode(mode, () => {
      assert.equal(R.timedOut(59_000), false);
      assert.equal(R.timedOut(60_000), false);
      assert.equal(R.timedOut(61_000), true);
      assert.equal(R.afterFailure(1), 'RETRY');
      assert.equal(R.afterFailure(2), 'RETRY');
      assert.equal(R.afterFailure(3), 'ERROR');
    });
  });

  test(`G6 cap and Retry-After (BUG_MODE=${mode})`, () => {
    inMode(mode, () => {
      assert.deepEqual(R.checkQueueCap(198, 1, false), { ok: true }); // 199
      assert.deepEqual(R.checkQueueCap(199, 1, false), { ok: true }); // 200
      assert.deepEqual(R.checkQueueCap(200, 1, false), { ok: false, retryAfter: 60 }); // 201
      assert.deepEqual(R.checkQueueCap(200, 5, true), { ok: true }); // urgent skips the cap
      assert.deepEqual(R.checkQueueCap(169, 30, false), { ok: true });
      assert.deepEqual(R.checkQueueCap(171, 30, false), { ok: false, retryAfter: 60 });
      const ra = [1, 8, 9, 16, 17].map((n) => R.retryAfterSeconds(200, n));
      assert.deepEqual(ra, [60, 60, 120, 120, 180]);
    });
  });

  test(`G8 reason length in code points after trim (BUG_MODE=${mode})`, () => {
    inMode(mode, () => {
      assert.equal(R.textLength('เมฆบังบางส่วน'), 13);
      assert.equal(R.reasonOk('123456789'), false);
      assert.equal(R.reasonOk('  1234567890  '), true);
      assert.equal(R.reasonOk('12345678901'), true);
      assert.equal(R.reasonOk('เมฆบังบางส่วน'), true);
      assert.equal(R.reasonOk('         1'), false);
      assert.equal(R.reasonOk('😀😀😀😀😀😀😀😀😀'), false); // 9 code points, 18 UTF-16 units
      assert.equal(R.reasonOk(undefined), false);
      assert.equal(R.checkOverride('WARN', 'OK', '123456789') !== null, true);
      assert.equal(R.checkOverride('WARN', 'OK', '  1234567890  '), null);
      assert.equal(R.checkOverride('INVALID', 'ALERT', 'เมฆบังบางส่วน'), null);
      assert.notEqual(R.checkOverride('ERROR', 'OK', 'เหตุผลยาวพอสมควรแล้ว'), null);
      assert.notEqual(R.checkOverride('OK', 'ERROR', 'เหตุผลยาวพอสมควรแล้ว'), null);
      assert.notEqual(R.checkOverride('OK', 'OK', 'เหตุผลยาวพอสมควรแล้ว'), null);
      assert.notEqual(R.checkOverride('QUEUED', 'OK', 'เหตุผลยาวพอสมควรแล้ว'), null);
    });
  });
}

/** Simulate the Dispatcher claim loop over two FIFO queues with lib/rules.ts pickQueue. */
function dispatchOrder(normal: string[], urgent: string[]): string[] {
  const n = [...normal];
  const u = [...urgent];
  const out: string[] = [];
  let streak = 0;
  for (;;) {
    const pick = R.pickQueue(streak, u.length > 0, n.length > 0);
    if (!pick.queue) return out;
    streak = pick.consecutiveUrgent;
    out.push((pick.queue === 'urgent' ? u : n).shift()!);
  }
}

const names = (prefix: string, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `${prefix}${String(from + i).padStart(2, '0')}`);

test('G4 order 4 : 1 (BUG_MODE=0)', () => {
  const order = inMode('0', () => dispatchOrder(names('n', 1, 10), names('u', 1, 10)));
  assert.deepEqual(order, [
    ...names('u', 1, 4), 'n01', ...names('u', 5, 8), 'n02', 'u09', 'u10', ...names('n', 3, 10),
  ]);
  assert.equal(order.indexOf('n01') + 1, 5); // data-seq 5
  assert.equal(order.indexOf('n02') + 1, 10); // data-seq 10
});

test('G4 order (BUG_MODE=1)', () => {
  const order = inMode('1', () => dispatchOrder(names('n', 1, 10), names('u', 1, 10)));
  assert.deepEqual(order, [
    ...names('u', 1, 5), 'n01', ...names('u', 6, 10), ...names('n', 2, 10),
  ]);
});

for (const mode of MODES) {
  test(`G4 edges that hold in both modes (BUG_MODE=${mode})`, () => {
    inMode(mode, () => {
      // no normal waiting → urgent runs on without a limit
      assert.deepEqual(dispatchOrder([], names('u', 1, 10)), names('u', 1, 10));
      // urgent first, oldest first
      assert.deepEqual(dispatchOrder(['n01'], ['u01']), ['u01', 'n01']);
      // streak 3 → next may still be urgent
      assert.deepEqual(R.pickQueue(3, true, true), { queue: 'urgent', consecutiveUrgent: 4 });
      // nothing urgent → normal resets the streak
      assert.deepEqual(R.pickQueue(2, false, true), { queue: 'normal', consecutiveUrgent: 0 });
      assert.deepEqual(R.pickQueue(0, false, false), { queue: null, consecutiveUrgent: 0 });
      assert.equal(R.normalTurnDue(9, false), false);
    });
  });
}

test('G4 streak 4 with normal waiting → normal (BUG_MODE=0 · 1)', () => {
  assert.deepEqual(inMode('0', () => R.pickQueue(4, true, true)), { queue: 'normal', consecutiveUrgent: 0 });
  assert.deepEqual(inMode('1', () => R.pickQueue(4, true, true)), { queue: 'urgent', consecutiveUrgent: 5 });
  assert.deepEqual(inMode('1', () => R.pickQueue(5, true, true)), { queue: 'normal', consecutiveUrgent: 0 });
});
