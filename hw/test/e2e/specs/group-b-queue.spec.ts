import { test, expect, type APIRequestContext, type APIResponse, type Browser, type BrowserContext, type Page, type Response } from '@playwright/test';
import { fixture } from '../lib/fixtures';
import { dispatcher, login, resetJitter as reset, submitFilesApi } from '../lib/api';
import { showEvidence } from '../lib/evidence';

// รันตามลำดับไฟล์ด้วย workers: 1 (ไม่ใช้ serial mode เพื่อให้ข้อที่ล้มไม่ข้ามข้อถัดไป)

const finalStates = new Set(['OK', 'WARN', 'ALERT', 'INVALID', 'ERROR']);

type ApiItem = { item: string; unit: string; urgent: boolean; status: string; seq: number | null; attempts: number; batch_id: string };
type RowData = { item: string; status: string; urgent: string; seq: string; attempts: string; upstream: string; requestId: string; hasPPct: boolean; hasLabel: boolean };

const range = (prefix: string, from: number, to: number): string[] =>
  Array.from({ length: to - from + 1 }, (_, i) => `${prefix}${String(from + i).padStart(2, '0')}.png`);

async function apiItems(request: APIRequestContext): Promise<ApiItem[]> {
  const response = await request.get('/api/results');
  expect(response.ok(), `GET /api/results HTTP ${response.status()}`).toBeTruthy();
  return (await response.json()).items as ApiItem[];
}

async function countRows(request: APIRequestContext, status?: string): Promise<number> {
  const items = await apiItems(request);
  return status ? items.filter((item) => item.status === status).length : items.length;
}

/** ST-UP: ส่งชุดผ่าน UI และคืนคำตอบของ POST /api/submit (null ถ้าหน้าเว็บไม่ส่งคำขอ เช่น ตรวจฝั่ง client) */
async function uiSubmit(page: Page, files: string[], urgent = false): Promise<Response | null> {
  await page.goto('/submit');
  await page.getByTestId('submit-files').setInputFiles(files.map(fixture));
  if (urgent) await page.getByTestId('submit-urgent').check();
  const response = page.waitForResponse(
    (r) => r.url().includes('/api/submit') && r.request().method() === 'POST',
    { timeout: 15_000 },
  ).catch(() => null);
  await page.getByTestId('submit-send').click();
  return response;
}

async function expectUiAccepted(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/batches\/[^/]+$/, { timeout: 20_000 });
}

async function expectUiRejected(page: Page): Promise<void> {
  await expect(page.getByTestId('submit-error')).toBeVisible();
  await expect(page.getByTestId('submit-error')).not.toHaveText('');
  await page.waitForTimeout(1_000);
  expect(page.url()).not.toMatch(/\/batches\//);
}

async function readRows(page: Page): Promise<RowData[]> {
  return page.getByTestId('result-row').evaluateAll((rows) => rows.map((row) => ({
    item: row.getAttribute('data-item') ?? '',
    status: row.getAttribute('data-status') ?? '',
    urgent: row.getAttribute('data-urgent') ?? '',
    seq: row.getAttribute('data-seq') ?? '',
    attempts: row.getAttribute('data-attempts') ?? '',
    upstream: row.getAttribute('data-upstream') ?? '',
    requestId: row.getAttribute('data-request-id') ?? '',
    hasPPct: row.hasAttribute('data-p-pct'),
    hasLabel: row.hasAttribute('data-label'),
  })));
}

/** ST-WAIT: รอจนทุกแถวที่ data-item อยู่ใน items ครบจำนวนที่คาดและได้สถานะสุดท้าย */
async function waitFinal(page: Page, items: string[], expectedCount = items.length, timeoutMs = 60_000): Promise<RowData[]> {
  if (!page.url().endsWith('/results')) await page.goto('/results');
  const wanted = new Set(items);
  let rows: RowData[] = [];
  await expect.poll(async () => {
    rows = (await readRows(page)).filter((row) => wanted.has(row.item));
    return rows.length === expectedCount && rows.every((row) => finalStates.has(row.status));
  }, { timeout: timeoutMs, intervals: [1_000], message: `final status for ${expectedCount} rows` }).toBeTruthy();
  return rows;
}

async function newUserContext(browser: Browser, username: string): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const page = await context.newPage();
  await login(page, username);
  return { context, page };
}

