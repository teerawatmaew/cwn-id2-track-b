# ล่าบั๊กโหมด BUG_MODE=1 รอบ 2 (D5)

## ผลแบบไม่ดูเฉลย

### วิธีรัน

1. เปิดโหมดบั๊ก: `cd /workspace/plans/stormeye/app && BUG_MODE=1 docker compose up -d --no-deps web` แล้วรอ `/api/health` = 200 (ไม่ได้เปิดอ่านไฟล์ในโฟลเดอร์นั้น)
2. รันชุดเต็มเดิมโดยไม่แก้สคริปต์: `cd test/e2e && RESULTS_JSON=/workspace/plans/stormeye-test/work/test/evidence/bughunt/results-bugmode.json npx playwright test` (log: `test/evidence/bughunt/run-bugmode.log`)
3. เทียบกับ `test/e2e/results/results.json` (โหมดปกติรอบ 2 ของ R03 ไม่ถูกแตะ) → `test/evidence/bughunt/compare.json` ทุก TC: ผลโหมดปกติ · ผลโหมดบั๊ก · จับได้หรือไม่ (ผ่านปกติ แต่ไม่ผ่านในโหมดบั๊ก = จับได้)
4. คืนโหมดปกติ `BUG_MODE=0 docker compose up -d --no-deps web` รอ health 200 แล้วรัน `specs/smoke.spec.ts` (ผล: `evidence/bughunt/results-smoke-after-restore.json`) → ผ่าน

### เวลา (UTC, 2026-12-12)

- เปิดโหมดบั๊ก (health 200): 04:39:49 · เริ่มรันชุดเต็ม ≈ 04:39:52 · จบ 04:46:25 (≈ 6.5 นาที)
- คืนโหมดปกติ (health 200): 04:46:50 · smoke ผ่านเมื่อ 04:46:53

### ตารางเทียบ

| ผลรวม | โหมดปกติ (results.json) | โหมดบั๊ก |
|---|---:|---:|
| ผ่าน | 47 | 43 |
| ไม่ผ่าน | 1 (TC-SUM-2) | 5 |
| ทั้งหมด (รวม health) | 48 | 48 |

TC-SUM-2 ล้มทั้งสองโหมด (ข้อบกพร่องของเว็บที่ R03 รายงาน: แถว ERROR ยังมี data-p-pct/data-label) จึงไม่นับว่าจับบั๊กโหมดบั๊กได้ TC อื่นทั้งหมดผ่านเหมือนกัน รายละเอียดรายข้อดู `evidence/bughunt/compare.json`

### TC ที่จับได้ (ผ่านในโหมดปกติ ไม่ผ่านในโหมดบั๊ก) — 4 ข้อ

| TC | GIF |
|---|---|
| TC-R2-2 | [GIF](evidence/bughunt/gif/TC-R2-2.gif) |
| TC-R3-2 | [GIF](evidence/bughunt/gif/TC-R3-2.gif) |
| TC-PRI-3 | [GIF](evidence/bughunt/gif/TC-PRI-3.gif) |
| TC-G4-1 | [GIF](evidence/bughunt/gif/TC-G4-1.gif) |

### อาการที่เห็นและสมมติฐาน

| TC | ค่าที่คาด | ค่าที่ได้ | สมมติฐาน (กติกา) |
|---|---|---|---|
| TC-R2-2 | `p35.png` data-status = `WARN` | `OK` | **R2** เส้นล่าง 35 ใช้ `p_pct > 35` แทน `≥ 35` (ขอบล่างหลุด) |
| TC-R3-2 | `p10_w60.png` (เมฆพอดี 60%) = `OK` | `INVALID` | **R3** ใช้ `≥ 60%` แทน `> 60%` (ขอบเมฆพอดี 60% ถูกตัดเป็น INVALID) |
| TC-PRI-3 | `p90_w60.png` = `ALERT` | `INVALID` | **R3** บั๊กเดียวกับข้างบน (ทำให้ลำดับความสำคัญ R3 ก่อน R1 เห็นผิดตามไปด้วย) |
| TC-G4-1 | ลำดับ data-seq: u01–u04, n01, u05–u08, n02, … | u01–u05, n01, u06–u10, n02, … (ด่วนติดกัน 5 ตัวก่อนแทรกปกติ) | **G4** อัตราแทรก 4 : 1 กลายเป็น 5 : 1 |

### จำนวนบั๊กที่คาดว่าจับได้ (นับตามกติกาที่ต่างกัน)

**3 บั๊ก**: R2 (ขอบ 35) · R3 (ขอบเมฆ 60%) · G4 (อัตรา 4 : 1) — TC-R3-2 และ TC-PRI-3 เป็นบั๊ก R3 ตัวเดียวกัน เป็นจำนวนขั้นต่ำ บั๊กในกติกาที่ชุดทดสอบไม่ครอบคลุมอาจยังหลุด

### เทียบกับรอบ 1 (`evidence/round1/BUG-HUNT-round1.md`)

- รอบ 1 จับได้ 4 TC (TC-R2-2 · TC-R3-2 · TC-PRI-3 · TC-G4-1) = 3 บั๊ก (R2 · R3 · G4) รอบ 2 ได้ชุดเดียวกัน อาการและสมมติฐานเหมือนเดิมทุกข้อ ไม่มีบั๊กใหม่หรือหายไป
- ผลโหมดปกติต่างกัน: รอบ 1 ล้ม 4 ข้อ (SUM-2 · G5-1 · RES-1 · G8-1) รอบ 2 เหลือ TC-SUM-2 ข้อเดียว (G5-1 · RES-1 · G8-1 ผู้พัฒนาแก้แล้ว) จึงผ่าน 47/48 เทียบ 42/46 (จำนวน TC รวมต่างกันเพราะรอบ 2 นับ health ด้วย)
- โหมดบั๊กรอบ 2 ล้ม 5 = 4 ที่จับได้ + TC-SUM-2 ที่ล้มอยู่ก่อน

## เทียบกับ BUGS-SECRET.md

