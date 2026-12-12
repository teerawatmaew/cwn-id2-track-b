import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

export default async function globalSetup(): Promise<void> {
  const fixtureDir = resolve(__dirname, '../../fixtures');
  const required = ['p10.png', 'p39.png', 'p40.png', 'p41.png', 'house.png'];
  mkdirSync(fixtureDir, { recursive: true });
  const names = new Set(readdirSync(fixtureDir));
  const manifest = resolve(fixtureDir, 'MANIFEST.csv');
  const listed = existsSync(manifest)
    ? readFileSync(manifest, 'utf8').split(/\r?\n/).slice(1).filter(Boolean).map((line) => line.split(',')[0])
    : [];
  if (required.some((name) => !names.has(name)) || listed.length === 0 || listed.some((name) => !names.has(name))) {
    execFileSync('python3', [resolve(__dirname, '../../tools/make_images.py'), fixtureDir], { stdio: 'inherit' });
  }
}
