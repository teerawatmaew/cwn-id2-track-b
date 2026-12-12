# ล่าบั๊กโหมด BUG_MODE=1 รอบ 3 (D5)

## ผลแบบไม่ดูเฉลย

### วิธีรัน

1. เปิดโหมดบั๊ก: `cd /workspace/plans/stormeye/app && BUG_MODE=1 docker compose up -d --no-deps web` แล้วรอ `/api/health` = 200 (ไม่ได้เปิดอ่านไฟล์ในโฟลเดอร์นั้น)
2. รันชุดเต็มด้วยสคริปต์ที่แก้แล้ว (แก้ TC-SUM-2 โดย R05) โดยไม่แก้สคริปต์เพิ่ม: `cd test/e2e && RESULTS_JSON=/workspace/plans/stormeye-test/work/test/evidence/bughunt/results-bugmode.json npx playwright test` (log: `test/evidence/bughunt/run-bugmode.log`)
3. เทียบกับ `test/e2e/results/results.json` (โหมดปกติรอบ 3 ของ R05 ไม่ถูกเขียนทับ) → `test/evidence/bughunt/compare.json` (ผลโหมดปกติ · ผลโหมดบั๊ก · จับได้หรือไม่)
4. คืนโหมดปกติ `BUG_MODE=0 docker compose up -d --no-deps web` รอ health 200 แล้วรัน `specs/smoke.spec.ts` (ผล: `evidence/bughunt/results-smoke-after-restore.json`) → ผ่าน
5. ผลรอบ 2 ย้ายไป `evidence/round2/bughunt/` และ `evidence/round2/BUG-HUNT-round2.md`

### เวลา (UTC, 2026-12-12)

- เปิดโหมดบั๊ก (health 200): 06:41:15 · รันชุดเต็ม 06:41:18 – 06:47:38 (≈ 6.3 นาที)
- คืนโหมดปกติ (health 200): 06:49:07 · smoke ผ่านเมื่อ 06:49:10

### ตารางเทียบ

| ผลรวม | โหมดปกติ (results.json) | โหมดบั๊ก |
|---|---:|---:|
| ผ่าน | 48 | 44 |
| ไม่ผ่าน | 0 | 4 |
| ทั้งหมด (รวม smoke/health) | 48 | 48 |

รายข้อทั้ง 48 ดู `evidence/bughunt/compare.json` (TC ที่ล้มในโหมดบั๊กทั้งหมดผ่านในโหมดปกติ จึงนับเป็น "จับได้" ทั้ง 4 ข้อ)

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
| TC-PRI-3 | `p90_w60.png` = `ALERT` | `INVALID` | **R3** บั๊กเดียวกับข้างบน (เมฆพอดี 60% บัง R1) |
| TC-G4-1 | ลำดับ data-seq: u01–u04, n01, u05–u08, n02, … | u01–u05, n01, u06–u10, n02, … | **G4** อัตราแทรก 4 : 1 กลายเป็น 5 : 1 |

### จำนวนบั๊กที่คาดว่าจับได้

**3 บั๊ก**: R2 (ขอบ 35) · R3 (ขอบเมฆ 60%) · G4 (อัตรา 4 : 1) — TC-R3-2 และ TC-PRI-3 เป็นบั๊ก R3 ตัวเดียวกัน เป็นจำนวนขั้นต่ำ บั๊กในกติกาที่ชุดทดสอบไม่ครอบคลุมอาจยังหลุด

### เทียบกับรอบ 1 และรอบ 2

- รอบ 1 ([`evidence/round1/BUG-HUNT-round1.md`](evidence/round1/BUG-HUNT-round1.md)) และรอบ 2 ([`evidence/round2/BUG-HUNT-round2.md`](evidence/round2/BUG-HUNT-round2.md)) จับได้ 4 TC เดียวกัน = 3 บั๊กเดียวกัน (R2 · R3 · G4) รอบ 3 ได้ชุดเดียวกันอีก อาการและสมมติฐานเหมือนเดิมทุกข้อ ไม่มีบั๊กใหม่หรือหายไป
- ต่างจากรอบ 2: โหมดบั๊กล้ม 4 (รอบ 2 ล้ม 5) เพราะ TC-SUM-2 ที่ล้มทั้งสองโหมดในรอบ 2 เป็นสคริปต์ผิด (`toBeNull` กับ `undefined`) แก้แล้วและผ่านทั้งสองโหมด; โหมดปกติผ่าน 48/48 (รอบ 2: 47/48)

## เทียบกับ BUGS-SECRET.md

