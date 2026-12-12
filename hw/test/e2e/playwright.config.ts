import { defineConfig } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const jsonPath = resolve(process.env.RESULTS_JSON ?? 'results/results.json');
mkdirSync(dirname(jsonPath), { recursive: true });

export default defineConfig({
  testDir: './specs',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  outputDir: 'test-results',
  globalSetup: './lib/global-setup.ts',
  reporter: [
    ['list'],
    ['json', { outputFile: jsonPath }],
  ],
  use: {
    baseURL: process.env.BASE_URL ?? 'http://localhost:3430',
    viewport: { width: 960, height: 540 },
    screenshot: 'on',
    video: { mode: 'on', size: { width: 960, height: 540 } },
    launchOptions: { chromiumSandbox: false },
  },
});
