import { test, expect, type Browser, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fixture, makeNamedCopies } from '../lib/fixtures';
import { dispatcher, login, readRowData, resetJitter, waitForFinalRows, submitFilesApi } from '../lib/api';

const BASE = process.env.BASE_URL ?? 'http://localhost:3430';
const TEST_KEY = 'hw-test-key';
const FINAL = new Set(['OK', 'WARN', 'ALERT', 'INVALID', 'ERROR']);
const range = (prefix: string, start: number, end: number) =>
  Array.from({ length: end - start + 1 }, (_, i) => `${prefix}${String(start + i).padStart(2, '0')}.png`);

test.afterEach(async ({ page }) => {
  try { await dispatcher(page, false); } catch { /* reset is applied at each TC start */ }
});

async function signedIn(browser: Browser, username: string) {
  const context = await browser.newContext({ baseURL: BASE });
  const page = await context.newPage();
  await login(page, username);
  return { context, page };
}

async function uiSend(page: Page, files: string[], urgent = false): Promise<string> {
  const paths = files.map((file) => file.startsWith('/') ? file : resolve(__dirname, '../../fixtures', file));
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await page.goto('/submit');
    await page.getByTestId('submit-files').setInputFiles(paths);
    if (urgent) await page.getByTestId('submit-urgent').check();
    const responsePromise = page.waitForResponse((response) => response.url().includes('/api/submit') && response.request().method() === 'POST', { timeout: 20_000 });
    await page.getByTestId('submit-send').click();
    const response = await responsePromise;
    if (response.status() === 429 && attempt < 2) {
      const seconds = Number(response.headers()['retry-after'] ?? '1');
      await page.waitForTimeout(Math.min(Math.max(seconds, 1), 60) * 1_000);
      continue;
    }
    await expect(page).toHaveURL(/\/batches\/[^/]+$/);
    return page.url();
  }
  throw new Error('UI submit kept returning HTTP 429 after Retry-After');
}

async function resultsRows(page: Page) {
  await page.goto('/results');
  return page.getByTestId('result-row');
}

async function waitCount(page: Page, expected: number, timeout = 60_000) {
  await expect.poll(async () => {
    const response = await page.request.get('/api/results');
    if (!response.ok()) return -1;
    const data = await response.json();
    const items = Array.isArray(data) ? data : data.items;
    return Array.isArray(items) ? items.length : -1;
  }, { timeout, intervals: [1_000] }).toBe(expected);
  await expect.poll(async () => {
    const response = await page.request.get('/api/results');
    if (!response.ok()) return false;
    const data = await response.json();
    const items = Array.isArray(data) ? data : data.items;
    return Array.isArray(items) && items.length === expected && items.every((x: { status?: string }) => FINAL.has(x.status ?? ''));
  }, { timeout, intervals: [1_000] }).toBe(true);
}

async function sendInChunks(page: Page, files: string[], chunkSize = 30) {
  for (let i = 0; i < files.length; i += chunkSize) {
    await uiSend(page, files.slice(i, i + chunkSize));
  }
  await waitCount(page, files.length);
}

async function reportRows(page: Page) {
  await page.goto('/report');
  await expect(page.getByTestId('report-row').first()).toBeVisible();
  return page.getByTestId('report-row');
}

function reportRow(page: Page, unit: string) {
  return page.locator(`[data-testid="report-row"][data-unit="${unit}"]`);
}

async function waitItemStatus(page: Page, item: string, status: string) {
  await expect.poll(async () => {
    const response = await page.request.get('/api/results');
    if (!response.ok()) return '';
    const data = await response.json();
    const items = Array.isArray(data) ? data : data.items;
    return items?.find((x: { item?: string }) => x.item === item)?.status ?? '';
  }, { timeout: 60_000, intervals: [1_000] }).toBe(status);
}

