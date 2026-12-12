#!/usr/bin/env node
// Capture the live dashboard every 20 seconds for training timelapse evidence.
// Usage: node dashboard/capture.js [URL] [output-directory]
// Requires Playwright (`npm install playwright`) and an installed Chromium browser.
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');

const url = process.argv[2] || process.env.DASHBOARD_URL || 'http://127.0.0.1:8765/';
const output = path.resolve(process.argv[3] || process.env.CAPTURE_DIR || 'timelapse');
const intervalMs = 20_000;
const privateSelectors = [
  '[data-private]', '[data-sensitive]', 'input[type=password]',
  '[aria-label*="token" i]', '[aria-label*="api key" i]', '[aria-label*="secret" i]',
  '[data-testid*="token" i]', '[data-testid*="api-key" i]', '[data-testid*="secret" i]',
].join(',');

function timestamp() {
  return new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
}

async function main() {
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: `${privateSelectors}{filter:blur(12px)!important}` });

  let stopping = false;
  const stop = () => { stopping = true; };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  try {
    while (!stopping) {
      // Re-apply masks in case the page added sensitive elements since the last frame.
      await page.locator(privateSelectors).evaluateAll(nodes => nodes.forEach(node => {
        node.style.filter = 'blur(12px)';
      })).catch(() => {});
      const filename = path.join(output, `train-${timestamp()}.png`);
      await page.screenshot({ path: filename, fullPage: false, animations: 'disabled' });
      console.log(`captured ${filename}`);
      await new Promise(resolve => setTimeout(resolve, intervalMs));
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
