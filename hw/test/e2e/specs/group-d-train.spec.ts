import { test, expect, type Page } from '@playwright/test';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { promisify } from 'node:util';
import { showEvidence } from '../lib/evidence';

const execFileAsync = promisify(execFile);
const appDir = resolve(__dirname, '../../../sut/app');

type CommandResult = { command: string; code: number; stdout: string; stderr: string };

async function run(command: string, args: string[], env?: NodeJS.ProcessEnv): Promise<CommandResult> {
  try {
    const result = await execFileAsync(command, args, { cwd: appDir, env: { ...process.env, ...env }, timeout: 90_000, maxBuffer: 4 * 1024 * 1024 });
    return { command: [command, ...args].join(' '), code: 0, stdout: result.stdout, stderr: result.stderr };
  } catch (error) {
    const failure = error as NodeJS.ErrnoException & { code?: number | string; stdout?: string; stderr?: string };
    return {
      command: [command, ...args].join(' '),
      code: typeof failure.code === 'number' ? failure.code : 1,
      stdout: failure.stdout ?? '',
      stderr: failure.stderr ?? failure.message,
    };
  }
}

async function showCommandEvidence(page: Page, title: string, result: CommandResult, files: string[], details?: unknown): Promise<void> {
  const tail = (value: string) => value.trim().split(/\r?\n/).slice(-20).join('\n');
  await showEvidence(page, title, {
    command: result.command,
    exitCode: result.code,
    stdoutTail: tail(result.stdout),
    stderrTail: tail(result.stderr),
    files,
    ...(details === undefined ? {} : { details }),
  });
}

test('TC-FR16-1 train_lora.py --dry-run สร้างไฟล์ผลและหยุดด้วย time guard', async ({ page }) => {
  const outputDir = await mkdtemp(join(tmpdir(), 'stormeye-train-dryrun-'));
  const nonce = 'dryrun0000000000';
  const args = ['ai/train/train_lora.py', '--dry-run', '--limit', '8', '--output', outputDir];
  let result: CommandResult;
  try {
    result = await run('python3', args, { NONCE: nonce });
    const files = (await readdir(outputDir)).sort();
    const required = ['train-log.csv', 'val-log.csv', 'train-config.json', 'curves.png', 'model-card.json', 'weights'];
    expect(result.code, `คำสั่งจบด้วยรหัส ${result.code}: ${result.stderr}`).toBe(0);
    for (const file of required) expect(files, `มีไฟล์ ${file}`).toContain(file);

    const config = JSON.parse(await readFile(join(outputDir, 'train-config.json'), 'utf8')) as Record<string, unknown>;
    const configKeys = ['lora_rank', 'epochs', 'batch_size', 'learning_rate', 'image_size'];
    for (const key of configKeys) expect(config, `train-config.json มี ${key}`).toHaveProperty(key);

    const combined = `${result.stdout}\n${result.stderr}`;
    const guardLines = combined.split(/\r?\n/).filter((line) => /stopped_by_guard|time guard/i.test(line));
    expect(guardLines.join('\n'), 'ล็อกระบุว่าหยุดด้วย time guard และงบต่ำกว่า 60 นาที').toMatch(/stopped_by_guard\s*[=:]\s*True/i);
    expect(Number(config.time_budget_min), 'train-config.json มี time_budget_min ต่ำกว่า 60').toBeLessThan(60);
    expect(guardLines.join('\n'), 'ล็อกแสดงการคำนวณ time guard').toMatch(/time guard:.*budget/i);
    result.command = `NONCE=${nonce} ${result.command}`;
    await showCommandEvidence(page, 'TC-FR16-1 หลักฐาน dry-run', result, files, { trainConfig: config, timeGuard: guardLines });
  } finally {
    await rm(outputDir, { recursive: true, force: true });
  }
});

test('TC-FR16-2 eval_val.py --self-test ตรงตัวอย่าง TP4 FN1 FP2 TN3', async ({ page }) => {
  const result = await run('python3', ['ai/train/eval_val.py', '--self-test']);
  const output = `${result.stdout}\n${result.stderr}`;
  expect(result.code, `คำสั่งจบด้วยรหัส ${result.code}: ${result.stderr}`).toBe(0);
  const metrics = JSON.parse(result.stdout.trim().split(/\r?\n/, 1)[0]) as Record<string, number>;
  for (const [key, value] of Object.entries({ tp: 4, fn: 1, fp: 2, tn: 3 })) {
    expect(metrics[key], `self-test ${key}`).toBe(value);
  }
  expect(output).toMatch(/recall\s+0\.800/i);
  expect(output).toMatch(/precision\s+0\.667/i);
  expect(output).toMatch(/f1\s+0\.727/i);
  await showCommandEvidence(page, 'TC-FR16-2 หลักฐาน eval self-test', result, [], { expectedExample: 'TP=4 FN=1 FP=2 TN=3' });
});
