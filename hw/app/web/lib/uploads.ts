// Uploaded images live on disk under UPLOAD_DIR (/data/uploads): <batch id>/<item id>.<png|jpg>.
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ImageType } from './image';

export const UPLOAD_DIR = process.env.UPLOAD_DIR || '/data/uploads';

export function uploadPath(batchId: string, itemId: string, type: ImageType): string {
  return path.join(UPLOAD_DIR, batchId, `${itemId}.${type === 'png' ? 'png' : 'jpg'}`);
}

export async function saveUpload(file: string, buf: Buffer): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, buf);
}

export function readUpload(file: string): Promise<Buffer> {
  return readFile(file);
}

export async function removeBatchUploads(batchId: string): Promise<void> {
  await rm(path.join(UPLOAD_DIR, batchId), { recursive: true, force: true });
}

/** Delete every stored image (test reset). */
export async function clearUploads(): Promise<void> {
  const entries = await readdir(UPLOAD_DIR).catch(() => [] as string[]);
  await Promise.all(entries.map((e) => rm(path.join(UPLOAD_DIR, e), { recursive: true, force: true })));
}

/** File name without any client-side directory part. */
export function baseName(name: string): string {
  return name.replace(/\\/g, '/').split('/').pop() || 'image';
}