async function apiSummary(label: string, response: APIResponse): Promise<string> {
  const retryAfter = response.headers()['retry-after'];
  return `${label}: HTTP ${response.status()}${retryAfter ? ` · Retry-After: ${retryAfter}` : ''}`;
}

/** เติมคิวปกติด้วย ST-API สลับ staff1/staff2 ให้ P ถึง total */
async function fillNormalQueue(requests: APIRequestContext[], total: number, log: string[]): Promise<void> {
  let sent = 0;
  let index = 0;
  while (sent < total) {
    const n = Math.min(30, total - sent);
    const request = requests[index % requests.length];
    const response = await submitFilesApi(request, range('p10_', 1, n).map(fixture));
    log.push(await apiSummary(`ชุดปกติ ${n} (${index % 2 === 0 ? 'staff1' : 'staff2'}) · P หลังส่ง ${sent + n}`, response));
    expect(response.status(), `normal batch ${index + 1} (n=${n})`).toBeGreaterThanOrEqual(200);
    expect(response.status(), `normal batch ${index + 1} (n=${n})`).toBeLessThan(300);
    sent += n;
    index += 1;
  }
}

test('TC-G1-1 ขนาดชุด 0 · 1 · 2 · 29 · 30 · 31', async ({ page }) => {
  await reset(page);
  await dispatcher(page, true);
  try {
    await login(page, 'staff1');
    const log: string[] = [];

    let before = await countRows(page.request, 'QUEUED');
    const r31 = await uiSubmit(page, range('p10_', 1, 31));
    await expectUiRejected(page);
    log.push(`UI 31 ไฟล์: submit-error · HTTP ${r31?.status() ?? '(ไม่ส่งคำขอ)'}`);
    expect(await countRows(page.request, 'QUEUED'), 'UI 31 → แถวเพิ่ม 0').toBe(before);

    before = await countRows(page.request, 'QUEUED');
    await uiSubmit(page, range('p10_', 1, 30));
    await expectUiAccepted(page);
    log.push(`UI 30 ไฟล์: ไป ${new URL(page.url()).pathname}`);
    expect(await countRows(page.request, 'QUEUED'), 'UI 30 → แถวเพิ่ม 30').toBe(before + 30);

    for (const n of [0, 1, 2, 29]) {
      before = await countRows(page.request, 'QUEUED');
      const response = await submitFilesApi(page.request, range('p10_', 1, n).map(fixture));
      log.push(await apiSummary(`API ${n} ไฟล์`, response));
      if (n === 0) {
        expect(response.status(), 'API 0 → 4xx').toBeGreaterThanOrEqual(400);
        expect(response.status(), 'API 0 → 4xx').toBeLessThan(500);
        expect(await countRows(page.request, 'QUEUED'), 'API 0 → แถวเพิ่ม 0').toBe(before);
      } else {
        expect(response.status(), `API ${n} → 2xx`).toBeGreaterThanOrEqual(200);
        expect(response.status(), `API ${n} → 2xx`).toBeLessThan(300);
        expect(await countRows(page.request, 'QUEUED'), `API ${n} → แถวเพิ่ม ${n}`).toBe(before + n);
      }
    }
    await showEvidence(page, 'TC-G1-1 ผลการส่งชุดขนาด 31 · 30 · 0 · 1 · 2 · 29 (Dispatcher หยุด)', log.join('\n'));
    await page.waitForTimeout(1_500);

    await page.goto('/results');
    const rows = await readRows(page);
    expect(rows).toHaveLength(62);
    for (const row of rows) {
      expect.soft(row.status, `${row.item} status`).toBe('QUEUED');
      expect.soft(row.attempts, `${row.item} data-attempts`).toBe('0');
      expect.soft(row.seq, `${row.item} data-seq`).toBe('');
    }
  } finally {
    await dispatcher(page, false);
  }
});