async function overrideViaUi(page: Page, item: string, status: string, reason: string) {
  const row = page.getByTestId('result-row').filter({ hasText: item }).first();
  await row.getByTestId('override-open').click();
  await page.getByTestId('override-status').selectOption(status);
  await page.getByTestId('override-reason').fill(reason);
  const responsePromise = page.waitForResponse((response) => response.url().includes('/api/items/') && response.request().method() === 'POST', { timeout: 15_000 });
  await page.getByTestId('override-submit').click();
  return responsePromise;
}

async function apiRecord(page: Page, item: string): Promise<Record<string, unknown>> {
  const response = await page.request.get('/api/results');
  expect(response.ok()).toBeTruthy();
  const data = await response.json();
  const items = Array.isArray(data) ? data : data.items;
  const record = items.find((x: Record<string, unknown>) => x.item === item);
  expect(record, `API record for ${item}`).toBeTruthy();
  return record;
}

async function seedG9(page1: Page, page2: Page, reviewer: Page, leaveQueued = false) {
  const u1 = [
    ...range('p10_', 1, 7), 'p45.png', 'p40.png', 'p72.png',
    'p10_s99.png', 'p90_s99.png', 'p10_h99.png', 'p10_poison.png',
  ];
  await uiSend(page1, u1);
  await page1.goto('/results');
  await waitForFinalRows(page1, u1);
  const u2 = ['p10_w61.png', 'p10_poison.png'];
  await uiSend(page2, u2);
  await page2.goto('/results');
  await waitForFinalRows(page2, u2);
  if (leaveQueued) {
    await dispatcher(reviewer, true);
    await uiSend(page1, ['p10_20.png']);
  }
}

test('TC-LOGIN-1 health, 4 accounts, build-stamp, session cookie, and p10 result', async ({ page, browser, request }) => {
  await resetJitter(page);
  const health = await request.get('/api/health');
  expect(health.status()).toBe(200);
  expect(await health.json()).toEqual({ status: 'ok' });

  const accounts = ['staff1', 'staff2', 'reviewer1', 'admin1'];
  let staffPage: Page | undefined;
  for (const username of accounts) {
    const { context, page: accountPage } = await signedIn(browser, username);
    await expect(accountPage.getByTestId('build-stamp')).toBeVisible();
    const stamp = (await accountPage.getByTestId('build-stamp').innerText()).toLowerCase();
    expect(stamp).toContain('hw-2b-');
    expect(stamp).toMatch(/mock/);
    expect(stamp).toMatch(/commit\s+\S+/i);
    expect(stamp).toMatch(/\d{4}-\d\d-\d\d.*(?:utc|z)/i);
    await accountPage.goto('/login');
    await expect(accountPage.getByTestId('build-stamp')).toBeVisible();
    if (username === 'staff1') {
      const cookies = await context.cookies();
      const session = cookies.find((cookie) => /session/i.test(cookie.name));
      expect(session, 'session cookie exists').toBeTruthy();
      expect(session?.httpOnly).toBe(true);
      expect(session?.sameSite).toBe('Lax');
      staffPage = accountPage;
    } else {
      await context.close();
    }
  }
  expect(staffPage).toBeTruthy();
  await login(staffPage!, 'staff1');
  await uiSend(staffPage!, ['p10.png']);
  await staffPage!.goto('/results');
  await waitForFinalRows(staffPage!, ['p10.png']);
  expect((await readRowData(staffPage!, 'p10.png'))['data-status']).toBe('OK');
});

