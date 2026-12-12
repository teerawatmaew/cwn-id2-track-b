# ล่าบั๊กโหมด BUG_MODE=1 (D5)

## ผลแบบไม่ดูเฉลย

### วิธีรัน

1. เปิดโหมดบั๊ก: `cd /workspace/plans/stormeye/app && BUG_MODE=1 docker compose up -d --no-deps web` แล้วรอ `/api/health` = 200
2. รันชุดทดสอบเดิมทั้งชุดโดยไม่แก้สคริปต์: `cd test/e2e && RESULTS_JSON=<work>/test/evidence/bughunt/results-bugmode.json npx playwright test` (log: `test/evidence/bughunt/run-bugmode.log`)
3. เทียบกับผลโหมดปกติ (TEST-REPORT.md) → TC ที่ผ่านในโหมดปกติแต่ไม่ผ่านในโหมดบั๊ก = จับได้ (`test/evidence/bughunt/compare.json`)
4. คืนโหมดปกติ `BUG_MODE=0 docker compose up -d --no-deps web` รอ health 200 และรัน `specs/smoke.spec.ts` ผ่าน

### เวลา (UTC)

- เปิดโหมดบั๊ก: 2026-12-12 03:53:18 · เริ่มรัน 03:53:20 · รันใช้ ≈ 6.6 นาที
- คืนโหมดปกติ + smoke ผ่าน: 2026-12-12 04:03:55

### ตารางเทียบ

| ผลรวม | โหมดปกติ | โหมดบั๊ก |
|---|---:|---:|
| ผ่าน | 42 | 38 |
| ไม่ผ่าน | 4 (SUM-2, G5-1, RES-1, G8-1) | 8 |
| ทั้งหมด | 46 | 46 |

TC ที่ไม่ผ่านทั้งสองโหมด (4 ข้อ: SUM-2, G5-1, RES-1, G8-1) เป็นข้อบกพร่องของเว็บที่มีอยู่ก่อนแล้ว ไม่นับเป็นการจับบั๊กโหมดบั๊ก ส่วน TC อื่นทั้งหมด (38 ข้อ) ผ่านเหมือนกัน รายละเอียดรายข้อดู `evidence/bughunt/compare.json`

หมายเหตุ: ไฟล์ `test/e2e/results/results.json` ของโหมดปกติถูกเขียนทับโดยการรัน smoke ตอนท้าย (ค่าตั้งต้นของ RESULTS_JSON) จึงสร้างคอลัมน์ "ปกติ" ใน compare.json ใหม่จากตาราง TEST-REPORT.md (ผลเดียวกับที่ results.json เคยบันทึก) และเก็บผล smoke ไว้ที่ `evidence/bughunt/results-smoke-after-restore.json`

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
| TC-R2-2 | `p35.png` data-status = `WARN` | `OK` | **R2** เส้นล่าง 35: ใช้ `p_pct > 35` แทน `≥ 35` (ขอบล่างหลุด) |
| TC-R3-2 | `p10_w60.png` (เมฆพอดี 60%) = `OK` | `INVALID` | **R3** ใช้ `W×100 ≥ 60×P` แทน `>` (ขอบเมฆพอดี 60% ถูกบัง) |
| TC-PRI-3 | `p90_w60.png` = `ALERT` | `INVALID` | **R3** ตัวเดียวกับข้างบน (เมฆพอดี 60% ถูกตัดเป็น INVALID ทำให้ G7 ผิดตามไปด้วย) |
| TC-G4-1 | ลำดับ data-seq: ด่วน 4 ตัวแล้วปกติ 1 (u01–u04, n01, u05–u08, n02, …) | ด่วน 5 ตัวแล้วปกติ 1 (u01–u05, n01, u06–u10, n02, …) | **G4** อัตรา 4 : 1 กลายเป็น 5 : 1 (ด่วนติดกันได้ 5 ไม่ใช่ ≤ 4) |

### จำนวนบั๊กที่คาดว่าจับได้ (นับตามกติกาที่ต่างกัน)

**3 บั๊ก**: R2 (ขอบ 35) · R3 (ขอบเมฆ 60%) · G4 (อัตรา 4 : 1) — TC-R3-2 และ TC-PRI-3 เป็นบั๊ก R3 ตัวเดียวกัน

บั๊กที่ชุดทดสอบเดิมอาจไม่ครอบคลุม (ผ่านทั้งสองโหมด) ยังอาจมีอยู่ เช่นกติกาที่ TEST-PLAN ไม่ได้ตรวจ จึงเป็นเพียงจำนวนขั้นต่ำที่จับได้

## เทียบกับ BUGS-SECRET.md

(ผู้สอบเติมภายหลัง)