test('TC-G2-1 ขนาดไฟล์ 5,242,879 · 5,242,880 · 5,242,881 ไบต์', async ({ page }) => {
  await reset(page);
  await login(page, 'staff1');
  const accepted = ['p10_size5242879.png', 'p10_size5242880.png'];
  for (const name of accepted) {
    const before = await countRows(page.request);
    await uiSubmit(page, [name]);
    await expectUiAccepted(page);
    expect(await countRows(page.request), `${name} → แถวเพิ่ม 1`).toBe(before + 1);
  }

  const before = await countRows(page.request);
  await uiSubmit(page, ['p10_size5242881.png']);
  await expectUiRejected(page);
  expect(await countRows(page.request), '881 → แถวเพิ่ม 0').toBe(before);

  const api = await submitFilesApi(page.request, [fixture('p10_size5242881.png')]);
  expect(api.status(), 'ST-API 881 → 4xx').toBeGreaterThanOrEqual(400);
  expect(api.status(), 'ST-API 881 → 4xx').toBeLessThan(500);
  expect(await countRows(page.request), 'ST-API 881 → แถวเพิ่ม 0').toBe(before);

  const rows = await waitFinal(page, accepted);
  for (const row of rows) expect(row.status, `${row.item} status`).toBe('OK');
});

test('TC-G2-2 ชนิดไฟล์ตาม magic bytes · ผิดไฟล์เดียวปฏิเสธทั้งชุด', async ({ page }) => {
  await reset(page);
  await login(page, 'staff1');

  let before = await countRows(page.request);
  await uiSubmit(page, ['p10_real.jpg']);
  await expectUiAccepted(page);
  expect(await countRows(page.request), 'JPG → แถวเพิ่ม 1').toBe(before + 1);

  before = await countRows(page.request);
  await uiSubmit(page, ['p10_fake.png', 'p10_01.png', 'p10_02.png']);
  await expectUiRejected(page);
  expect(await countRows(page.request), 'ไฟล์ปลอม + PNG 2 → แถวเพิ่ม 0').toBe(before);
  const items = (await apiItems(page.request)).map((item) => item.item);
  expect(items).not.toContain('p10_01.png');
  expect(items).not.toContain('p10_02.png');

  before = await countRows(page.request);
  await uiSubmit(page, ['p10_gif.gif', 'p10_03.png']);
  await expectUiRejected(page);
  expect(await countRows(page.request), 'GIF + PNG → แถวเพิ่ม 0').toBe(before);

  const rows = await waitFinal(page, ['p10_real.jpg']);
  expect(rows[0].status, 'p10_real.jpg status').toBe('OK');
});

test('TC-G3-1 ชุดด่วน 4 · 5 · 6', async ({ page }) => {
  await reset(page);
  await dispatcher(page, true);
  try {
    await login(page, 'staff1');
    const four = range('p10_u', 1, 4);
    const five = range('p10_u', 5, 9);

    let before = await countRows(page.request);
    await uiSubmit(page, four, true);
    await expectUiAccepted(page);
    expect(await countRows(page.request), 'ด่วน 4 → แถวเพิ่ม 4').toBe(before + 4);

    before = await countRows(page.request);
    await uiSubmit(page, five, true);
    await expectUiAccepted(page);
    expect(await countRows(page.request), 'ด่วน 5 → แถวเพิ่ม 5').toBe(before + 5);

    before = await countRows(page.request);
    await uiSubmit(page, range('p10_u', 1, 6), true);
    await expectUiRejected(page);
    expect(await countRows(page.request), 'ด่วน 6 → แถวเพิ่ม 0').toBe(before);

    await page.goto('/results');
    const rows = await readRows(page);
    expect(rows.map((row) => row.item).sort()).toEqual([...four, ...five].sort());
    for (const row of rows) expect(row.urgent, `${row.item} data-urgent`).toBe('true');
  } finally {
    await dispatcher(page, false);
  }
});