test('TC-LOGIN-2 rejects bad credentials, anonymous access, and invalid test keys', async ({ page, browser }) => {
  await resetJitter(page);
  for (const [username, password] of [['staff1', 'hw-test-pass'], ['staff9', 'Hw-test-pass']]) {
    await page.goto('/login');
    await page.getByTestId('login-username').fill(username);
    await page.getByTestId('login-password').fill(password);
    await page.getByTestId('login-submit').click();
    await expect(page.getByTestId('login-error')).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
    expect((await page.request.get('/api/auth/me')).status()).toBe(401);
  }
  for (const path of ['/submit', '/results', '/report', '/telemetry']) {
    const response = await page.goto(path);
    expect(response?.status() === 403 || /\/login(?:\?|$)/.test(page.url()), `${path} is protected`).toBeTruthy();
  }
  expect((await page.request.get('/api/results')).status()).toBe(401);

  const seeded = await signedIn(browser, 'staff1');
  const batchUrl = await uiSend(seeded.page, ['p10.png']);
  await seeded.page.goto('/results');
  await waitForFinalRows(seeded.page, ['p10.png']);
  for (const headers of [{ 'X-Test-Key': 'wrong' }, {}]) {
    const denied = await seeded.page.request.post('/api/test/reset', { headers });
    expect([401, 403, 404]).toContain(denied.status());
    expect((await seeded.page.request.get('/api/results')).status()).toBe(200);
  }
  const logout = await seeded.page.request.post('/api/auth/logout');
  expect([200, 204, 302]).toContain(logout.status());
  await seeded.page.goto('/results');
  expect(/\/login(?:\?|$)/.test(seeded.page.url()) || (await seeded.page.locator('body').innerText()).includes('403')).toBeTruthy();
  expect(batchUrl).toMatch(/\/batches\//);
  await seeded.context.close();
});

test('TC-RES-1 results rows expose attributes, newest first, and batch link', async ({ page }) => {
  await resetJitter(page);
  await login(page, 'staff1');
  await uiSend(page, ['p34.png', 'p70.png']);
  await uiSend(page, ['p45.png']);
  await page.goto('/results');
  await waitForFinalRows(page, ['p34.png', 'p70.png', 'p45.png']);
  const rows = page.getByTestId('result-row');
  const rowCount = await rows.count();
  const attrs = ['data-item', 'data-unit', 'data-urgent', 'data-status', 'data-original-status', 'data-seq', 'data-attempts', 'data-upstream', 'data-request-id'];
  for (let i = 0; i < rowCount; i += 1) {
    const row = rows.nth(i);
    for (const attr of attrs) expect(await row.getAttribute(attr), `${attr} on row ${i}`).not.toBeNull();
    const label = await row.getAttribute('data-label');
    expect(label).not.toBeNull();
    expect.soft((await row.innerText()).toLowerCase(), `visible label ${label}`).toContain((label ?? '').toLowerCase());
    expect(await row.getAttribute('data-p-pct')).not.toBeNull();
    await expect(row).toContainText('สรุปจำลอง');
  }
  expect(await rows.first().getAttribute('data-item')).toBe('p45.png');
  const link = rows.filter({ hasText: 'p45.png' }).getByRole('link').first();
  await link.click();
  await expect(page).toHaveURL(/\/batches\/[^/]+$/);
  await expect(page.getByTestId('batch-summary')).toBeVisible();
});

test('TC-G8-1 override reason boundaries, trim, Thai code points, and original status', async ({ page, browser }) => {
  await resetJitter(page);
  const staff = await signedIn(browser, 'staff1');
  await login(page, 'reviewer1');
  const reviewer = { page };
  await uiSend(staff.page, ['p45.png', 'p72.png']);
  await staff.page.goto('/results');
  await waitForFinalRows(staff.page, ['p45.png', 'p72.png']);
  await reviewer.page.goto('/results');

  await overrideViaUi(reviewer.page, 'p45.png', 'OK', '123456789');
  await expect(reviewer.page.getByTestId('override-error')).toBeVisible();
  expect((await readRowData(reviewer.page, 'p45.png'))['data-status']).toBe('WARN');
  await reviewer.page.getByRole('button', { name: 'ยกเลิก' }).click();
  const acceptedOverride = await overrideViaUi(reviewer.page, 'p45.png', 'OK', '  1234567890  ');
  await expect.poll(async () => (await readRowData(reviewer.page, 'p45.png'))['data-status']).toBe('OK');
  expect((await readRowData(reviewer.page, 'p45.png'))['data-original-status']).toBe('WARN');
  expect(acceptedOverride.ok()).toBeTruthy();
  const overrideResult = await acceptedOverride.json();
  expect.soft(JSON.stringify(overrideResult)).toContain('reviewer1');
  expect.soft(JSON.stringify(overrideResult)).toMatch(/\d{4}-\d\d-\d\d|\d\d:\d\d/);
  const p72Row = reviewer.page.getByTestId('result-row').filter({ hasText: 'p72.png' });
  await p72Row.getByTestId('override-open').click();
  const statusOptions = await reviewer.page.getByTestId('override-status').locator('option').allTextContents();
  expect.soft(statusOptions).toContain('WARN');
  const canSetWarn = statusOptions.includes('WARN');
  await reviewer.page.getByTestId('override-status').selectOption(canSetWarn ? 'WARN' : 'OK');
  await reviewer.page.getByTestId('override-reason').fill('12345678901');
  await reviewer.page.getByTestId('override-submit').click();
  await expect.poll(async () => (await readRowData(reviewer.page, 'p72.png'))['data-status']).toBe('WARN');
  expect((await readRowData(reviewer.page, 'p72.png'))['data-original-status']).toBe('ALERT');
  await overrideViaUi(reviewer.page, 'p72.png', 'OK', 'เมฆบังบางส่วน');
  await expect.poll(async () => (await readRowData(reviewer.page, 'p72.png'))['data-status']).toBe('OK');
  expect((await readRowData(reviewer.page, 'p72.png'))['data-original-status']).toBe('ALERT');
  await staff.context.close();
});

test('TC-G9-1 daily report counts final statuses and reflects override', async ({ page, browser }) => {
  await resetJitter(page);
  const staff1 = await signedIn(browser, 'staff1');
  const staff2 = await signedIn(browser, 'staff2');
  const reviewer = await signedIn(browser, 'reviewer1');
  await seedG9(staff1.page, staff2.page, reviewer.page, true);
  const rows = await reportRows(reviewer.page);
  const u1 = await reportRow(reviewer.page, 'U1');
  const u2 = await reportRow(reviewer.page, 'U2');
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  expect(await reviewer.page.getByTestId('report-date').inputValue()).toBe(date);
  await expect(u1).toHaveAttribute('data-ok-rate', '70.0');
  await expect(u1).toHaveAttribute('data-total', '14');
  await expect(u1).toHaveAttribute('data-n-ok', '7');
  await expect(u1).toHaveAttribute('data-n-warn', '2');
  await expect(u1).toHaveAttribute('data-n-alert', '1');
  await expect(u1).toHaveAttribute('data-n-invalid', '3');
  await expect(u1).toHaveAttribute('data-n-error', '1');
  await expect(u1).toHaveAttribute('data-alert', 'none');
  await expect(u2).toHaveAttribute('data-ok-rate', 'NA');
  await expect(u2).toHaveAttribute('data-alert', 'none');
  await expect(u2).toHaveAttribute('data-total', '2');
  expect(await rows.count()).toBeGreaterThanOrEqual(2);
  await reviewer.page.goto('/results');
  await overrideViaUi(reviewer.page, 'p45.png', 'OK', 'แก้ผลทดสอบ G9');
  await reviewer.page.goto('/report');
  await expect.poll(async () => (await reportRow(reviewer.page, 'U1').getAttribute('data-ok-rate'))).toBe('80.0');
  await expect(await reportRow(reviewer.page, 'U1')).toHaveAttribute('data-n-ok', '8');
  await expect(await reportRow(reviewer.page, 'U1')).toHaveAttribute('data-n-warn', '1');
  await expect(await reportRow(reviewer.page, 'U1')).toHaveAttribute('data-total', '14');
  await dispatcher(reviewer.page, false);
  await Promise.all([staff1.context.close(), staff2.context.close(), reviewer.context.close()]);
});

test('TC-G10-1 report rounding and red threshold at 6.25, 49.49, 50.0, and 50.51', async ({ page, browser }) => {
  await resetJitter(page);
  const staff = await signedIn(browser, 'staff1');
  const reviewer = await signedIn(browser, 'reviewer1');
  const warnFiles = async (count: number) => makeNamedCopies(fixture('p45.png'), 'p45', count);
  const scenarios = [
    { ok: ['p10.png'], warn: 15, rate: '6.3', alert: 'red' },
    { ok: [...range('p10_', 1, 30), ...range('p10_', 1, 19)], warn: 50, rate: '49.5', alert: 'red' },
    { ok: ['p10.png'], warn: 1, rate: '50.0', alert: 'none' },
    { ok: [...range('p10_', 1, 30), ...range('p10_', 1, 20)], warn: 49, rate: '50.5', alert: 'none' },
  ];
  for (const [index, scenario] of scenarios.entries()) {
    if (index > 0) await resetJitter(staff.page);
    const warnings = await warnFiles(scenario.warn);
    await sendInChunks(staff.page, [...scenario.ok, ...warnings]);
    await reviewer.page.goto('/report');
    const row = reportRow(reviewer.page, 'U1');
    await expect(row).toHaveAttribute('data-ok-rate', scenario.rate);
    await expect(row).toHaveAttribute('data-alert', scenario.alert);
  }
  await Promise.all([staff.context.close(), reviewer.context.close()]);
});

test('TC-G10-2 49.9 and 50.1 threshold with 335 rows on one results page', async ({ page, browser }) => {
  await resetJitter(page);
  const staff = await signedIn(browser, 'staff1');
  const reviewer = await signedIn(browser, 'reviewer1');
  const okFiles = [...Array.from({ length: 5 }, () => range('p10_', 1, 30)).flat(), ...range('p10_', 1, 17)];
  const warnFiles = await makeNamedCopies(fixture('p45.png'), 'p45', 168);
  await sendInChunks(staff.page, [...okFiles, ...warnFiles]);
  await reviewer.page.goto('/report');
  await expect(reportRow(reviewer.page, 'U1')).toHaveAttribute('data-ok-rate', '49.9');
  await expect(reportRow(reviewer.page, 'U1')).toHaveAttribute('data-alert', 'red');
  await reviewer.page.goto('/results');
  await expect(reviewer.page.getByTestId('result-row')).toHaveCount(335, { timeout: 60_000 });
  const pagers = reviewer.page.getByText(/หน้าถัดไป|next page|pagination/i);
  expect(await pagers.count()).toBe(0);
  await overrideViaUi(reviewer.page, warnFiles[0].split('/').pop()!, 'OK', 'ตรวจขอบ 50.1');
  await reviewer.page.goto('/report');
  await expect.poll(async () => (await reportRow(reviewer.page, 'U1').getAttribute('data-ok-rate'))).toBe('50.1');
  await expect(reportRow(reviewer.page, 'U1')).toHaveAttribute('data-alert', 'none');
  await Promise.all([staff.context.close(), reviewer.context.close()]);
});

test('TC-G11-1 downloaded CSV columns and values match report rows', async ({ page, browser }) => {
  await resetJitter(page);
  const staff1 = await signedIn(browser, 'staff1');
  const staff2 = await signedIn(browser, 'staff2');
  const reviewer = await signedIn(browser, 'reviewer1');
  await seedG9(staff1.page, staff2.page, reviewer.page, true);
  await reviewer.page.goto('/results');
  await overrideViaUi(reviewer.page, 'p45.png', 'OK', 'แก้ผลทดสอบ G9');
  await expect.poll(async () => (await readRowData(reviewer.page, 'p45.png'))['data-status']).toBe('OK');
  await reviewer.page.goto('/report');
  const date = await reviewer.page.getByTestId('report-date').inputValue();
  const expected: Record<string, string[]> = {};
  for (const unit of ['U1', 'U2']) {
    const row = reportRow(reviewer.page, unit);
    expected[unit] = [date, unit,
      await row.getAttribute('data-total') ?? '',
      await row.getAttribute('data-n-ok') ?? '',
      await row.getAttribute('data-n-warn') ?? '',
      await row.getAttribute('data-n-alert') ?? '',
      await row.getAttribute('data-n-invalid') ?? '',
      await row.getAttribute('data-n-error') ?? '',
      await row.getAttribute('data-ok-rate') ?? ''];
  }
  const downloadPromise = reviewer.page.waitForEvent('download');
  await reviewer.page.getByTestId('report-export-csv').click();
  const download = await downloadPromise;
  const path = await download.path();
  expect(path).toBeTruthy();
  const csv = (await readFile(path!, 'utf8')).replace(/^\uFEFF/, '').trim();
  const lines = csv.split(/\r?\n/);
  expect(lines[0]).toBe('date,unit,total,ok,warn,alert,invalid,error,ok_rate');
  const parsed: Record<string, string[]> = {};
  for (const line of lines.slice(1)) {
    const fields = line.split(',');
    parsed[fields[1]] = fields;
  }
  expect(parsed.U1).toEqual([date, 'U1', '14', '8', '1', '1', '3', '1', '80.0']);
  expect(parsed.U2).toEqual([date, 'U2', '2', '0', '0', '0', '1', '1', 'NA']);
  expect(parsed.U1).toEqual(expected.U1);
  expect(parsed.U2).toEqual(expected.U2);
  await dispatcher(reviewer.page, false);
  await Promise.all([staff1.context.close(), staff2.context.close(), reviewer.context.close()]);
});

test('TC-G12-1 staff2 cannot access staff1 results or batch', async ({ page, browser }) => {
  await resetJitter(page);
  const staff1 = await signedIn(browser, 'staff1');
  const staff2 = await signedIn(browser, 'staff2');
  const batchUrl = await uiSend(staff1.page, ['p10.png', 'p72.png']);
  await staff1.page.goto('/results');
  await waitForFinalRows(staff1.page, ['p10.png', 'p72.png']);
  await staff2.page.goto('/results');
  expect(await staff2.page.locator('[data-testid="result-row"][data-unit="U1"]').count()).toBe(0);
  const apiResults = await staff2.page.request.get('/api/results');
  expect(apiResults.status()).toBe(200);
  const body = await apiResults.json();
  const items = Array.isArray(body) ? body : body.items;
  expect(items.some((item: { unit?: string }) => item.unit === 'U1')).toBe(false);
  const batchId = new URL(batchUrl).pathname.split('/').pop()!;
  const batchResponse = await staff2.page.goto(`/batches/${batchId}`);
  const bodyText = await staff2.page.locator('body').innerText();
  expect([403, 200, 302]).toContain(batchResponse?.status());
  expect(/\/login(?:\?|$)/.test(staff2.page.url()) || batchResponse?.status() === 403 || !bodyText.includes('batch-summary')).toBeTruthy();
  expect(await staff2.page.getByTestId('batch-summary').count()).toBe(0);
  expect(await staff2.page.getByTestId('result-row').count()).toBe(0);
  const apiBatch = await staff2.page.request.get(`/api/batches/${batchId}`);
  expect(apiBatch.status()).toBe(403);
  await Promise.all([staff1.context.close(), staff2.context.close()]);
});

test('TC-G12-2 admin has telemetry access but cannot submit or override', async ({ page, browser }) => {
  await resetJitter(page);
  const staff = await signedIn(browser, 'staff1');
  const admin = await signedIn(browser, 'admin1');
  const batchUrl = await uiSend(staff.page, ['p45.png']);
  await staff.page.goto('/results');
  await waitForFinalRows(staff.page, ['p45.png']);
  const row = await apiRecord(staff.page, 'p45.png');
  const itemId = row.id ?? row.item_id ?? row.itemId;
  expect(itemId).toBeTruthy();
  const batchId = new URL(batchUrl).pathname.split('/').pop()!;
  for (const [path, testId] of [['/submit', 'submit-files'], ['/results', 'result-row'], ['/report', 'report-row'], [`/batches/${batchId}`, 'batch-summary']]) {
    const response = await admin.page.goto(path);
    expect(response?.status() === 403 || /\/login(?:\?|$)/.test(admin.page.url()), `${path} denied`).toBeTruthy();
    await expect(admin.page.getByTestId(testId)).toHaveCount(0);
  }
  const telemetry = await admin.page.goto('/telemetry');
  expect(telemetry?.status()).toBe(200);
  await expect(admin.page.getByTestId('telemetry-pending')).toBeVisible();
  await expect(admin.page.getByTestId('upstream-row').first()).toBeVisible();
  const before = await staff.page.request.get('/api/results');
  const beforeData = await before.json();
  const beforeItems = (Array.isArray(beforeData) ? beforeData : beforeData.items).length;
  const submit = await submitFilesApi(admin.page.request, [fixture('p10.png')]);
  expect(submit.status()).toBe(403);
  const afterData = await (await staff.page.request.get('/api/results')).json();
  expect((Array.isArray(afterData) ? afterData : afterData.items).length).toBe(beforeItems);
  const override = await admin.page.request.post(`/api/items/${encodeURIComponent(String(itemId))}/override`, { data: { status: 'OK', reason: 'admin attempt' } });
  expect(override.status()).toBe(403);
  await expect.poll(async () => (await readRowData(staff.page, 'p45.png'))['data-status']).toBe('WARN');
  await Promise.all([staff.context.close(), admin.context.close()]);
});

test('TC-G12-3 staff cannot access reports or override, reviewer sees both units', async ({ page, browser }) => {
  await resetJitter(page);
  const staff1 = await signedIn(browser, 'staff1');
  const staff2 = await signedIn(browser, 'staff2');
  const reviewer = await signedIn(browser, 'reviewer1');
  await uiSend(staff1.page, ['p45.png']);
  await uiSend(staff2.page, ['p72.png']);
  await Promise.all([
    (async () => { await staff1.page.goto('/results'); await waitForFinalRows(staff1.page, ['p45.png']); })(),
    (async () => { await staff2.page.goto('/results'); await waitForFinalRows(staff2.page, ['p72.png']); })(),
  ]);
  for (const path of ['/report', '/telemetry']) {
    const response = await staff1.page.goto(path);
    expect(response?.status() === 403 || /\/login(?:\?|$)/.test(staff1.page.url())).toBeTruthy();
  }
  await staff1.page.goto('/results');
  await expect(staff1.page.getByTestId('result-row').filter({ hasText: 'p45.png' }).getByTestId('override-open')).toHaveCount(0);
  const record = await apiRecord(staff1.page, 'p45.png');
  const itemId = record.id ?? record.item_id ?? record.itemId;
  expect(itemId).toBeTruthy();
  const denied = await staff1.page.request.post(`/api/items/${encodeURIComponent(String(itemId))}/override`, { data: { status: 'OK', reason: 'staff attempt' } });
  expect(denied.status()).toBe(403);
  expect((await apiRecord(staff1.page, 'p45.png')).status).toBe('WARN');

  await reviewer.page.goto('/results');
  await expect.poll(async () => reviewer.page.locator('[data-testid="result-row"][data-unit="U1"]').count()).toBe(1);
  await expect(reviewer.page.locator('[data-testid="result-row"][data-unit="U2"]')).toHaveCount(1);
  await expect(reviewer.page.getByTestId('result-row').filter({ hasText: 'p45.png' }).getByTestId('override-open')).toBeVisible();
  await expect(reviewer.page.getByTestId('result-row').filter({ hasText: 'p72.png' }).getByTestId('override-open')).toBeVisible();
  await reviewer.page.goto('/report');
  await expect(reviewer.page.getByTestId('report-row')).toHaveCount(2);
  for (const path of ['/telemetry', '/submit']) {
    const response = await reviewer.page.goto(path);
    expect(response?.status() === 403 || /\/login(?:\?|$)/.test(reviewer.page.url())).toBeTruthy();
  }
  await Promise.all([staff1.context.close(), staff2.context.close(), reviewer.context.close()]);
});

