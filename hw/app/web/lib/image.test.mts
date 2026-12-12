// Unit tests of lib/image.ts with real encoded files (TEST-DATA.md sections 2–3 and 5):
// S and W come from decoded pixels; the R3 status follows via lib/rules.ts in both BUG_MODE values.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import './_ts-hook.test.mts';

const { detectImageType, measureImage, checkImageFile } = await import('./image.ts');
const { evaluateStatus } = await import('./rules.ts');

type RGB = [number, number, number];

/** PNG w × h filled with grey (128,128,128); rows y < k painted with `top`. */
async function png(w: number, h: number, k = 0, top: RGB = [255, 255, 255]): Promise<Buffer> {
  const px = Buffer.alloc(w * h * 3, 128);
  for (let y = 0; y < k; y++)
    for (let x = 0; x < w; x++) px.set(top, (y * w + x) * 3);
  return sharp(px, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer();
}

async function padTo(buf: Buffer, size: number): Promise<Buffer> {
  return Buffer.concat([buf, Buffer.alloc(size - buf.length)]);
}

const GIF_1x1 = Buffer.from('R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==', 'base64');

test('magic bytes: PNG and JPG accepted, GIF and text rejected', async () => {
  assert.equal(detectImageType(await png(128, 128)), 'png');
  const jpg = await sharp(await png(128, 128)).jpeg().toBuffer();
  assert.equal(detectImageType(jpg), 'jpeg');
  assert.equal(detectImageType(GIF_1x1), null);
  assert.equal(detectImageType(Buffer.from('not an image')), null);
  assert.equal(detectImageType(Buffer.alloc(0)), null);
});

const R3_CASES: [id: string, k: number, top: RGB, cloud: bigint, mode0: string, mode1: string][] = [
  ['TC-R3-1 w59', 59, [255, 255, 255], 5_900n, 'OK', 'OK'],
  ['TC-R3-2 w60', 60, [255, 255, 255], 6_000n, 'OK', 'INVALID'],
  ['TC-R3-3 w61', 61, [255, 255, 255], 6_100n, 'INVALID', 'INVALID'],
  ['TC-R3-4 c230', 61, [230, 230, 230], 6_100n, 'INVALID', 'INVALID'],
  ['TC-R3-5 c229', 61, [229, 255, 255], 0n, 'OK', 'OK'],
];

test('R3 cloud pixels from real PNG pixels (BUG_MODE=0 · 1)', async () => {
  const saved = process.env.BUG_MODE;
  try {
    for (const [id, k, top, cloud, mode0, mode1] of R3_CASES) {
      const s = await measureImage(await png(100, 100, k, top));
      assert.equal(s.cloudPx, cloud, id);
      assert.equal(s.totalPx, 10_000n, id);
      assert.equal(s.shortSide, 100, id);
      const input = { pPct: 10, shortSide: s.shortSide, cloudPx: s.cloudPx, totalPx: s.totalPx };
      process.env.BUG_MODE = '0';
      assert.equal(evaluateStatus(input), mode0, `${id} mode 0`);
      process.env.BUG_MODE = '1';
      assert.equal(evaluateStatus(input), mode1, `${id} mode 1`);
    }
  } finally {
    if (saved === undefined) delete process.env.BUG_MODE;
    else process.env.BUG_MODE = saved;
  }
});

test('R4 short side from real pixels, both orientations', async () => {
  const cases: [w: number, h: number, s: number, want: string][] = [
    [99, 128, 99, 'INVALID'],
    [100, 128, 100, 'OK'],
    [101, 128, 101, 'OK'],
    [128, 99, 99, 'INVALID'],
    [128, 100, 100, 'OK'],
    [128, 128, 128, 'OK'],
  ];
  for (const [w, h, s, want] of cases) {
    const st = await measureImage(await png(w, h));
    assert.equal(st.shortSide, s, `${w}x${h}`);
    assert.equal(st.cloudPx, 0n);
    assert.equal(st.totalPx, BigInt(w * h));
    for (const mode of ['0', '1']) {
      process.env.BUG_MODE = mode;
      assert.equal(evaluateStatus({ pPct: 10, ...st }), want, `${w}x${h} mode ${mode}`);
    }
  }
  delete process.env.BUG_MODE;
});

test('PNG with alpha and greyscale PNG are measured on colour only', async () => {
  const rgba = await sharp({ create: { width: 100, height: 100, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0 } } })
    .png()
    .toBuffer();
  assert.equal((await measureImage(rgba)).cloudPx, 10_000n);
  const grey = await sharp(await png(100, 100, 61)).greyscale().png().toBuffer();
  const st = await measureImage(grey);
  assert.equal(st.cloudPx, 6_100n);
});

test('G2 sizes: padded PNG 5,242,879 · 5,242,880 accepted and still decodes · 5,242,881 rejected', async () => {
  const base = await png(128, 128);
  for (const [size, ok] of [[5_242_879, true], [5_242_880, true], [5_242_881, false]] as const) {
    const buf = await padTo(base, size);
    assert.equal(buf.length, size);
    const r = await checkImageFile(`p10_${size}.png`, buf);
    assert.equal(r.ok, ok, String(size));
    if (r.ok) {
      assert.equal(r.stats.shortSide, 128);
      assert.equal(r.stats.cloudPx, 0n);
    }
  }
});

test('G2 types: real JPG accepted, fake .png and GIF rejected, truncated PNG rejected', async () => {
  const jpg = await sharp(await png(128, 128)).jpeg().toBuffer();
  const r = await checkImageFile('p10.jpg', jpg);
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.stats.type, 'jpeg');
  assert.equal((await checkImageFile('p10_fake.png', Buffer.from('not an image'))).ok, false);
  assert.equal((await checkImageFile('one.gif', GIF_1x1)).ok, false);
  const broken = (await png(128, 128)).subarray(0, 40);
  assert.equal((await checkImageFile('broken.png', Buffer.from(broken))).ok, false);
});