test('TC-G4-1 ลำดับ 4 : 1 ของ Dispatcher (data-seq)', async ({ page }) => {
  test.setTimeout(240_000);
  const normal = range('p10_n', 1, 10);
  const urgent = range('p10_u', 1, 10);

  // ช่วง 1: มีปกติรอ
  await reset(page);
  await dispatcher(page, true);
  try {
    await login(page, 'staff1');
    await uiSubmit(page, normal);
    await expectUiAccepted(page);
    await uiSubmit(page, urgent.slice(0, 5), true);
    await expectUiAccepted(page);
    await uiSubmit(page, urgent.slice(5), true);
    await expectUiAccepted(page);
    await page.goto('/results');
  } finally {
    await dispatcher(page, false);
  }
  const rows = await waitFinal(page, [...normal, ...urgent]);
  const bySeq = new Map(rows.map((row) => [Number(row.seq), row]));
  const expected = [
    ...urgent.slice(0, 4), normal[0], ...urgent.slice(4, 8), normal[1], ...urgent.slice(8, 10), ...normal.slice(2),
  ];
  const actual = Array.from({ length: 20 }, (_, i) => bySeq.get(i + 1)?.item ?? '(ไม่มี)');
  await showEvidence(page, 'TC-G4-1 ช่วง 1 · data-seq 1–20', actual.map((item, i) => `${i + 1}: ${item}`).join('\n'));
  await page.waitForTimeout(1_500);
  expect.soft(actual, 'ลำดับ data-seq 1–20').toEqual(expected);

  // ไม่มีด่วนติดกันเกิน 4 ขณะมีปกติรอ
  let run = 0;
  for (let seq = 1; seq <= 20; seq += 1) {
    const row = bySeq.get(seq);
    const normalWaiting = rows.some((r) => r.urgent === 'false' && Number(r.seq) > seq);
    run = row?.urgent === 'true' ? run + 1 : 0;
    if (normalWaiting) expect.soft(run, `ด่วนติดกันที่ seq ${seq}`).toBeLessThanOrEqual(4);
  }
  const n03 = Number(rows.find((row) => row.item === 'p10_n03.png')?.seq);
  for (const row of rows.filter((r) => r.urgent === 'true')) {
    expect.soft(Number(row.seq), `${row.item} seq < seq ของ n03`).toBeLessThan(n03);
  }

  // ช่วง 3: ไม่มีปกติรอ
  await reset(page);
  await dispatcher(page, true);
  try {
    await uiSubmit(page, urgent.slice(0, 5), true);
    await expectUiAccepted(page);
    await uiSubmit(page, urgent.slice(5), true);
    await expectUiAccepted(page);
    await page.goto('/results');
  } finally {
    await dispatcher(page, false);
  }
  const rows3 = await waitFinal(page, urgent);
  const seq3 = new Map(rows3.map((row) => [Number(row.seq), row]));
  const actual3 = Array.from({ length: 10 }, (_, i) => seq3.get(i + 1)?.item ?? '(ไม่มี)');
  await showEvidence(page, 'TC-G4-1 ช่วง 3 · data-seq 1–10 (ด่วนล้วน)', actual3.map((item, i) => `${i + 1}: ${item} ${seq3.get(i + 1)?.status ?? ''}`).join('\n'));
  await page.waitForTimeout(1_500);
  expect.soft(actual3, 'ลำดับ data-seq 1–10').toEqual(urgent);
  for (const row of rows3) expect.soft(row.status, `${row.item} status`).toBe('OK');
});

test('TC-G5-1 ลองซ้ำ ≤ 3 · fail2 · poison · ส่งใหม่ได้', async ({ page }) => {
  test.setTimeout(180_000);
  await reset(page);
  await login(page, 'staff1');
  await uiSubmit(page, ['p10_ok.png', 'p10_fail2.png', 'p10_poison.png']);
  await expectUiAccepted(page);
  const rows = await waitFinal(page, ['p10_ok.png', 'p10_fail2.png', 'p10_poison.png']);
  const get = (item: string) => rows.find((row) => row.item === item)!;
  expect.soft(get('p10_ok.png').status).toBe('OK');
  expect.soft(get('p10_ok.png').attempts).toBe('1');
  expect.soft(get('p10_fail2.png').status).toBe('OK');
  expect.soft(get('p10_fail2.png').attempts).toBe('3');
  const poison = get('p10_poison.png');
  expect.soft(poison.status).toBe('ERROR');
  expect.soft(poison.attempts).toBe('3');
  expect.soft(poison.hasPPct, 'แถว ERROR ไม่มี data-p-pct').toBe(false);
  expect.soft(poison.hasLabel, 'แถว ERROR ไม่มี data-label').toBe(false);

  await page.waitForTimeout(10_000);
  await page.reload();
  const later = (await readRows(page)).find((row) => row.item === 'p10_poison.png')!;
  expect.soft(later.attempts, 'poison attempts หลังรอเพิ่ม 10 วินาที').toBe('3');

  await uiSubmit(page, ['p10_poison.png']);
  await expectUiAccepted(page);
  const poisonRows = await waitFinal(page, ['p10_poison.png'], 2);
  const fresh = poisonRows.find((row) => row.seq !== poison.seq)!;
  expect(fresh, 'แถว poison ใหม่ที่ data-seq ต่างจากเดิม').toBeTruthy();
  expect.soft(fresh.status).toBe('ERROR');
  expect.soft(fresh.attempts).toBe('3');
  expect.soft(Number(fresh.seq)).toBeGreaterThan(Number(poison.seq));
});

