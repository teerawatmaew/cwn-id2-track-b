#!/usr/bin/env node
// Timelapse capture for the Live Training Dashboard (README ขั้นที่ 4). Runs ON OUR MACHINE, never on the rented one.
// Every 20 s while ~/hw/PHASE (read through the dashboard API) is `train` or `eval`:
//   1. open https://cloud.vast.ai/instances/ with our own Playwright storage state, blur email / balance / API key,
//      screenshot it and put that image into panel 1 of the dashboard (the storage state stays on our machine);
//   2. screenshot the dashboard (1280 × 720, JPEG quality 70) as frames/train_0001.jpg, … or frames/eval_0001.jpg, …;
//   3. copy the frame at once to the rented machine: ~/evidence/evidence/live/timelapse/frames/ (scp).
// Usage (tunnel first: ssh -p <port> -N -L 8765:127.0.0.1:8765 root@<host>):
//   VAST_STATE=~/secrets/vast-state.json SCP_TARGET=root@<host>:evidence/evidence/live/timelapse/frames/ SCP_PORT=<port> \
//   node app/dashboard/capture.js [DASHBOARD_URL] [FRAMES_DIR]
// env: VAST_STATE (storage state JSON, outside the repo) · SCP_TARGET · SCP_PORT · SSH_KEY · INTERVAL_MS (20000)
//      PHASES (train,eval) · VAST_URL. Requires `npm install playwright` + `npx playwright install chromium`.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { chromium } = require('playwright');

const url = process.argv[2] || process.env.DASHBOARD_URL || 'http://127.0.0.1:8765/';
const framesDir = path.resolve(process.argv[3] || process.env.FRAMES_DIR || 'timelapse/frames');
const intervalMs = Number(process.env.INTERVAL_MS || 20_000);
const phases = new Set((process.env.PHASES || 'train,eval').split(','));
const vastUrl = process.env.VAST_URL || 'https://cloud.vast.ai/instances/';
const vastState = process.env.VAST_STATE || '';
const MAX_BYTES = 150 * 1024;

// Blur before every capture: e-mail addresses, money that is not a price per hour (balance / credit), long keys.
const BLUR_CSS = `[class*="email" i],[class*="balance" i],[class*="credit" i],[class*="api-key" i],[class*="apikey" i],
  [data-testid*="email" i],[data-testid*="balance" i],input[type=password]{filter:blur(9px)!important}`;
function blurSensitive() {
  const email = /[\w.+-]+@[\w-]+(\.[\w-]+)+/;
  const money = /\$\s?\d[\d,]*(\.\d+)?(?!\d|[.,]\d|\s*\/\s*h)/i; // "$12.34" yes · "$0.62/hr" no (rent per hour stays visible)
  const key = /\b[a-f0-9]{32,}\b|\b[A-Za-z0-9_-]{40,}\b/;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n; let count = 0;
  while ((n = walker.nextNode())) {
    const t = n.textContent || '';
    if ((email.test(t) || money.test(t) || key.test(t)) && n.parentElement) { n.parentElement.style.filter = 'blur(9px)'; count++; }
  }
  document.querySelectorAll('input').forEach((i) => { if (email.test(i.value) || key.test(i.value)) { i.style.filter = 'blur(9px)'; count++; } });
  return count;
}

function nextIndex(prefix) {
  let max = 0;
  for (const f of fs.existsSync(framesDir) ? fs.readdirSync(framesDir) : []) {
    const m = new RegExp(`^${prefix}_(\\d{4})\\.jpg$`).exec(f);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max + 1;
}

function copyToRental(file) {
  if (!process.env.SCP_TARGET) return 'SCP_TARGET not set (copy skipped)';
  const args = ['-q', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10'];
  if (process.env.SSH_CONFIG) args.push('-F', process.env.SSH_CONFIG); // own known_hosts / key for the rented host
  if (process.env.SCP_PORT) args.push('-P', process.env.SCP_PORT);
  if (process.env.SSH_KEY) args.push('-i', process.env.SSH_KEY);
  const r = spawnSync('scp', [...args, file, process.env.SCP_TARGET], { encoding: 'utf8', timeout: 30_000 });
  return r.status === 0 ? 'copied' : `scp failed: ${(r.stderr || r.error || '').toString().trim()}`;
}

async function vastShot(context) {
  if (!context) return null;
  const page = await context.newPage();
  try {
    // cloud.vast.ai keeps polling, so 'networkidle' never fires (tested 15 Dec 2569 with a real login): wait for load + 5 s
    await page.goto(vastUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForLoadState('load', { timeout: 10_000 }).catch(() => {});
    await page.waitForTimeout(5_000);
    await page.addStyleTag({ content: BLUR_CSS });
    const blurred = await page.evaluate(blurSensitive);
    await page.waitForTimeout(300);
    const buf = await page.screenshot({ type: 'jpeg', quality: 70 });
    return { url: `data:image/jpeg;base64,${buf.toString('base64')}`, blurred };
  } catch (e) {
    console.error(`vast.ai screenshot failed: ${e.message}`);
    return null;
  } finally {
    await page.close();
  }
}

async function main() {
  fs.mkdirSync(framesDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const dash = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
  const vast = vastState
    ? await browser.newContext({ storageState: vastState, viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
    : null;
  if (!vast) console.warn('VAST_STATE not set: panel 1 will show a placeholder');
  await dash.goto(url, { waitUntil: 'networkidle' });
  let stopping = false;
  process.on('SIGINT', () => { stopping = true; });
  process.on('SIGTERM', () => { stopping = true; });
  while (!stopping) {
    const t0 = Date.now();
    try {
      const status = await (await fetch(new URL('/api/status', url), { cache: 'no-store' })).json();
      if (phases.has(status.phase)) {
        const shot = await vastShot(vast);
        if (shot) await dash.evaluate(([u, w]) => window.setVastShot(u, w), [shot.url, new Date().toISOString().slice(11, 19) + 'Z']);
        await dash.evaluate(() => (typeof refresh === 'function' ? refresh() : null));
        await dash.waitForTimeout(500);
        const file = path.join(framesDir, `${status.phase}_${String(nextIndex(status.phase)).padStart(4, '0')}.jpg`);
        await dash.screenshot({ path: file, type: 'jpeg', quality: 70, fullPage: false, animations: 'disabled' });
        const size = fs.statSync(file).size;
        console.log(`${new Date().toISOString()} ${path.basename(file)} ${(size / 1024).toFixed(0)} KB${size > MAX_BYTES ? ' (over 150 KB!)' : ''}` +
          `${shot ? ` · vast blurred ${shot.blurred}` : ''} · ${copyToRental(file)}`);
      } else {
        console.log(`${new Date().toISOString()} phase ${status.phase}: no frame`);
      }
    } catch (e) {
      console.error(`capture failed: ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, Math.max(0, intervalMs - (Date.now() - t0))));
  }
  await browser.close();
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
