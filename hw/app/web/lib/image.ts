// Image checks done at submit time: G2 file type by magic bytes, then real pixels via sharp
// for S (short side), W (cloud pixels: R, G, B all ≥ 230) and P (total pixels).
import sharp from 'sharp';
import { MAX_FILE_BYTES, R3_WHITE_MIN } from './rules';

export type ImageType = 'png' | 'jpeg';

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_MAGIC = [0xff, 0xd8, 0xff];

const startsWith = (buf: Uint8Array, magic: number[]) =>
  buf.length >= magic.length && magic.every((b, i) => buf[i] === b);

/** G2: JPG/PNG by magic bytes only (the file name and extension are ignored). */
export function detectImageType(buf: Uint8Array): ImageType | null {
  if (startsWith(buf, PNG_MAGIC)) return 'png';
  if (startsWith(buf, JPEG_MAGIC)) return 'jpeg';
  return null;
}

export interface ImageStats {
  type: ImageType;
  width: number;
  height: number;
  shortSide: number;
  cloudPx: bigint;
  totalPx: bigint;
}

/** Decode the pixels and count S, W, P. Throws if the bytes are not a decodable JPG/PNG. */
export async function measureImage(buf: Buffer): Promise<ImageStats> {
  const type = detectImageType(buf);
  if (!type) throw new Error('not a JPG or PNG file');
  const { data, info } = await sharp(buf, { failOn: 'error' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const total = width * height;
  let white = 0;
  for (let i = 0; i < total; i++) {
    const o = i * channels;
    const r = data[o];
    const g = channels >= 3 ? data[o + 1] : r;
    const b = channels >= 3 ? data[o + 2] : r;
    if (r >= R3_WHITE_MIN && g >= R3_WHITE_MIN && b >= R3_WHITE_MIN) white++;
  }
  return { type, width, height, shortSide: Math.min(width, height), cloudPx: BigInt(white), totalPx: BigInt(total) };
}

export type FileCheck = { ok: true; stats: ImageStats } | { ok: false; error: string };

/** G2 for one file: type by magic bytes, size ≤ 5,242,880 bytes, and pixels must decode. */
export async function checkImageFile(name: string, buf: Buffer): Promise<FileCheck> {
  if (buf.length > MAX_FILE_BYTES) return { ok: false, error: `${name}: ไฟล์ใหญ่เกิน 5 MB` };
  if (!detectImageType(buf)) return { ok: false, error: `${name}: รับเฉพาะไฟล์ JPG หรือ PNG` };
  try {
    return { ok: true, stats: await measureImage(buf) };
  } catch {
    return { ok: false, error: `${name}: อ่านภาพไม่ได้` };
  }
}