test('TC-G6-1 เพดาน 200 · รายการที่ 201 ได้ 429 · ด่วนยังรับ', async ({ page, browser }) => {
  test.setTimeout(180_000);
  await reset(page);
  await dispatcher(page, true);
  const staff2 = await newUserContext(browser, 'staff2');
  try {
    await login(page, 'staff1');
    const log: string[] = [];
    await fillNormalQueue([page.request, staff2.context.request], 199, log);

    const r200 = await submitFilesApi(page.request, [fixture('p10_01.png')]);
    log.push(await apiSummary('ปกติ 1 (P + n = 200)', r200));
    expect(r200.status(), 'P + n = 200 → 2xx').toBeGreaterThanOrEqual(200);
    expect(r200.status(), 'P + n = 200 → 2xx').toBeLessThan(300);

    const total = async () => (await countRows(page.request)) + (await countRows(staff2.context.request));
    let before = await total();
    expect(before, 'แถวทั้งหมดก่อนส่งรายการที่ 201').toBe(200);
    const r201 = await submitFilesApi(page.request, [fixture('p10_02.png')]);
    log.push(await apiSummary('ปกติ 1 (P + n = 201)', r201));
    expect.soft(r201.status(), '201 → 429').toBe(429);
    expect.soft(r201.headers()['retry-after'], 'Retry-After').toBe('60');
    expect(await total(), '201 → แถวเพิ่ม 0').toBe(before);

    const urgent = await submitFilesApi(page.request, range('p10_u', 1, 5).map(fixture), true);
    log.push(await apiSummary('ด่วน 5', urgent));
    expect.soft(urgent.status(), 'ด่วน 5 → 2xx').toBeGreaterThanOrEqual(200);
    expect.soft(urgent.status(), 'ด่วน 5 → 2xx').toBeLessThan(300);
    expect(await total(), 'ด่วน 5 → แถวเพิ่ม 5').toBe(before + 5);
    await showEvidence(page, 'TC-G6-1 ST-API · เพดานคิวปกติ 200', log.join('\n'));
    await page.waitForTimeout(2_000);

    // UI: ชุดปกติที่ถูก 429 ต้องแสดง submit-error
    before = await total();
    const uiResponse = await uiSubmit(page, ['p10_03.png']);
    await expectUiRejected(page);
    expect.soft(uiResponse?.status(), 'UI → HTTP 429').toBe(429);
    expect.soft(uiResponse?.headers()['retry-after'], 'UI → Retry-After').toBe('60');
    expect(await total(), 'UI ชุดที่ถูก 429 → แถวเพิ่ม 0').toBe(before);
    await page.waitForTimeout(1_500);

    // admin1 เปิด /telemetry ในหน้าเดียวกันเพื่อให้วิดีโอเห็นค่า
    await page.getByTestId('logout').click();
    await page.waitForURL(/\/login/, { timeout: 10_000 }).catch(() => undefined);
    await page.waitForLoadState('load');
    await login(page, 'admin1');
    await page.goto('/telemetry');
    await expect(page.getByTestId('telemetry-pending')).toHaveText('200');
    await page.waitForTimeout(1_500);
  } finally {
    await dispatcher(page, false);
    await staff2.context.close();
  }
});

