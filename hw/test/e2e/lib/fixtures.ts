import { copyFile, mkdir } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';

/** สร้างชื่อไฟล์ไม่ซ้ำจาก fixture เดิมสำหรับ TC ที่ต้องส่งรายการจำนวนมาก */
export async function makeNamedCopies(source: string, prefix: string, count: number): Promise<string[]> {
  const directory = resolve(__dirname, '../../fixtures/gen');
  await mkdir(directory, { recursive: true });
  const extension = source.match(/\.[^.]+$/)?.[0] ?? '.png';
  const sourcePath = source.startsWith('/') ? source : resolve(__dirname, '../../fixtures', basename(source));
  const outputs: string[] = [];
  for (let index = 1; index <= count; index += 1) {
    const target = join(directory, `${prefix}_${String(index).padStart(3, '0')}${extension}`);
    await copyFile(sourcePath, target);
    outputs.push(target);
  }
  return outputs;
}

export function fixture(name: string): string {
  return resolve(__dirname, '../../fixtures', basename(name));
}
