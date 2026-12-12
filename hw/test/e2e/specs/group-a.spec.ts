import { test, expect, type Page } from '@playwright/test';
import { fixture } from '../lib/fixtures';
import { login, readRowData, reset, submitFiles, waitForFinalRows } from '../lib/api';

const finalStates = ['OK', 'WARN', 'ALERT', 'INVALID', 'ERROR'];

async function startCase(page: Page, files: string[]): Promise<string> {
  await reset(page);
  await login(page, 'staff1');
  await submitFiles(page, files.map(fixture));
  const batchUrl = page.url();
  await expect(page).toHaveURL(/\/batches\//);
  await page.goto('/results');
  await waitForFinalRows(page, files);
  return batchUrl;
}

async function expectRow(page: Page, item: string, expected: Record<string, string>): Promise<void> {
  const data = await readRowData(page, item);
  for (const [key, value] of Object.entries(expected)) {
    expect(data[key], `${item} ${key}`).toBe(value);
  }
  expect(finalStates).toContain(data['data-status']);
  expect(data['data-attempts']).toBe('1');
  expect(data['data-original-status']).toBe(data['data-status']);
  expect(data['data-seq']).not.toBe('');
  expect(data['data-upstream']).not.toBe('');
  expect(data['data-request-id']).not.toBe('');
}

test('TC-R1-1 p39 → WARN', async ({ page }) => {
  await startCase(page, ['p39.png']);
  await expectRow(page, 'p39.png', { 'data-status': 'WARN', 'data-p-pct': '39', 'data-label': 'undamaged' });
});

test('TC-R1-2 p40 → WARN', async ({ page }) => {
  await startCase(page, ['p40.png']);
  await expectRow(page, 'p40.png', { 'data-status': 'WARN', 'data-p-pct': '40' });
});

test('TC-R1-3 p41 → WARN', async ({ page }) => {
  await startCase(page, ['p41.png']);
  await expectRow(page, 'p41.png', { 'data-status': 'WARN', 'data-p-pct': '41' });
});

test('TC-R1-4 p69 → WARN', async ({ page }) => {
  await startCase(page, ['p69.png']);
  await expectRow(page, 'p69.png', { 'data-status': 'WARN', 'data-p-pct': '69', 'data-label': 'damaged' });
});

test('TC-R1-5 p70 → ALERT', async ({ page }) => {
  await startCase(page, ['p70.png']);
  await expectRow(page, 'p70.png', { 'data-status': 'ALERT', 'data-p-pct': '70' });
});

test('TC-R1-6 p71 → ALERT', async ({ page }) => {
  await startCase(page, ['p71.png']);
  await expectRow(page, 'p71.png', { 'data-status': 'ALERT', 'data-p-pct': '71' });
});

test('TC-R1-7 p0, p100, p65, p66 → OK, ALERT, WARN, WARN', async ({ page }) => {
  await startCase(page, ['p0.png', 'p100.png', 'p65.png', 'p66.png']);
  await expectRow(page, 'p0.png', { 'data-status': 'OK', 'data-p-pct': '0' });
  await expectRow(page, 'p100.png', { 'data-status': 'ALERT', 'data-p-pct': '100' });
  await expectRow(page, 'p65.png', { 'data-status': 'WARN', 'data-p-pct': '65' });
  await expectRow(page, 'p66.png', { 'data-status': 'WARN', 'data-p-pct': '66' });
});

test('TC-R2-1 p34 → OK', async ({ page }) => {
  await startCase(page, ['p34.png']);
  await expectRow(page, 'p34.png', { 'data-status': 'OK', 'data-p-pct': '34' });
});

test('TC-R2-2 p35 → WARN', async ({ page }) => {
  await startCase(page, ['p35.png']);
  await expectRow(page, 'p35.png', { 'data-status': 'WARN', 'data-p-pct': '35' });
});

test('TC-R2-3 p36 → WARN', async ({ page }) => {
  await startCase(page, ['p36.png']);
  await expectRow(page, 'p36.png', { 'data-status': 'WARN', 'data-p-pct': '36' });
});

test('TC-R3-1 p10_w59 → OK', async ({ page }) => {
  await startCase(page, ['p10_w59.png']);
  await expectRow(page, 'p10_w59.png', { 'data-status': 'OK', 'data-p-pct': '10' });
});

test('TC-R3-2 p10_w60 → OK', async ({ page }) => {
  await startCase(page, ['p10_w60.png']);
  await expectRow(page, 'p10_w60.png', { 'data-status': 'OK', 'data-p-pct': '10' });
});

test('TC-R3-3 p10_w61 → INVALID', async ({ page }) => {
  await startCase(page, ['p10_w61.png']);
  await expectRow(page, 'p10_w61.png', { 'data-status': 'INVALID', 'data-attempts': '1' });
});

test('TC-R3-4 p10_c230, p10_c229 → INVALID, OK', async ({ page }) => {
  await startCase(page, ['p10_c230.png', 'p10_c229.png']);
  await expectRow(page, 'p10_c230.png', { 'data-status': 'INVALID' });
  await expectRow(page, 'p10_c229.png', { 'data-status': 'OK' });
});

test('TC-R4-1 p10_s99 → INVALID', async ({ page }) => {
  await startCase(page, ['p10_s99.png']);
  await expectRow(page, 'p10_s99.png', { 'data-status': 'INVALID' });
});

test('TC-R4-2 p10_s100 → OK', async ({ page }) => {
  await startCase(page, ['p10_s100.png']);
  await expectRow(page, 'p10_s100.png', { 'data-status': 'OK' });
});

test('TC-R4-3 p10_s101 → OK', async ({ page }) => {
  await startCase(page, ['p10_s101.png']);
  await expectRow(page, 'p10_s101.png', { 'data-status': 'OK' });
});

test('TC-R4-4 p10_h99, p10_h100 → INVALID, OK', async ({ page }) => {
  await startCase(page, ['p10_h99.png', 'p10_h100.png']);
  await expectRow(page, 'p10_h99.png', { 'data-status': 'INVALID' });
  await expectRow(page, 'p10_h100.png', { 'data-status': 'OK' });
});

test('TC-PRI-1 p90_w61 → INVALID', async ({ page }) => {
  await startCase(page, ['p90_w61.png']);
  await expectRow(page, 'p90_w61.png', { 'data-status': 'INVALID', 'data-p-pct': '90' });
});

test('TC-PRI-2 p90_s99 → INVALID', async ({ page }) => {
  await startCase(page, ['p90_s99.png']);
  await expectRow(page, 'p90_s99.png', { 'data-status': 'INVALID', 'data-p-pct': '90' });
});

test('TC-PRI-3 p90_w60 → ALERT, p35_w60 → WARN', async ({ page }) => {
  await startCase(page, ['p90_w60.png', 'p35_w60.png']);
  await expectRow(page, 'p90_w60.png', { 'data-status': 'ALERT', 'data-p-pct': '90' });
  await expectRow(page, 'p35_w60.png', { 'data-status': 'WARN', 'data-p-pct': '35' });
});

test('TC-SUM-1 p10, p45, p72, p90 → batch summary', async ({ page }) => {
  const files = ['p10.png', 'p45.png', 'p72.png', 'p90.png'];
  await startCase(page, files);
  await page.getByTestId('result-row').filter({ hasText: 'p10.png' }).getByRole('link').click();
  await expect(page).toHaveURL(/\/batches\//);
  const summary = page.getByTestId('batch-summary');
  await expect(summary).toBeVisible();
  await expect(summary).toHaveAttribute('data-n-ok', '1');
  await expect(summary).toHaveAttribute('data-n-warn', '1');
  await expect(summary).toHaveAttribute('data-n-alert', '2');
  const items = page.getByTestId('batch-summary-item');
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText('สรุปจำลอง p90');
  await expect(items.nth(1)).toContainText('สรุปจำลอง p72');
  await expect(items.nth(2)).toContainText('สรุปจำลอง p45');
  await expect(items.locator('[data-item="p10.png"]')).toHaveCount(0);
});

test('TC-SUM-2 p80 ties and poison error → top three by seq', async ({ page }) => {
  const files = ['p80_a.png', 'p80_b.png', 'p80_c.png', 'p80_d.png', 'p72_poison.png'];
  await startCase(page, files);
  for (const item of files.slice(0, 4)) {
    await expectRow(page, item, { 'data-status': 'ALERT', 'data-p-pct': '80' });
  }
  const poison = await readRowData(page, 'p72_poison.png');
  expect(poison['data-status']).toBe('ERROR');
  expect(poison['data-attempts']).toBe('3');
  expect.soft(poison['data-p-pct'] ?? null, 'ERROR row must not expose data-p-pct').toBeNull();
  expect.soft(poison['data-label'] ?? null, 'ERROR row must not expose data-label').toBeNull();

  const tiedRows = await Promise.all(files.slice(0, 4).map(item => readRowData(page, item)));
  const expectedItems = files.slice(0, 4)
    .map((item, index) => ({ item, seq: Number(tiedRows[index]['data-seq']) }))
    .sort((a, b) => a.seq - b.seq)
    .slice(0, 3)
    .map(entry => entry.item);
  await page.getByTestId('result-row').filter({ hasText: 'p80_a.png' }).getByRole('link').click();
  await expect(page).toHaveURL(/\/batches\//);
  const summary = page.getByTestId('batch-summary');
  await expect(summary).toBeVisible();
  await expect(summary).toHaveAttribute('data-n-alert', '4');
  await expect(summary).toHaveAttribute('data-n-error', '1');
  const items = page.getByTestId('batch-summary-item');
  await expect(items).toHaveCount(3);
  // Each summary text includes the original item name and its summary.
  for (const [index, item] of expectedItems.entries()) {
    await expect(items.nth(index)).toContainText(item);
    await expect(items.nth(index)).toContainText('สรุปจำลอง p80');
  }
  await expect(items.locator('[data-item="p72_poison.png"]')).toHaveCount(0);
});

test('TC-MOCK-1 house → default p10 OK', async ({ page }) => {
  await startCase(page, ['house.png']);
  await expectRow(page, 'house.png', {
    'data-status': 'OK', 'data-p-pct': '10', 'data-label': 'undamaged',
  });
  await expect(page.getByTestId('result-row').filter({ hasText: 'house.png' })).toContainText('สรุปจำลอง p10');
});

test('TC-ANS-1 p49, p50, p101 → parsed labels, probabilities and summaries', async ({ page }) => {
  const files = ['p49.png', 'p50.png', 'p101.png'];
  await startCase(page, files);
  await expectRow(page, 'p49.png', { 'data-status': 'WARN', 'data-p-pct': '49', 'data-label': 'undamaged' });
  await expectRow(page, 'p50.png', { 'data-status': 'WARN', 'data-p-pct': '50', 'data-label': 'damaged' });
  await expectRow(page, 'p101.png', { 'data-status': 'OK', 'data-p-pct': '10', 'data-label': 'undamaged' });
  for (const [item, summary] of [['p49.png', 'สรุปจำลอง p49'], ['p50.png', 'สรุปจำลอง p50'], ['p101.png', 'สรุปจำลอง p10']]) {
    const row = page.getByTestId('result-row').filter({ hasText: item });
    await expect(row).toContainText(summary);
  }
});
