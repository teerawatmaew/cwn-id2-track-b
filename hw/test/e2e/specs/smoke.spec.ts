import { test, expect } from '@playwright/test';
import { login } from '../lib/api';

test('health endpoint responds and staff1 can sign in', async ({ page, request }) => {
  const health = await request.get('/api/health');
  expect(health.status()).toBe(200);

  await login(page, 'staff1');
  await expect(page.getByTestId('build-stamp')).toBeVisible();
});