test('TC-G6-2 สูตร Retry-After ตามจำนวนส่วนเกิน', async ({ page, browser }) => {
  test.setTimeout(180_000);
  await reset(page);
  await dispatcher(page, true);
  const staff2 = await newUserContext(browser, 'staff2');
  try {
    await login(page, 'staff1');
    const log: string[] = [];
    await fillNormalQueue([page.request, staff2.context.request], 200, log);
    const expected: Record<number, string> = { 1: '60', 8: '60', 9: '120', 16: '120', 17: '180' };
    for (const [n, retryAfter] of Object.entries(expected).map(([k, v]) => [Number(k), v] as const)) {
      const before = await countRows(page.request);
      const response = await submitFilesApi(page.request, range('p10_', 1, n).map(fixture));
      log.push(await apiSummary(`ปกติ n = ${n} (คาด 429 · Retry-After ${retryAfter})`, response));
      expect.soft(response.status(), `n = ${n} → 429`).toBe(429);
      expect.soft(response.headers()['retry-after'], `n = ${n} → Retry-After`).toBe(retryAfter);
      expect.soft(await countRows(page.request), `n = ${n} → แถวเพิ่ม 0`).toBe(before);
    }
    await showEvidence(page, 'TC-G6-2 Retry-After = max(60, ⌈(P + n − 200) ÷ 8⌉ × 60) · P = 200', log.join('\n'));
    await page.waitForTimeout(2_000);
  } finally {
    await dispatcher(page, false);
    await staff2.context.close();
  }
});

test('TC-TEL-1 ชุด 30 ภาพเสร็จ ≤ 60 วินาที + กระจาย 2 upstream (3 รอบ)', async ({ page, browser }) => {
  test.setTimeout(480_000);
  const files = range('p10_', 1, 30);
  const admin = await newUserContext(browser, 'admin1');
  const seconds: number[] = [];
  try {
    await login(page, 'staff1');
    for (let round = 1; round <= 3; round += 1) {
      await reset(page);
      await page.goto('/submit');
      await page.getByTestId('submit-files').setInputFiles(files.map(fixture));
      const started = Date.now();
      await page.getByTestId('submit-send').click();
      await expectUiAccepted(page);
      const rows = await waitFinal(page, files, 30, 90_000);
      const elapsed = (Date.now() - started) / 1000;
      seconds.push(elapsed);
      test.info().annotations.push({ type: `TC-TEL-1 รอบ ${round}`, description: `${elapsed.toFixed(1)} วินาที` });
      console.log(`TC-TEL-1 round ${round}: ${elapsed.toFixed(1)} s · data-upstream ตัวอย่าง ${rows[0]?.upstream}`);

      expect.soft(elapsed, `รอบ ${round} เวลาจนครบ 30 แถว (วินาที)`).toBeLessThanOrEqual(60);
      for (const row of rows) {
        expect.soft(row.status, `รอบ ${round} ${row.item} status`).toBe('OK');
        expect.soft(row.upstream, `รอบ ${round} ${row.item} data-upstream`).not.toBe('');
        expect.soft(row.requestId, `รอบ ${round} ${row.item} data-request-id`).not.toBe('');
      }
      expect.soft(new Set(rows.map((row) => row.requestId)).size, `รอบ ${round} data-request-id ไม่ซ้ำ`).toBe(30);

      await admin.page.goto('/telemetry');
      await admin.page.waitForTimeout(4_000);
      const upstreams = await admin.page.getByTestId('upstream-row').evaluateAll((list) => list.map((row) => ({
        upstream: row.getAttribute('data-upstream') ?? '',
        state: row.getAttribute('data-state') ?? '',
        count: Number(row.getAttribute('data-count')),
      })));
      const pending = (await admin.page.getByTestId('telemetry-pending').textContent())?.trim();
      await showEvidence(page, `TC-TEL-1 รอบ ${round} · ${elapsed.toFixed(1)} วินาที`, {
        upstreams, telemetryPending: pending, sampleRowUpstream: rows[0]?.upstream,
      });
      await page.waitForTimeout(1_500);
      expect.soft(upstreams, `รอบ ${round} upstream-row`).toHaveLength(2);
      for (const upstream of upstreams) {
        expect.soft(upstream.count, `รอบ ${round} ${upstream.upstream} data-count`).toBeGreaterThan(0);
        expect.soft(upstream.state, `รอบ ${round} ${upstream.upstream} data-state`).toBe('up');
      }
      expect.soft(upstreams.reduce((sum, u) => sum + u.count, 0), `รอบ ${round} ผลรวม data-count`).toBeGreaterThanOrEqual(30);
      expect.soft(pending, `รอบ ${round} telemetry-pending`).toBe('0');
    }
  } finally {
    await admin.context.close();
    await test.info().attach('tel-1-seconds.json', { body: JSON.stringify({ seconds }), contentType: 'application/json' });
  }
});
