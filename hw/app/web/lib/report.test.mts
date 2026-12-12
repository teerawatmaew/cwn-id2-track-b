// Unit tests of lib/report.ts: G9 · G10 · G11 edges from TEST-DATA.md section 3.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './_ts-hook.test.mts';

const { rate10, formatRate, alertOf, bangkokDate, buildReport, reportCsv, CSV_HEADER } = await import('./report.ts');

const rate = (ok: number, warn: number, alert = 0) => formatRate(rate10(ok, warn, alert));

test('G9 rate and NA', () => {
  assert.equal(rate(7, 2, 1), '70.0');
  assert.equal(rate(8, 1, 1), '80.0');
  assert.equal(rate(0, 0, 0), 'NA');
  assert.equal(rate(1, 15), '6.3'); // 6.25 rounds half up
  assert.equal(rate(1, 0), '100.0');
  assert.equal(rate(0, 3), '0.0');
  assert.equal(rate(2, 1), '66.7');
});

test('G10 through the web: 49.49 · 50.0 · 50.51', () => {
  const cases: [ok: number, warn: number, shown: string, flag: string][] = [
    [49, 50, '49.5', 'red'],
    [1, 1, '50.0', 'none'],
    [50, 49, '50.5', 'none'],
  ];
  for (const [ok, warn, shown, flag] of cases) {
    const r = rate10(ok, warn, 0);
    assert.equal(formatRate(r), shown);
    assert.equal(alertOf(r), flag);
  }
});

test('G10 unit edges ±0.1 (compare after rounding)', () => {
  const cases: [ok: number, d: number, shown: string, flag: string][] = [
    [167, 335, '49.9', 'red'],
    [1, 2, '50.0', 'none'],
    [168, 335, '50.1', 'none'],
    [999, 2000, '50.0', 'none'],
  ];
  for (const [ok, d, shown, flag] of cases) {
    const r = rate10(ok, d - ok, 0);
    assert.equal(formatRate(r), shown, `${ok}/${d}`);
    assert.equal(alertOf(r), flag, `${ok}/${d}`);
  }
  assert.equal(alertOf(null), 'none');
});

test('rate10 matches round-half-up of the exact fraction for every D ≤ 400', () => {
  for (let d = 1; d <= 400; d++)
    for (let ok = 0; ok <= d; ok++) {
      // exact: round half up of 1000·ok/d → ⌊(1000·ok·2 + d) / (2d)⌋ checked with bigint
      const want = Number((2000n * BigInt(ok) + BigInt(d)) / (2n * BigInt(d)));
      assert.equal(rate10(ok, d - ok, 0), want);
    }
});

test('G9 date in Asia/Bangkok', () => {
  assert.equal(bangkokDate('2026-12-20T23:59:59+07:00'), '2026-12-20');
  assert.equal(bangkokDate('2026-12-21T00:00:00+07:00'), '2026-12-21');
  assert.equal(bangkokDate('2026-12-20T16:59:59Z'), '2026-12-20');
  assert.equal(bangkokDate('2026-12-20T17:00:00Z'), '2026-12-21');
  assert.equal(bangkokDate(new Date('2026-12-31T17:00:00Z')), '2027-01-01');
});

const G9_COUNTS = [
  { unit: 'U1', status: 'OK', count: 7 },
  { unit: 'U1', status: 'WARN', count: '2' }, // pg count(*) comes back as a string
  { unit: 'U1', status: 'ALERT', count: 1 },
  { unit: 'U1', status: 'INVALID', count: 3 },
  { unit: 'U1', status: 'ERROR', count: 1 },
  { unit: 'U1', status: 'QUEUED', count: 4 },
  { unit: 'U1', status: 'PROCESSING', count: 1 },
  { unit: 'U2', status: 'INVALID', count: 1 },
  { unit: 'U2', status: 'ERROR', count: 1 },
];

test('G9 report rows: U1 70.0 total 14 · U2 NA', () => {
  const [u1, u2] = buildReport(['U1', 'U2'], G9_COUNTS);
  assert.deepEqual(
    { ...u1 },
    { unit: 'U1', total: 14, ok: 7, warn: 2, alert: 1, invalid: 3, error: 1, rate10: 700, okRate: '70.0', alertFlag: 'none' },
  );
  assert.equal(u2.okRate, 'NA');
  assert.equal(u2.alertFlag, 'none');
  assert.equal(u2.total, 2);
});

test('G9 after override: one WARN → OK gives 80.0', () => {
  const counts = G9_COUNTS.map((c) =>
    c.unit === 'U1' && c.status === 'OK' ? { ...c, count: 8 } : c.unit === 'U1' && c.status === 'WARN' ? { ...c, count: 1 } : c,
  );
  assert.equal(buildReport(['U1'], counts)[0].okRate, '80.0');
});

test('G11 CSV header, column order and same numbers as report-row', () => {
  const rows = buildReport(['U1', 'U2'], G9_COUNTS);
  const csv = reportCsv('2026-12-20', rows);
  const lines = csv.trimEnd().split('\n');
  assert.equal(lines[0], 'date,unit,total,ok,warn,alert,invalid,error,ok_rate');
  assert.equal(CSV_HEADER, lines[0]);
  assert.equal(lines[1], '2026-12-20,U1,14,7,2,1,3,1,70.0');
  assert.equal(lines[2], '2026-12-20,U2,2,0,0,0,1,1,NA');
  assert.equal(lines.length, 3);
});
