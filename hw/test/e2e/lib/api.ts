import { expect, type APIRequestContext, type APIResponse, type Page } from '@playwright/test';

const TEST_KEY = 'hw-test-key';

export async function reset(page: Page, attempts = 5): Promise<void> {
  let lastStatus = 0;
  for (let i = 0; i < attempts; i += 1) {
    const response = await page.request.post('/api/test/reset', {
      headers: { 'X-Test-Key': TEST_KEY },
    });
    lastStatus = response.status();
    if (response.ok()) return;
    if (i + 1 < attempts) await page.waitForTimeout(300 + Math.floor(Math.random() * 1_401));
  }
  throw new Error(`reset API failed after ${attempts} attempts (last HTTP ${lastStatus})`);
}

export async function dispatcher(page: Page, paused: boolean): Promise<APIResponse> {
  const response = await page.request.post('/api/test/dispatcher', {
    headers: { 'X-Test-Key': TEST_KEY, 'Content-Type': 'application/json' },
    data: { paused },
  });
  expect(response.ok(), `dispatcher API returned HTTP ${response.status()}`).toBeTruthy();
  return response;
}

export async function login(page: Page, username: string, password = 'Hw-test-pass'): Promise<void> {
  await page.goto('/login');
  await page.getByTestId('login-username').fill(username);
  await page.getByTestId('login-password').fill(password);
  await page.getByTestId('login-submit').click();
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
}

export async function submitFiles(page: Page, paths: string[], urgent = false): Promise<void> {
  await page.goto('/submit');
  await page.getByTestId('submit-files').setInputFiles(paths);
  if (urgent) await page.getByTestId('submit-urgent').check();
  await page.getByTestId('submit-send').click();
}

export async function submitFilesApi(
  request: APIRequestContext,
  paths: string[],
  urgent = false,
): Promise<APIResponse> {
  const fs = await import('node:fs/promises');
  const form = new FormData();
  form.set('urgent', String(urgent));
  for (const path of paths) {
    const name = path.split('/').pop() ?? 'item.png';
    const mimeType = path.endsWith('.jpg') ? 'image/jpeg' : 'image/png';
    form.append('files[]', new Blob([await fs.readFile(path)], { type: mimeType }), name);
  }
  return request.post('/api/submit', { multipart: form });
}

export async function waitForFinalRows(page: Page, items: string[], timeoutMs = 60_000): Promise<void> {
  const finalStates = new Set(['OK', 'WARN', 'ALERT', 'INVALID', 'ERROR']);
  await expect.poll(async () => {
    const rows = page.getByTestId('result-row');
    const count = await rows.count();
    const found = new Map<string, string>();
    for (let i = 0; i < count; i += 1) {
      const row = rows.nth(i);
      const item = await row.getAttribute('data-item');
      const status = await row.getAttribute('data-status');
      if (item) found.set(item, status ?? '');
    }
    return items.every((item) => finalStates.has(found.get(item) ?? ''));
  }, { timeout: timeoutMs, intervals: [1_000] }).toBeTruthy();
}

export async function readRowData(page: Page, item: string): Promise<Record<string, string | null>> {
  const data = await page.getByTestId('result-row').evaluateAll((rows, wanted) => {
    const row = rows.find((element) => element.getAttribute('data-item') === wanted);
    return row ? Object.fromEntries(
      [...row.attributes]
        .filter((attribute) => attribute.name.startsWith('data-'))
        .map((attribute) => [attribute.name, attribute.value]),
    ) : null;
  }, item);
  expect(data, `result-row for ${item}`).not.toBeNull();
  return data!;
}

/**
 * reset แบบเว้นช่วงสุ่ม 0.3–1.7 วินาที (ไม่เกิน 5 ครั้งตาม PRE-R) · reset ตอบ 500 เป็นช่วงเวลาที่วนซ้ำประมาณทุก 3 วินาที
 * การเว้น 2 วินาทีคงที่ (+ เวลารอ 1 วินาทีของคำขอที่ล้ม) จึงตกช่วงเดิมทุกครั้ง
 */
export async function resetJitter(page: Page, attempts = 5): Promise<void> {
  let lastStatus = 0;
  for (let i = 0; i < attempts; i += 1) {
    const response = await page.request.post('/api/test/reset', { headers: { 'X-Test-Key': TEST_KEY } });
    lastStatus = response.status();
    if (response.ok()) return;
    if (i + 1 < attempts) await page.waitForTimeout(300 + Math.floor(Math.random() * 1_400));
  }
  throw new Error(`reset API failed after ${attempts} attempts (last HTTP ${lastStatus})`);
}
