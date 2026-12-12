# Test Plan · StormEye (โจทย์ 6 · แทร็ก B · ผู้สอบเลข 2 · โหมดจำลอง)

**ระยะ:** D2 · **ระบบที่ทดสอบ:** เว็บ StormEye โหมดจำลอง (`AI_MODE=mock`) ที่ `http://localhost:3430` · ป้ายเครื่อง `hw-2b-<nonce6>`
**อ้างอิง:** [docs/REQUIREMENTS.md](../docs/REQUIREMENTS.md) (FR-01…FR-18 · G1–G12 · R1–R4) · [docs/TEST-DATA.md](../docs/TEST-DATA.md) (ค่าขอบและรหัส TC หลัก) · [docs/DESIGN.md](../docs/DESIGN.md) หัวข้อ 6–7 · [test/CHARTERS.md](CHARTERS.md) · [test/EXPLORATION.md](EXPLORATION.md) · โจทย์ `spec/06_stormeye.md` หัวข้อ 4 · 5 · 9 และ `spec/README.md` หัวข้อ "ข้อกำหนดของเว็บเพื่อการตรวจ"
**จำนวน Test Case:** 47 ข้อ (Must 38 · Should 9) · กลุ่ม A 25 · กลุ่ม B 9 · กลุ่ม C 11 · กลุ่ม D 2 · มี Test Case ขั้นต่ำ 19 ข้อของ `06_stormeye.md` หัวข้อ 9 ครบด้วยรหัสเดิม

---

## 1. ขอบเขต

### 1.1 ในขอบเขต (ทดสอบแบบกล่องดำผ่าน UI และ HTTP API ของเว็บโหมดจำลอง)

| หมวด | สิ่งที่ทดสอบ |
|---|---|
| กติกาสถานะ | R1 · R2 · R3 · R4 ที่ค่าขอบ 3 จุด + ค่าขอบเสริม · ลำดับสถานะ G7 · การคิด S และ W จากพิกเซลจริง |
| ตัวจำลองและการแปลงคำตอบ | รูปแบบชื่อไฟล์ `p<p_pct>` · ค่าตั้งต้น `p10` · `label` ที่ขอบ 49/50 · `summary_th` · รายการ `ERROR` ไม่มี `answer` |
| การส่งงานและคิว | G1 · G2 · G3 · G6 (รวม `Retry-After`) · ลำดับ Dispatcher G4 · ลองซ้ำ G5 (`fail2` · `poison`) · `/telemetry` · กระจายงาน 2 upstream · ความเร็วชุด 30 ภาพ |
| หน้าผลและสรุปชุด | `result-row` และ `data-*` ครบ · ใหม่อยู่บน · ≥ 300 แถวไม่แบ่งหน้า · `batch-summary` |
| แก้ผลและรายงาน | G8 · G9 · G10 · G11 |
| สิทธิ์และล็อกอิน | FR-01 · G12 ทั้งระดับหน้าและ API · `build-stamp` · `/api/health` · API ทดสอบต้องมี `X-Test-Key` |

### 1.2 นอกขอบเขต (พร้อมเหตุผลและที่ที่ตรวจแทน)

| เรื่อง | เหตุผล | ตรวจที่ใด |
|---|---|---|
| Failover V16 (`docker compose stop mock-ai-1`) | เว็บโหมดจำลองเป็นของกลางที่ห้ามปิดหรือแก้ container ในระยะนี้ | ระยะ C (GPU · แบบที่ 3) และชุดทดสอบของผู้สอน · ในแผนนี้ตรวจเฉพาะ `data-state="up"` และการกระจายงาน (TC-TEL-1) |
| G5 เวลา 59 / 60 / 61 วินาที | ควบคุมเวลาตอบของ mock จากภายนอกไม่ได้ | unit test ของ Dispatcher (TEST-DATA หัวข้อ 3 แถว G5 เวลา) |
| G9 วันที่ 23:59:59 / 00:00:00 | เว็บใช้เวลาเซิร์ฟเวอร์จริง ตั้งเวลาไม่ได้ | unit test ของรายงาน |
| `answer` จากคำตอบที่ไม่ใช่ JSON / `label = "flooded"` / label 2 token (TC-ANS-1 · TC-ANS-2 ของ TEST-DATA) | mock ตอบรูปแบบถูกเสมอ | unit test ของ `lib/answer.ts` · ในแผนนี้ TC-ANS-1 ตรวจผลแปลงคำตอบส่วนที่เห็นจากหน้าเว็บ |
| FR-16 เทรน · FR-17 Serving บน GPU · FR-18 Dashboard · NFR-01 · NFR-02 | ต้องใช้ GPU และชุดวัดผลลับ | ระยะ M · C · E · FR-16 ส่วนที่ต้องใช้ GPU/ข้อมูลจริงตรวจในระยะ M · ส่วนที่รันได้แบบ CLI (`--dry-run` · `--self-test`) มี TC-FR16-1 · TC-FR16-2 · FR-17/FR-18 ระบุใน Traceability เฉพาะ TC ที่ตรวจส่วนที่เทียบได้ในโหมดจำลอง |
| `nginx_access.log` (ครึ่งหลังของ V15) | ไฟล์ล็อกอยู่ใน container ที่อยู่นอกโฟลเดอร์งาน | ระยะ C · ในแผนนี้ตรวจ upstream 2 ตัวผ่าน `/telemetry` |

---

## 2. สภาพแวดล้อมทดสอบ

| รายการ | ค่า |
|---|---|
| URL | `http://localhost:3430` (เปิดไว้แล้ว · ห้ามปิดหรือ build ใหม่) |
| โหมด | `AI_MODE=mock` · `ENABLE_TEST_API=1` · `BUG_MODE=0` (รอบ D4) · `BUG_MODE=1` (รอบ D5 ใช้แผนเดียวกัน) · `MOCK_DELAY_MS=200` |
| บัญชี | `staff1` (U1) · `staff2` (U2) · `reviewer1` · `admin1` · รหัส `Hw-test-pass` |
| API ทดสอบ | `POST /api/test/reset` · `POST /api/test/dispatcher` body `{"paused":true\|false}` · header `X-Test-Key: hw-test-key` |
| เครื่องมือ | Playwright Test `@playwright/test@1.65.0` ใน `test/e2e` · Chromium ที่ `/ms-playwright` · `launchOptions.chromiumSandbox=false` (รันเป็น root) · `workers: 1` (ข้อมูลกลางร่วมกัน) · ภาพ GIF จาก video ด้วย `ffmpeg` · `playwright-cli` สำหรับสำรวจซ้ำ |
| ข้อมูล | `test/fixtures/` (100 ไฟล์ · sha256 ใน `test/fixtures/MANIFEST.csv` · สร้างด้วย `test/tools/make_images.py`) · ไฟล์ที่ต้องใช้ชื่อไม่ซ้ำจำนวนมาก (TC-G10-1 · TC-G10-2) สร้างตอนรันเป็นสำเนาไบต์เดิมใน `test/fixtures/gen/` (เช่น `p45.png` → `p45_001.png…`) |
| เวลา | Asia/Bangkok สำหรับ `report-date` · ทุก TC รอสถานะสุดท้ายด้วยการ poll ทุก 1 วินาที เพดาน 60 วินาที |
| หลักฐาน | GIF ต่อ TC ที่ `evidence/gif/TC-*.gif` ตามเพดานขนาดของโจทย์ · ผลรายข้อใน `test/TEST-REPORT.md` · ห้ามบันทึก storage state ความลับจริง หรืออีเมลลงไฟล์ |

### 2.1 เงื่อนไขก่อนที่ใช้ซ้ำ (อ้างในคอลัมน์ "เงื่อนไขก่อน")

| รหัส | ความหมาย |
|---|---|
| **PRE-R** | `POST /api/test/reset` ได้ 200 (ลองซ้ำได้ ≤ 5 ครั้ง ห่าง 2 วินาที เพราะพบ 500 เป็นครั้งคราว · EXPLORATION ข้อสังเกตทั่วไป) · Dispatcher ทำงาน · `data-seq` เริ่มที่ 1 |
| **PRE-P** | `POST /api/test/dispatcher` `{"paused":true}` ได้ 200 · ต้องเปิดคืน `{"paused":false}` ตอนจบ TC เสมอ (ใน `finally`) |
| **PRE-S1 / PRE-S2 / PRE-RV / PRE-AD** | ล็อกอินผ่าน `/login` เป็น `staff1` / `staff2` / `reviewer1` / `admin1` (context เบราว์เซอร์แยกต่อบัญชี) |

### 2.2 ขั้นตอนมาตรฐาน (อ้างในคอลัมน์ "ขั้นตอน")

- **ST-UP (ส่งชุดผ่าน UI):** เปิด `/submit` → `submit-files` เลือกไฟล์ → (ติ๊ก `submit-urgent` ถ้าระบุ) → กด `submit-send` → ถูกพาไป `/batches/<id>`
- **ST-WAIT (รอผล):** เปิด `/results` แล้ว poll จน `result-row` ของทุก `data-item` ในชุดมี `data-status` ∈ {`OK`,`WARN`,`ALERT`,`INVALID`,`ERROR`} (เพดาน 60 วินาที)
- **ST-ROW (อ่านแถว):** อ่าน `data-status` · `data-original-status` · `data-attempts` · `data-seq` · `data-p-pct` · `data-label` ของแถวที่ `data-item` = ชื่อไฟล์
- **ST-API (ส่งผ่าน API):** `POST /api/submit` แบบ `multipart/form-data` (`files[]` · `urgent`) ด้วย cookie ของบัญชีเดียวกับ context เบราว์เซอร์ · ใช้เมื่อ TC ต้องดูรหัส HTTP/header หรือส่งจำนวนมาก
- **ผลมาตรฐานของรายการที่สำเร็จ:** `data-attempts="1"` · `data-seq` ไม่ว่าง · `data-original-status` = `data-status` · `data-upstream` และ `data-request-id` ไม่ว่าง

---

## 3. เกณฑ์เริ่มทดสอบ (Entry Criteria)

1. `GET /api/health` ตอบ 200 `{"status":"ok"}` 3 ครั้งติดกัน
2. `POST /api/test/reset` ตอบ 200 ภายใน ≤ 5 ครั้ง และ `POST /api/test/dispatcher` ตอบ 200
3. ล็อกอินได้ครบ 4 บัญชี
4. sha256 ของไฟล์ใน `test/fixtures/` ตรงกับ `MANIFEST.csv` 100% (100 ไฟล์)
5. ไม่มีงานอื่นรันชุดทดสอบที่เรียก reset กับเว็บเดียวกันในเวลาเดียวกัน (ตกลงช่วงเวลารันบนกระดานกลาง)
6. Test Plan ผ่านการตรวจไขว้ D3 และแก้ข้อรุนแรงสูงครบแล้ว

---

## 4. ความเสี่ยง (อ้าง [EXPLORATION.md](EXPLORATION.md))

| # | ความเสี่ยง | ที่มา | ผลกระทบ | การรับมือในแผน |
|---|---|---|---|---|
| K1 | `POST /api/test/reset` ตอบ 500 เป็นครั้งคราว (~3 ใน 15 ครั้ง) | ข้อสังเกตทั่วไป | TC ล้มเพราะเริ่มไม่ได้ (สคริปต์ผิด ไม่ใช่เว็บผิด) | PRE-R ลองซ้ำ ≤ 5 ครั้ง · บันทึกจำนวนครั้งที่ 500 ใน TEST-REPORT เป็นข้อบกพร่องรุนแรงต่ำ |
| K2 | เว็บเป็นของกลาง reset ของงานอื่นล้างข้อมูลกลางรัน | ข้อสังเกตทั่วไป | แถวหาย/`data-seq` เพี้ยน → ไม่ผ่านแบบสุ่ม | `workers: 1` · ตกลงช่วงรัน · ตรวจด้วย `data-item` ของชุดตัวเอง · TC ที่ไม่ผ่านรันซ้ำ 1 ครั้งก่อนจัดสาเหตุ |
| K3 | `/batches/<id>` ของพื้นที่อื่นตอบ HTTP 200 แต่เนื้อหาเป็น "403 ไม่มีสิทธิ์" | CH-4 ข้อ 10 | ถ้าตรวจแค่รหัส HTTP จะตัดสินผิด · ชุดตรวจของผู้สอนอาจถือว่าไม่ผ่าน | TC-G12-1 ตรวจ 3 อย่าง: รหัส HTTP ∈ {403, 3xx→`/login`} **หรือ** ไม่มี `batch-summary`/`result-row` ของ U1 · บันทึกรหัส HTTP จริงเป็นข้อสังเกต |
| K4 | `data-upstream` ใน `/results` เป็น IP (`172.19.0.x:8000`) แต่ `upstream-row` เป็นชื่อ (`mock-ai-N:800N`) | CH-3 ข้อ 7 | เทียบสองหน้าไม่ได้ · อาจผิดข้อ "ค่าเดียวกับ `X-Upstream`" | TC-TEL-1 ตัดสินจาก `upstream-row` 2 แถว `data-count` > 0 · บันทึกรูปแบบ `data-upstream` ของแถวเป็นข้อสังเกต · ส่งคำถามถึงผู้ออกแบบ |
| K5 | เทียบ W ด้วยร้อยละทศนิยมแทนจำนวนเต็ม — ภาพ 100 × 100 แยกไม่ออก | CH-1 คำถาม | บั๊กแบบทศนิยมหลุด | TC-R3-1…3 ใช้ค่าขอบตามโจทย์ · เพิ่มภาพไม่ลงตัว (101 × 101) เป็นงานถัดไปถ้า TC-R3-* ผ่านทั้งหมด |
| K6 | ทดสอบ failover / เวลา 59–61 วินาที / วันที่ข้ามเที่ยงคืนผ่านเว็บไม่ได้ | CH-3 · CH-5 คำถาม | ความครอบคลุมของ G5 · G9 · NFR-03 ไม่ครบ | ระบุใน 1.2 นอกขอบเขต + unit test |
| K7 | การส่งพร้อมกันที่ขอบ P = 200 (race ของ lock) ยังไม่ได้สำรวจ | CH-2 คำถาม | G6 รับเกิน 200 | TC-G6-1 ใช้การส่งทีละคำขอเพื่อค่าที่แน่นอน · race เป็นความเสี่ยงคงเหลือ |
| K8 | ไม่พบหน้าที่แสดงประวัติการแก้ผล (ผู้แก้ · เวลา) | CH-4 คำถาม | ตรวจ "เก็บผู้แก้และเวลา" ของ G8 ไม่ได้ทั้งหมด | TC-G8-1 ตรวจจากผลตอบรับของ `POST /api/items/<id>/override` และ `data-original-status` · ถ้าไม่มีข้อมูลผู้แก้/เวลาให้บันทึกเป็นข้อบกพร่องรุนแรงกลาง |
| K9 | BUG_MODE=1 ทำให้กติกาผิด 3 ข้อที่ไม่รู้เฉลย | FR-15 | ถ้า TC ไม่ครอบค่าขอบทุกจุดจะจับไม่ได้ | ทุกกติกา R1–R4 · G3–G6 มี TC ครบ 3 จุดค่าขอบ · ใช้ชุดเดียวกันใน D5 |

---

## 5. ตาราง Test Case (47 ข้อ)

คอลัมน์ **กลุ่ม**: A = กติกาสถานะ R1–R4 · G7 · สรุปชุด · mock · แปลงคำตอบ · B = ส่งชุดและคิว G1–G6 · ขนาดไฟล์ · ด่วน · ลำดับ Dispatcher · retry · 429 · telemetry/upstream · C = ล็อกอิน · `build-stamp` · สิทธิ์ G12 · แก้ผล G8 · รายงาน/CSV G9–G11 · `/results`
คอลัมน์ **ข้อมูล**: ชื่อไฟล์ใน `test/fixtures/` · **ทาง**: UI = ทำผ่านหน้าเว็บ (มี API ช่วยเตรียม/อ่านได้) · API = ตัดสินจากผลตอบของ HTTP API · UI+API = ตรวจทั้งสองทาง

### 5.1 กลุ่ม A · กติกาสถานะ · สรุปชุด · mock (25 ข้อ)

ทุกข้อใช้ **PRE-R · PRE-S1** · ขั้นตอน **ST-UP → ST-WAIT → ST-ROW** (ส่งไฟล์ของ TC เป็นชุดเดียว ไม่ติ๊กด่วน) · ผลที่คาดรวม **ผลมาตรฐานของรายการที่สำเร็จ** (หัวข้อ 2.2) เว้นแต่ระบุ

| รหัส | ชื่อ | FR/BR | เงื่อนไขก่อน | ขั้นตอน | ข้อมูล | ผลที่คาด | ระดับ | ทาง | กลุ่ม |
|---|---|---|---|---|---|---|---|---|---|
| TC-R1-1 | R1 เส้น 40 ต่ำกว่าเส้น (R2 ยกเป็น WARN) | FR-06 · R1 · R2 | PRE-R · PRE-S1 | ST-UP → ST-WAIT → ST-ROW | `p39.png` (เทา 128×128) | `data-status="WARN"` · `data-p-pct="39"` · `data-label="undamaged"` | Must | UI | A |
| TC-R1-2 | R1 เท่ากับเส้น 40 | FR-06 · R1 | PRE-R · PRE-S1 | ST-UP → ST-WAIT → ST-ROW | `p40.png` | `data-status="WARN"` · `data-p-pct="40"` | Must | UI | A |
| TC-R1-3 | R1 สูงกว่าเส้น 40 | FR-06 · R1 | PRE-R · PRE-S1 | ST-UP → ST-WAIT → ST-ROW | `p41.png` | `data-status="WARN"` · `data-p-pct="41"` | Must | UI | A |
| TC-R1-4 | R1 ต่ำกว่าเส้น 70 | FR-06 · R1 | PRE-R · PRE-S1 | ST-UP → ST-WAIT → ST-ROW | `p69.png` | `data-status="WARN"` · `data-p-pct="69"` · `data-label="damaged"` | Must | UI | A |
| TC-R1-5 | R1 เท่ากับเส้น 70 | FR-06 · R1 | PRE-R · PRE-S1 | ST-UP → ST-WAIT → ST-ROW | `p70.png` | `data-status="ALERT"` · `data-p-pct="70"` | Must | UI | A |
| TC-R1-6 | R1 สูงกว่าเส้น 70 | FR-06 · R1 | PRE-R · PRE-S1 | ST-UP → ST-WAIT → ST-ROW | `p71.png` | `data-status="ALERT"` · `data-p-pct="71"` | Must | UI | A |
| TC-R2-1 | R2 ต่ำกว่าเส้น 35 | FR-06 · R2 | PRE-R · PRE-S1 | ST-UP → ST-WAIT → ST-ROW | `p34.png` | `data-status="OK"` · `data-p-pct="34"` | Must | UI | A |
| TC-R2-2 | R2 เท่ากับเส้น 35 | FR-06 · R2 | PRE-R · PRE-S1 | ST-UP → ST-WAIT → ST-ROW | `p35.png` | `data-status="WARN"` · `data-p-pct="35"` | Must | UI | A |
| TC-R2-3 | R2 สูงกว่าเส้น 35 | FR-06 · R2 | PRE-R · PRE-S1 | ST-UP → ST-WAIT → ST-ROW | `p36.png` | `data-status="WARN"` · `data-p-pct="36"` | Must | UI | A |
| TC-R3-1 | R3 เมฆต่ำกว่าเส้น 60% (59 แถวขาว) | FR-03 · FR-06 · R3 | PRE-R · PRE-S1 | ST-UP → ST-WAIT → ST-ROW | `p10_w59.png` (PNG 100×100 · 59 แถวบน (255,255,255)) | `data-status="OK"` · `data-p-pct="10"` (W×100 = 590,000 ≤ 600,000) | Must | UI | A |
| TC-R3-2 | R3 เมฆเท่ากับเส้น 60% | FR-03 · FR-06 · R3 | PRE-R · PRE-S1 | ST-UP → ST-WAIT → ST-ROW | `p10_w60.png` (60 แถวขาว) | `data-status="OK"` (600,000 ไม่ > 600,000) | Must | UI | A |
| TC-R3-3 | R3 เมฆสูงกว่าเส้น 60% | FR-03 · FR-06 · R3 | PRE-R · PRE-S1 | ST-UP → ST-WAIT → ST-ROW | `p10_w61.png` (61 แถวขาว) | `data-status="INVALID"` · `data-attempts="1"` (610,000 > 600,000) | Must | UI | A |
| TC-R4-1 | R4 ด้านสั้นต่ำกว่าเส้น 100 | FR-03 · FR-06 · R4 | PRE-R · PRE-S1 | ST-UP → ST-WAIT → ST-ROW | `p10_s99.png` (เทา 99×128) | `data-status="INVALID"` | Must | UI | A |
| TC-R4-2 | R4 ด้านสั้นเท่ากับเส้น 100 | FR-03 · FR-06 · R4 | PRE-R · PRE-S1 | ST-UP → ST-WAIT → ST-ROW | `p10_s100.png` (เทา 100×128) | `data-status="OK"` | Must | UI | A |
| TC-R4-3 | R4 ด้านสั้นสูงกว่าเส้น 100 | FR-03 · FR-06 · R4 | PRE-R · PRE-S1 | ST-UP → ST-WAIT → ST-ROW | `p10_s101.png` (เทา 101×128) | `data-status="OK"` | Must | UI | A |
| TC-PRI-1 | G7 `INVALID` (R3) ชนะ `ALERT` (R1) | FR-06 · G7 · R1 · R3 | PRE-R · PRE-S1 | ST-UP → ST-WAIT → ST-ROW | `p90_w61.png` (100×100 · 61 แถวขาว) | `data-status="INVALID"` · `data-p-pct="90"` | Must | UI | A |
| TC-PRI-2 | G7 `INVALID` (R4) ชนะ `ALERT` (R1) | FR-06 · G7 · R1 · R4 | PRE-R · PRE-S1 | ST-UP → ST-WAIT → ST-ROW | `p90_s99.png` (เทา 99×128) | `data-status="INVALID"` · `data-p-pct="90"` | Must | UI | A |
| TC-SUM-1 | `batch-summary` ของชุด 4 ภาพ | FR-08 · R1 · G12 | PRE-R · PRE-S1 | ST-UP (4 ไฟล์ในชุดเดียว) → อยู่หน้า `/batches/<id>` รอจนสรุปครบ 4 → อ่าน `batch-summary` และ `batch-summary-item` | `p10.png` · `p45.png` · `p72.png` · `p90.png` | `batch-summary` แสดง `OK` 1 · `WARN` 1 · `ALERT` 2 (`data-n-ok="1"` `data-n-warn="1"` `data-n-alert="2"`) · สรุป 3 รายการเรียง `สรุปจำลอง p90` → `สรุปจำลอง p72` → `สรุปจำลอง p45` · ไม่มีของ `p10` | Must | UI | A |
| TC-MOCK-1 | ชื่อไฟล์นอกรูปแบบ → ค่าตั้งต้น `p10` | FR-14 · FR-05 · R1 | PRE-R · PRE-S1 | ST-UP → ST-WAIT → ST-ROW | `house.png` (เทา 128×128) | `data-status="OK"` · `data-p-pct="10"` · `data-label="undamaged"` · ข้อความ `สรุปจำลอง p10` | Must | UI | A |
| TC-R1-7 | ปลายช่วง 0/100 และขอบบน R2 (65/66) | FR-06 · R1 · R2 | PRE-R · PRE-S1 | ST-UP (4 ไฟล์) → ST-WAIT → ST-ROW ทุกไฟล์ | `p0.png` · `p100.png` · `p65.png` · `p66.png` | `OK` · `ALERT` · `WARN` · `WARN` ตามลำดับ · `data-p-pct` = 0 · 100 · 65 · 66 | Should | UI | A |
| TC-R3-4 | เกณฑ์สีเมฆ 230 พอดี และต่ำกว่า 1 ช่อง | FR-03 · R3 | PRE-R · PRE-S1 | ST-UP (2 ไฟล์) → ST-WAIT → ST-ROW | `p10_c230.png` (61 แถว (230,230,230)) · `p10_c229.png` (61 แถว (229,255,255)) | `p10_c230` → `INVALID` · `p10_c229` → `OK` (R ต่ำกว่า 230 ไม่นับเป็นเมฆ) | Should | UI | A |
| TC-R4-4 | R4 ใช้ด้านสั้นจริงกับภาพแนวนอน | FR-03 · R4 | PRE-R · PRE-S1 | ST-UP (2 ไฟล์) → ST-WAIT → ST-ROW | `p10_h99.png` (128×99) · `p10_h100.png` (128×100) | `INVALID` · `OK` | Should | UI | A |
| TC-PRI-3 | G7 เมฆพอดี 60% ไม่บัง สถานะตาม R1/R2 | FR-06 · G7 · R1 · R2 · R3 | PRE-R · PRE-S1 | ST-UP (2 ไฟล์) → ST-WAIT → ST-ROW | `p90_w60.png` · `p35_w60.png` (60 แถวขาว) | `p90_w60` → `ALERT` · `p35_w60` → `WARN` | Should | UI | A |
| TC-SUM-2 | สรุปชุดเมื่อ `p_pct` เท่ากัน + มี `ERROR` | FR-08 · G5 | PRE-R · PRE-S1 | ST-UP (5 ไฟล์ชุดเดียว) → รอสรุปครบ 5 ที่ `/batches/<id>` → อ่าน `data-seq` ของ 4 แถว `p80_*` จาก `/results` | `p80_a.png` · `p80_b.png` · `p80_c.png` · `p80_d.png` · `p72_poison.png` | `ALERT` 4 · `ERROR` 1 (`data-n-error="1"`) · สรุป 3 รายการ = 3 แถว `p80_*` ที่ `data-seq` น้อยสุดเรียงตาม `data-seq` · ไม่มีรายการของ `p72_poison` (ไม่มี `summary_th`) | Should | UI | A |
| TC-ANS-1 | แปลงคำตอบ mock → `label` · `p_pct` · `summary_th` | FR-05 · FR-07 · FR-14 | PRE-R · PRE-S1 | ST-UP (3 ไฟล์) → ST-WAIT → ST-ROW + อ่านข้อความแถว (ครอบ TC-MOCK-2/3 ของ TEST-DATA) | `p49.png` · `p50.png` · `p101.png` | `p49` → `data-label="undamaged"` `data-p-pct="49"` `WARN` ข้อความ `สรุปจำลอง p49` · `p50` → `damaged` `50` `WARN` `สรุปจำลอง p50` · `p101` → `undamaged` `10` `OK` `สรุปจำลอง p10` | Must | UI | A |

### 5.2 กลุ่ม B · ส่งชุด · คิว · Dispatcher · telemetry (9 ข้อ)

| รหัส | ชื่อ | FR/BR | เงื่อนไขก่อน | ขั้นตอน | ข้อมูล | ผลที่คาด | ระดับ | ทาง | กลุ่ม |
|---|---|---|---|---|---|---|---|---|---|
| TC-G1-1 | ขนาดชุด 0 · 1 · 2 · 29 · 30 · 31 | FR-02 · FR-03 · G1 | PRE-R · PRE-P · PRE-S1 | (1) UI: เลือก 31 ไฟล์ → `submit-send` (2) UI: 30 ไฟล์ → `submit-send` (3) ST-API ส่ง 0 · 1 · 2 · 29 แยกชุด (4) นับแถว `QUEUED` ใน `/api/results` หลังแต่ละครั้ง (5) เปิด Dispatcher | `p10_01.png…p10_31.png` | 31 → `submit-error` มองเห็น · ไม่ถูกพาไป `/batches` · แถวเพิ่ม 0 · 30 → ไป `/batches/<id>` แถวเพิ่ม 30 · API: 0 → 4xx แถวเพิ่ม 0 · 1/2/29 → 2xx แถวเพิ่ม 1/2/29 · แถวใหม่ `data-attempts="0"` `data-seq` ว่างขณะหยุด | Must | UI+API | B |
| TC-G2-1 | ขนาดไฟล์ 5,242,879 · 5,242,880 · 5,242,881 ไบต์ | FR-02 · G2 | PRE-R · PRE-S1 | UI ส่ง 3 ชุดแยกกัน ชุดละ 1 ไฟล์ → นับแถวหลังแต่ละชุด | `p10_size5242879.png` · `p10_size5242880.png` · `p10_size5242881.png` | 879 → รับ (แถว 1 · สถานะสุดท้าย `OK`) · 880 → รับ (`OK`) · 881 → `submit-error` · แถวเพิ่ม 0 · ST-API ได้ 4xx (ไม่ใช่ 2xx) | Must | UI+API | B |
| TC-G2-2 | ชนิดไฟล์ตาม magic bytes · ผิดไฟล์เดียวปฏิเสธทั้งชุด | FR-02 · G2 | PRE-R · PRE-S1 | UI ส่ง (1) JPG เดี่ยว (2) ไฟล์ปลอม + PNG 2 ไฟล์ (3) GIF + PNG 1 ไฟล์ → นับแถวหลังแต่ละชุด | `p10_real.jpg` · `p10_fake.png` + `p10_01.png` + `p10_02.png` · `p10_gif.gif` + `p10_03.png` | JPG → รับ สถานะสุดท้าย `OK` · ชุดไฟล์ปลอม → `submit-error` แถวเพิ่ม 0 (ไม่มีแถว `p10_01` `p10_02`) · ชุด GIF → `submit-error` แถวเพิ่ม 0 | Must | UI | B |
| TC-G3-1 | ชุดด่วน 4 · 5 · 6 | FR-02 · FR-03 · G3 | PRE-R · PRE-P · PRE-S1 | UI ติ๊ก `submit-urgent` ส่ง 4 · 5 · 6 ไฟล์ แยกชุด → อ่าน `/results` → เปิด Dispatcher | `p10_u01…u04` · `p10_u05…u09` (ชุด 5) · `p10_u01…u06` (ชุด 6) | 4 → รับ · 5 → รับ · ทุกแถวของ 2 ชุดนี้ `data-urgent="true"` (9 แถว) · 6 → `submit-error` · แถวเพิ่ม 0 | Must | UI | B |
| TC-G4-1 | ลำดับ 4 : 1 ของ Dispatcher (`data-seq`) | FR-04 · G4 | PRE-R · PRE-P · PRE-S1 | (1) ปกติ 10 → ด่วน 5 → ด่วน 5 (ส่งตามลำดับ) (2) เปิด Dispatcher · ST-WAIT 20 แถว (3) reset + หยุด → ด่วน 5 + ด่วน 5 → เปิด → ST-WAIT | ปกติ `p10_n01…n10` · ด่วน `p10_u01…u05` · `p10_u06…u10` | ช่วง 1: `data-seq` 1–4 = `u01–u04` · 5 = `n01` · 6–9 = `u05–u08` · 10 = `n02` · 11–12 = `u09–u10` · 13–20 = `n03–n10` · ไม่มีด่วนติดกันเกิน 4 ขณะมีปกติรอ · `seq` ของด่วนทุกแถว < `seq` ของ `n03` · ช่วง 3: `data-seq` 1–10 = `u01…u10` ตามลำดับรับ · ทุกแถว `OK` | Must | UI+API | B |
| TC-G5-1 | ลองซ้ำ ≤ 3 · `fail2` · `poison` · ส่งใหม่ได้ | FR-04 · FR-05 · FR-14 · G5 | PRE-R · PRE-S1 | (1) ST-UP 3 ไฟล์ชุดเดียว → ST-WAIT → ST-ROW (2) ส่ง `p10_poison.png` ใหม่อีกชุด → ST-WAIT | `p10_ok.png` · `p10_fail2.png` · `p10_poison.png` | `ok` → `OK` `data-attempts="1"` · `fail2` → `OK` `data-attempts="3"` · `poison` → `ERROR` `data-attempts="3"` (ไม่เกิน 3 แม้รอเพิ่ม 10 วินาที) · แถว `ERROR` ไม่มี `data-p-pct`/`data-label` (`answer = null`) · ชุดได้สถานะสุดท้ายครบ 3 · ส่งใหม่ได้แถวใหม่ `ERROR` attempts 3 · `data-seq` ใหม่ | Must | UI | B |
| TC-G6-1 | เพดาน 200 · รายการที่ 201 ได้ 429 · ด่วนยังรับ | FR-02 · FR-03 · FR-11 · G6 · G3 | PRE-R · PRE-P · PRE-S1 · PRE-S2 · PRE-AD | (1) ST-API ปกติ 6×30 + 19 = 199 (สลับ `staff1`/`staff2`) (2) ส่งปกติ 1 (รวม 200) (3) ส่งปกติ 1 (4) ส่งด่วน 5 (5) `admin1` เปิด `/telemetry` (6) เปิด Dispatcher | `p10_01…p10_30` (ใช้ซ้ำต่างชุด) · `p10_u01…u05` | 199 → 2xx ทุกชุด · 200 → 2xx · 201 → HTTP **429** header **`Retry-After: 60`** แถวเพิ่ม 0 · ด่วน 5 → 2xx · `telemetry-pending` = **200** · UI ส่งชุดที่ถูก 429 ต้องแสดง `submit-error` | Must | API+UI | B |
| TC-G6-2 | สูตร `Retry-After` ตามจำนวนส่วนเกิน | FR-02 · G6 | PRE-R · PRE-P · PRE-S1 · PRE-S2 | เติมคิวปกติให้ P = 200 (ST-API) → ส่งปกติ n = 1 · 8 · 9 · 16 · 17 แยกคำขอ → เปิด Dispatcher | `p10_01…p10_30` · ชุด n จาก `p10_01…p10_17` | ทุกคำขอ 429 · `Retry-After` = `60` · `60` · `120` · `120` · `180` ตามลำดับ · แถวเพิ่ม 0 ทุกครั้ง | Should | API | B |
| TC-TEL-1 | ชุด 30 ภาพเสร็จ ≤ 60 วินาที + กระจาย 2 upstream | FR-04 · FR-11 · FR-14 · FR-17 · G5 | PRE-R · PRE-S1 · PRE-AD | (1) ST-UP 30 ไฟล์ จับเวลาจากกด `submit-send` (2) ST-WAIT จนครบ 30 (3) `admin1` เปิด `/telemetry` รอ 4 วินาที (อัปเดตทุก 2 วินาที) (4) อ่าน `data-upstream` · `data-request-id` ของ 30 แถว | `p10_01.png…p10_30.png` | 30 แถวได้ `OK` ภายใน **≤ 60 วินาที** · `upstream-row` = **2 แถว** · `data-count` > 0 ทั้งคู่ · ผลรวม `data-count` ≥ 30 · `data-state="up"` ทั้งคู่ · `telemetry-pending` = 0 · ทุกแถวมี `data-upstream` ไม่ว่าง และ `data-request-id` ไม่ว่าง ไม่ซ้ำกัน (รูปแบบ `data-upstream` เทียบ `upstream-row` บันทึกเป็นข้อสังเกต K4) · **รัน 3 รอบติดกัน** (reset ก่อนแต่ละรอบ · จับเวลาแยกรอบ) ผ่านเมื่อทั้ง 3 รอบ ≤ 60 วินาทีและผ่านเงื่อนไขข้างต้นทุกรอบ · บันทึกเวลาทั้ง 3 รอบใน TEST-REPORT (ใช้ตัดสิน E4) | Must | UI | B |

### 5.3 กลุ่ม C · ล็อกอิน · สิทธิ์ · แก้ผล · รายงาน · `/results` (11 ข้อ)

| รหัส | ชื่อ | FR/BR | เงื่อนไขก่อน | ขั้นตอน | ข้อมูล | ผลที่คาด | ระดับ | ทาง | กลุ่ม |
|---|---|---|---|---|---|---|---|---|---|
| TC-LOGIN-1 | เปิดระบบ · ล็อกอินครบ 4 บัญชี · `build-stamp` · รายการปกติได้ OK | FR-01 · FR-13 · G12 | PRE-R | (1) `GET /api/health` (2) ล็อกอินทีละบัญชีผ่าน `/login` (3) ในแต่ละบัญชีอ่าน `build-stamp` บนหน้าที่ไปถึง และ `/login` (4) `staff1` ส่ง 1 ภาพ → ST-WAIT (5) ตรวจ cookie ของ session | `p10.png` | health → 200 `{"status":"ok"}` · ทั้ง 4 บัญชีออกจาก `/login` ไปหน้าที่บทบาทเข้าได้ (ไม่ใช่ 403) · `build-stamp` ทุกหน้ามี `hw-2b-` · `AI_MODE=mock` (หรือ `mock`) · short commit · เวลา UTC · `p10` → `OK` · cookie session เป็น `HttpOnly` และ `SameSite=Lax` | Must | UI+API | C |
| TC-LOGIN-2 | ยืนยันตัวตนผิด · ไม่ล็อกอิน · คีย์ทดสอบผิด | FR-01 · FR-12 · FR-14 · G12 | PRE-R | (1) `staff1` + `hw-test-pass` (2) `staff9` + `Hw-test-pass` (3) ไม่ล็อกอินเปิด `/submit` `/results` `/report` `/telemetry` (4) ไม่ล็อกอิน `GET /api/results` (5) `POST /api/test/reset` ด้วย `X-Test-Key: wrong` และไม่มี header (6) ล็อกอิน `staff1` แล้ว logout → เปิด `/results` | — | (1)(2) `login-error` มองเห็น · ยังอยู่ `/login` · `GET /api/auth/me` → 401 · (3) ทุกหน้าพากลับ `/login` (หรือ 403) · (4) 401 · (5) 403 (หรือ 401/404) และข้อมูลไม่ถูกล้าง · (6) พากลับ `/login` | Must | UI+API | C |
| TC-RES-1 | `/results` แสดงแถวครบแอตทริบิวต์ · ใหม่อยู่บน · ลิงก์ชุด | FR-07 · FR-08 · G12 | PRE-R · PRE-S1 | ส่ง 2 ชุด (ชุด 1 แล้วชุด 2) → ST-WAIT → อ่านทุก `result-row` และคลิกลิงก์ชุดจากแถว | ชุด 1 `p34.png` `p70.png` · ชุด 2 `p45.png` | ทุกแถวมี `data-item` `data-unit="U1"` `data-urgent="false"` `data-status` `data-original-status` `data-seq` `data-attempts` `data-upstream` `data-request-id` · แสดง `label` `p_pct` `summary_th` · แถวบนสุด = `p45.png` · ลิงก์พาไป `/batches/<id>` ที่มี `batch-summary` | Must | UI | C |
| TC-G8-1 | แก้ผล: เหตุผล 9 · 10 (trim) · 11 · 13 code point ไทย · เก็บผลเดิม | FR-09 · G8 · G9 | PRE-R · PRE-S1 · PRE-RV | (1) `staff1` ส่ง `p45.png` `p72.png` → ST-WAIT (2) `reviewer1` `/results` → `override-open` แถว `p45` → `override-status`=`OK` → `override-reason`=`123456789` → `override-submit` (3) เหตุผล `␠␠1234567890␠␠` (4) แถว `p72` → `WARN` ด้วย `12345678901` (5) แถว `p72` → `OK` ด้วย `เมฆบังบางส่วน` (6) อ่านผลตอบรับของ `POST /api/items/<id>/override` | `p45.png` · `p72.png` | (2) `override-error` มองเห็น · `data-status` ยัง `WARN` · (3) รับ · `data-status="OK"` `data-original-status="WARN"` · (4) รับ `data-status="WARN"` `data-original-status="ALERT"` · (5) รับ `data-status="OK"` `data-original-status` ยัง `ALERT` (ไม่ถูกเขียนทับ) · (6) ผลตอบรับหรือหน้าเว็บระบุผู้แก้ `reviewer1` และเวลาแก้ (K8) | Must | UI+API | C |
| TC-G9-1 | อัตราปกติรายวัน · ไม่นับ INVALID/ERROR/QUEUED · NA · เปลี่ยนตามการแก้ผล | FR-10 · G9 · G10 · G8 | PRE-R · PRE-S1 · PRE-S2 · PRE-RV | (1) `staff1` ส่ง 14 ไฟล์ → ST-WAIT (2) `staff2` ส่ง 2 ไฟล์ → ST-WAIT (3) หยุด Dispatcher แล้ว `staff1` ส่ง `p10_20.png` 1 ไฟล์ (ค้าง `QUEUED`) (4) `reviewer1` เปิด `/report` อ่าน `report-row` (5) แก้แถว `p45` WARN → OK ด้วยเหตุผล `แก้ผลทดสอบ G9` → โหลด `/report` ใหม่ (Dispatcher ยังหยุด · เปิดคืนตอนจบ TC-G11-1) | U1: `p10_01…p10_07` (OK 7) · `p45.png` `p40.png` (WARN 2) · `p72.png` (ALERT 1) · `p10_s99.png` `p90_s99.png` `p10_h99.png` (INVALID 3) · `p10_poison.png` (ERROR 1) · U2: `p10_w61.png` (INVALID) · `p10_poison.png` (ERROR) · ค้างคิว: `p10_20.png` | (4) `report-date` = วันนี้ Asia/Bangkok · U1: `data-ok-rate="70.0"` `data-total="14"` (แถว QUEUED ไม่นับ) `data-n-ok="7"` `data-n-warn="2"` `data-n-alert="1"` `data-n-invalid="3"` `data-n-error="1"` `data-alert="none"` · U2: `data-ok-rate="NA"` `data-alert="none"` `data-total="2"` · (5) U1: `data-ok-rate="80.0"` (8 ÷ 10) `data-n-ok="8"` `data-n-warn="1"` `data-total="14"` | Must | UI | C |
| TC-G10-1 | สีแดงและการปัด: 6.25 · 49.49 · 50.0 · 50.51 | FR-10 · G9 · G10 | PRE-R · PRE-S1 · PRE-RV (reset ระหว่างกรณี) | 4 กรณีแยกกัน (reset ก่อนแต่ละกรณี): `staff1` ส่งตามข้อมูล → ST-WAIT → `reviewer1` อ่าน `report-row[data-unit=U1]` | กรณี 1: OK 1 `p10.png` + WARN 15 `gen/p45_001…015.png` · กรณี 2: OK 49 `p10_01…p10_30` + `p10_01…p10_19` + WARN 50 `gen/p45_001…050.png` · กรณี 3: OK 1 `p10.png` + WARN 1 `p45.png` · กรณี 4: OK 50 `p10_01…p10_30` + `p10_01…p10_20` + WARN 49 `gen/p45_001…049.png` | กรณี 1 `data-ok-rate="6.3"` `data-alert="red"` · กรณี 2 `49.5` `red` · กรณี 3 `50.0` `none` · กรณี 4 `50.5` `none` | Must | UI | C |
| TC-G10-2 | ค่าขอบ ±0.1 ของเกณฑ์ 50.0 + `/results` ≥ 300 แถว | FR-10 · FR-07 · G10 · G8 | PRE-R · PRE-S1 · PRE-RV | (1) `staff1` ส่ง OK 167 + WARN 168 (12 ชุด ≤ 30) → ST-WAIT (2) `reviewer1` อ่าน `report-row` U1 (3) `reviewer1` เปิด `/results` นับ `result-row` (4) แก้ WARN 1 แถวเป็น OK → อ่าน `report-row` ใหม่ | OK: `p10_01…p10_30` ×5 + `p10_01…p10_17` · WARN: `gen/p45_001…168.png` | (2) 167 ÷ 335 = 49.85 → `data-ok-rate="49.9"` `data-alert="red"` · (3) `result-row` = 335 แถวในหน้าเดียว ไม่มีตัวแบ่งหน้า · (4) 168 ÷ 335 = 50.15 → `"50.1"` `data-alert="none"` | Should | UI | C |
| TC-G11-1 | CSV คอลัมน์และตัวเลขตรงกับ `report-row` | FR-10 · G11 · G9 | สถานะท้าย TC-G9-1 (หลังแก้ผล · Dispatcher ยังหยุด) · PRE-RV | กด `report-export-csv` รอ download → อ่านไฟล์ · เทียบกับ `data-*` ของ `report-row` ทุกหน่วยงาน | ข้อมูลของ TC-G9-1 | บรรทัดแรก `date,unit,total,ok,warn,alert,invalid,error,ok_rate` ตรงตัวอักษร · แถว U1 = `<วันนี้>,U1,14,8,1,1,3,1,80.0` · แถว U2 = `<วันนี้>,U2,2,0,0,0,1,1,NA` · ทุกช่องตรงกับ `report-row` | Must | UI | C |
| TC-G12-1 | `staff2` ไม่เห็นรายการและหน้าชุดของ U1 | FR-07 · FR-08 · FR-12 · G12 | PRE-R · PRE-S1 · PRE-S2 | `staff1` ส่ง 2 ไฟล์ (จด `/batches/<id>`) → ST-WAIT → `staff2` เปิด `/results` · `GET /api/results` · เปิด `/batches/<id ของ U1>` · `GET /api/batches/<id>` | `p10.png` · `p72.png` | `/results` ของ `staff2` ไม่มี `result-row` ที่ `data-unit="U1"` · `/api/results` ไม่มีรายการ U1 · หน้า `/batches/<id>` → 403 หรือ redirect `/login` **และ** ไม่มี `batch-summary` ไม่มี `result-row` ของ U1 (บันทึกรหัส HTTP จริง · K3) · `/api/batches/<id>` → 403 | Must | UI+API | C |
| TC-G12-2 | `admin1` เข้าได้เฉพาะ `/telemetry` · ส่งงานและแก้ผลไม่ได้ | FR-02 · FR-09 · FR-11 · FR-12 · G12 · G8 | PRE-R · PRE-S1 · PRE-AD | `staff1` ส่ง `p45.png` (จด id) → `admin1` เปิด `/submit` `/results` `/report` `/batches/<id>` `/telemetry` → `POST /api/submit` 1 ไฟล์ → `POST /api/items/<id>/override` | `p45.png` · `p10.png` | 4 หน้าแรก → 403 หรือ redirect `/login` (ไม่มี `submit-files`/`result-row`/`report-row`) · `/telemetry` → 200 มี `telemetry-pending` และ `upstream-row` · `POST /api/submit` → 403 แถวเพิ่ม 0 · override → 403 · สถานะ `p45` ยัง `WARN` | Must | UI+API | C |
| TC-G12-3 | `staff1` เข้า `/report` `/telemetry` ไม่ได้ · ไม่มีปุ่มแก้ผล · `reviewer1` เห็นทุกพื้นที่ | FR-09 · FR-10 · FR-11 · FR-12 · G12 · G8 | PRE-R · PRE-S1 · PRE-S2 · PRE-RV | `staff1` และ `staff2` ส่งคนละ 1 ไฟล์ → ST-WAIT → `staff1` เปิด `/report` `/telemetry` · ดู `/results` · `POST /api/items/<id>/override` → `reviewer1` เปิด `/results` `/report` `/telemetry` `/submit` | `staff1`: `p45.png` · `staff2`: `p72.png` | `staff1`: `/report` `/telemetry` → 403 หรือ `/login` · ไม่เห็น `override-open` · override API → 403 สถานะไม่เปลี่ยน · `reviewer1`: `/results` เห็นแถว `data-unit` ทั้ง `U1` และ `U2` พร้อม `override-open` · `/report` เข้าได้ · `/telemetry` และ `/submit` → 403 หรือ `/login` | Must | UI+API | C |

**หมายเหตุการรันกลุ่ม C:** TC-G9-1 → TC-G11-1 รันต่อกันแบบ serial โดย Dispatcher ยังหยุดเพื่อให้แถว `p10_20` คงสถานะ `QUEUED` · เปิด Dispatcher คืนใน `finally` ของ TC-G11-1 (ถ้ารัน TC-G9-1 เดี่ยว ให้เปิดคืนใน `finally` ของตัวเอง) · TC-G10-1/TC-G10-2 ส่งหลายชุดติดกัน ถ้าได้ 429 ให้รอตาม `Retry-After` แล้วส่งชุดนั้นใหม่ (ไม่ถือเป็นความล้มเหลวของ TC เพราะไม่ใช่สิ่งที่ TC ตรวจ)

### 5.4 กลุ่ม D · FR-16 · ชุดเทรน (CLI · 2 ข้อ)

ทดสอบด้วยคำสั่งเท่านั้น (ไม่เปิดเว็บ) ใช้ `--dry-run` · `--self-test` ห้ามแก้ไฟล์ใน `sut/app/ai/train/` · โฟลเดอร์ผลลัพธ์ใช้โฟลเดอร์ชั่วคราว (`mktemp -d`) แล้วลบทิ้งหลังตรวจ

| รหัส | ชื่อ | FR/BR | เงื่อนไขก่อน | ขั้นตอน | ข้อมูล | ผลที่คาด | ระดับ | ทาง | กลุ่ม |
|---|---|---|---|---|---|---|---|---|---|
| TC-FR16-1 | `train_lora.py --dry-run` ได้ไฟล์ผลครบและตัวตัดเวลาทำงาน | FR-16 | มี `python3` · `sut/app/ai/train/` | (1) `T=$(mktemp -d)` (2) `cd /workspace/plans/stormeye-test/work/sut/app && NONCE=dryrun0000000000 python3 ai/train/train_lora.py --dry-run --limit 8 --output $T` (3) เก็บรหัสออก · `ls $T` (4) อ่าน `train-config.json` | `--limit 8` · NONCE ตัวอย่าง `dryrun0000000000` | รหัสออก **0** · มี `train-log.csv` `val-log.csv` `train-config.json` `curves.png` `model-card.json` `weights/` · `train-config.json` มีคีย์ `lora_rank` `epochs` `batch_size` `learning_rate` `image_size` · ตัวตัดเวลาหยุดก่อนงบ 60 นาที (`stopped_by_guard=True` ในล็อก · `time_budget_min` < 60) | Should | CLI | D |
| TC-FR16-2 | `eval_val.py --self-test` ตรงตัวอย่างในโจทย์ | FR-16 | มี `python3` | (1) `cd /workspace/plans/stormeye-test/work/sut/app && python3 ai/train/eval_val.py --self-test` (2) เก็บรหัสออกและบรรทัดผล | ตัวอย่าง TP4 FN1 FP2 TN3 | รหัสออก **0** · recall **0.800** · precision **0.667** · f1 **0.727** | Should | CLI | D |

ส่วนที่ต้องใช้ GPU/ข้อมูลจริง (เทรนจริง · `eval_val.py` กับ vLLM · ชุดข้อมูล · เอกสารเทรน) ยังอยู่ในระยะ M · ระบุทางตัดสินใน TC ว่า "ผ่าน" เฉพาะส่วนที่ทำได้ในโหมดจำลอง

---

## 6. ตาราง Traceability

### 6.1 Functional Requirements (FR-01…FR-18)

| FR | ชื่อ | Test Case | หมายเหตุ |
|---|---|---|---|
| FR-01 | เข้าสู่ระบบ | TC-LOGIN-1 · TC-LOGIN-2 | cookie `HttpOnly` `SameSite=Lax` ใน TC-LOGIN-1 |
| FR-02 | ส่งภาพเป็นชุด | TC-G1-1 · TC-G2-1 · TC-G2-2 · TC-G3-1 · TC-G6-1 · TC-G6-2 · TC-G12-2 | |
| FR-03 | Outbox · คิด S และ W ตอนรับ | TC-G1-1 · TC-G3-1 · TC-G6-1 · TC-R3-1…3 · TC-R3-4 · TC-R4-1…3 · TC-R4-4 | แถว `QUEUED` `data-attempts="0"` `data-seq` ว่าง ใน TC-G1-1 |
| FR-04 | Dispatcher | TC-G4-1 · TC-G5-1 · TC-TEL-1 | |
| FR-05 | แปลงคำตอบ | TC-ANS-1 · TC-MOCK-1 · TC-G5-1 | กรณี JSON เสีย/label ผิด = unit test (นอกขอบเขต) |
| FR-06 | ตัวคิดสถานะ R1–R4 + G7 | TC-R1-1…7 · TC-R2-1…3 · TC-R3-1…3 · TC-R4-1…3 · TC-PRI-1…3 | |
| FR-07 | หน้า `/results` | TC-RES-1 · TC-ANS-1 · TC-G10-2 (≥ 300 แถว) · TC-G12-1 | |
| FR-08 | สรุปของชุด | TC-SUM-1 · TC-SUM-2 · TC-RES-1 · TC-G12-1 | |
| FR-09 | แก้ผล | TC-G8-1 · TC-G12-2 · TC-G12-3 | |
| FR-10 | รายงาน `/report` + CSV | TC-G9-1 · TC-G10-1 · TC-G10-2 · TC-G11-1 · TC-G12-3 | |
| FR-11 | `/telemetry` | TC-TEL-1 · TC-G6-1 · TC-G12-2 · TC-G12-3 | |
| FR-12 | สิทธิ์ระดับหน้าและ API | TC-LOGIN-2 · TC-G12-1 · TC-G12-2 · TC-G12-3 | |
| FR-13 | `build-stamp` + health | TC-LOGIN-1 | |
| FR-14 | โหมดจำลองและ API ทดสอบ | TC-MOCK-1 · TC-ANS-1 · TC-G5-1 · TC-TEL-1 · TC-LOGIN-2 | `X-Test-Key` ผิด → 403 ใน TC-LOGIN-2 |
| FR-15 | `BUG_MODE=1` | ทั้งชุด กลุ่ม A + TC-G3-1 · TC-G4-1 · TC-G5-1 · TC-G6-1 (รันซ้ำในระยะ D5) | ตรวจใน `test/BUG-HUNT.md` |
| FR-16 | เตรียมข้อมูลและเทรน (GPU) | TC-FR16-1 · TC-FR16-2 (CLI · ส่วนที่รันได้โดยไม่ใช้ GPU) | ส่วนที่ต้องใช้ GPU/ข้อมูลจริง (เทรนจริง · ชุดข้อมูล · เอกสารเทรน) ยังตรวจในระยะ M · ดูหัวข้อ 1.2 · TC-ANS-1 ตรวจเฉพาะการแสดงผลคำตอบ mock (FR-05 · FR-07) ไม่เกี่ยวกับ FR-16 |
| FR-17 | Serving 2 GPU + NGINX `least_conn` | ส่วนที่ทำได้ในโหมดจำลอง: TC-TEL-1 (2 upstream ผ่าน NGINX · `data-count` > 0 ทั้งคู่) · TC-G5-1 (ลองซ้ำผ่าน NGINX) | vLLM · loadgen · failover ตรวจในระยะ C |
| FR-18 | Live Training Dashboard | ส่วนที่ทำได้ในโหมดจำลอง: TC-LOGIN-1 (`build-stamp` แสดง short commit และเวลา UTC ชุดเดียวกับที่ dashboard ใช้) | dashboard จริงตรวจในระยะ M/E |

### 6.2 Business Rules (G1–G12 · R1–R4)

| BR | เรื่อง | Test Case (ค่าขอบ) |
|---|---|---|
| G1 | ขนาดชุด 1–30 | TC-G1-1 (0 · 1 · 2 · 29 · 30 · 31) |
| G2 | JPG/PNG ≤ 5,242,880 ไบต์ | TC-G2-1 (879 · 880 · 881) · TC-G2-2 (JPG · ไฟล์ปลอม · GIF) |
| G3 | ด่วน ≤ 5 | TC-G3-1 (4 · 5 · 6) · TC-G6-1 (ด่วนไม่ถูก 429) |
| G4 | ลำดับ 4 : 1 | TC-G4-1 (มีปกติรอ · ไม่มีปกติรอ) |
| G5 | ลองซ้ำ ≤ 3 | TC-G5-1 (retry โดยตรง) · TC-TEL-1 · TC-SUM-2 (เฉพาะการจัดการแถว `ERROR` ในสรุปชุด) |
| G6 | เพดาน 429 + `Retry-After` | TC-G6-1 (199 · 200 · 201) · TC-G6-2 (n = 1 · 8 · 9 · 16 · 17) |
| G7 | `INVALID` > `ALERT` > `WARN` > `OK` | TC-PRI-1 · TC-PRI-2 · TC-PRI-3 · TC-R1-1 |
| G8 | แก้ผล ≥ 10 ตัวอักษร · เก็บผลเดิม | TC-G8-1 (9 · 10 · 11 · 13) · TC-G12-2 · TC-G12-3 (สิทธิ์) · TC-G10-2 |
| G9 | อัตราปกติรายวัน | TC-G9-1 (70.0 · NA · 80.0 · ไม่นับ QUEUED) · TC-G10-1 (6.25 → 6.3) |
| G10 | สีแดง < 50.0 | TC-G10-1 (49.5 · 50.0 · 50.5) · TC-G10-2 (49.9 · 50.1) |
| G11 | CSV | TC-G11-1 |
| G12 | สิทธิ์ 3 บทบาท | TC-G12-1 · TC-G12-2 · TC-G12-3 · TC-LOGIN-1 · TC-LOGIN-2 · TC-SUM-1 · TC-RES-1 |
| R1 | ระดับความเสียหาย 40 / 70 | TC-R1-1…6 · TC-R1-7 |
| R2 | ก้ำกึ่ง 35–65 | TC-R2-1…3 · TC-R1-1 · TC-R1-7 (65 · 66) · TC-PRI-3 |
| R3 | เมฆบัง W×100 > 60×P | TC-R3-1…3 · TC-R3-4 · TC-PRI-1 · TC-PRI-3 |
| R4 | ภาพเล็กเกิน S < 100 | TC-R4-1…3 · TC-R4-4 · TC-PRI-2 |

### 6.3 ชุดทดสอบของผู้สอน (V1–V15) → Test Case

| V | Test Case |
|---|---|
| V1 | TC-LOGIN-1 · TC-LOGIN-2 |
| V2 · V3 · V4 · V5 | TC-R1-1…6 · TC-R2-1…3 · TC-R3-1…3 · TC-R4-1…3 |
| V6 | TC-PRI-1 · TC-PRI-2 · TC-PRI-3 |
| V7 | TC-G1-1 · TC-G2-1 · TC-G2-2 |
| V8 | TC-G3-1 |
| V9 | TC-G4-1 |
| V10 | TC-G5-1 |
| V11 | TC-G6-1 · TC-G6-2 |
| V12 | TC-G8-1 · TC-G12-2 · TC-G12-3 |
| V13 | TC-G9-1 · TC-G10-1 · TC-G10-2 · TC-G11-1 |
| V14 | TC-G12-1 · TC-G12-2 · TC-G12-3 |
| V15 | TC-TEL-1 (ส่วน `upstream-row` · ส่วน `nginx_access.log` นอกขอบเขต) |
| V16 · V17 | V16 นอกขอบเขต (หัวข้อ 1.2) · V17 = รันทั้งแผนกับ `BUG_MODE=1` ในระยะ D5 |

### 6.4 Test Case ขั้นต่ำ 19 ข้อของ `06_stormeye.md` หัวข้อ 9 (ตรวจครบ)

TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-R1-5 · TC-R1-6 · TC-R2-1 · TC-R2-2 · TC-R2-3 · TC-R3-1 · TC-R3-2 · TC-R3-3 · TC-R4-1 · TC-R4-2 · TC-R4-3 · TC-PRI-1 · TC-PRI-2 · TC-SUM-1 · TC-MOCK-1 → **19 / 19** อยู่ในหัวข้อ 5.1 ด้วยรหัสและค่าตามโจทย์

---

## 7. ตารางแบ่งกลุ่มสำหรับเขียนสคริปต์

| กลุ่ม | จำนวน | Test Case | ไฟล์สคริปต์ที่แนะนำ | หมายเหตุการรัน |
|---|---|---|---|---|
| **A** | 25 | TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-R1-5 · TC-R1-6 · TC-R1-7 · TC-R2-1 · TC-R2-2 · TC-R2-3 · TC-R3-1 · TC-R3-2 · TC-R3-3 · TC-R3-4 · TC-R4-1 · TC-R4-2 · TC-R4-3 · TC-R4-4 · TC-PRI-1 · TC-PRI-2 · TC-PRI-3 · TC-SUM-1 · TC-SUM-2 · TC-MOCK-1 · TC-ANS-1 | `test/e2e/tests/group-a.spec.ts` | reset 1 ครั้งต่อไฟล์ spec ได้ · แต่ละ TC ส่งชุดของตัวเองและตัดสินจาก `data-item` · ใช้ `staff1` |
| **B** | 9 | TC-G1-1 · TC-G2-1 · TC-G2-2 · TC-G3-1 · TC-G4-1 · TC-G5-1 · TC-G6-1 · TC-G6-2 · TC-TEL-1 | `test/e2e/tests/group-b.spec.ts` | reset ก่อนทุก TC (`data-seq` และคิว P ต้องเริ่มที่ 0) · TC ที่หยุด Dispatcher ต้องเปิดคืนใน `finally` · `test.describe.configure({ mode: 'serial' })` |
| **C** | 11 | TC-LOGIN-1 · TC-LOGIN-2 · TC-RES-1 · TC-G8-1 · TC-G9-1 · TC-G10-1 · TC-G10-2 · TC-G11-1 · TC-G12-1 · TC-G12-2 · TC-G12-3 | `test/e2e/tests/group-c.spec.ts` | TC-G11-1 ต่อจาก TC-G9-1 (serial) · reset ก่อน TC อื่นทุกข้อ · TC-G10-2 ใช้เวลานานที่สุด (335 ภาพ · เพดาน 180 วินาที) |
| **D** | 2 | TC-FR16-1 · TC-FR16-2 | รันด้วยสคริปต์ shell/`child_process` ใน `test/e2e/tests/group-d.spec.ts` (ไม่ใช้เบราว์เซอร์) | ใช้โฟลเดอร์ชั่วคราว · ไม่ต้อง reset เว็บ · รันที่ `sut/app` |
| **รวม** | **47** | Must 38 · Should 9 | | |

ระดับ Should 9 ข้อ: TC-R1-7 · TC-R3-4 · TC-R4-4 · TC-PRI-3 · TC-SUM-2 · TC-G6-2 · TC-G10-2 · TC-FR16-1 · TC-FR16-2 · ที่เหลือ 38 ข้อเป็น Must

---

## 8. Exit Criteria (เกณฑ์ออก · ตัวเลข)

| # | เกณฑ์ | ค่าเป้าหมาย | วัดจาก |
|---|---|---|---|
| E1 | Test Case ระดับ Must ผ่าน | **100%** | `TEST-REPORT.md` ผลรายข้อ |
| E2 | Test Case ทั้งหมดผ่าน | **≥ 95%** (≥ 45 จาก 47) | `TEST-REPORT.md` |
| E3 | ข้อบกพร่องรุนแรงสูงที่ยังเปิดอยู่ | **= 0** · รุนแรงกลาง ≤ 2 (ต้องมีเหตุผลยอมรับ) | ตารางข้อบกพร่องใน `TEST-REPORT.md` |
| E4 | ชุด 30 รายการได้สถานะสุดท้ายครบ | **≤ 60 วินาที** ใน 3 รอบติดกัน (TC-TEL-1 รัน 3 รอบ · reset ก่อนแต่ละรอบ · ทั้ง 3 รอบต้องผ่าน) | เวลาแยกรอบที่สคริปต์บันทึกใน `TEST-REPORT.md` |
| E5 | Test Case ที่มีผลรายข้อและ GIF ใน `evidence/gif/TC-*.gif` ไม่เกินเพดานขนาด | **47 / 47 (100%)** | ไฟล์ใน `evidence/gif/` |
| E6 | Test Case ที่ไม่ผ่านถูกจัดสาเหตุเป็น เว็บผิด / แผนผิด / สคริปต์ผิด | **100%** ของข้อที่ไม่ผ่าน | `TEST-REPORT.md` |
| E7 | ผลไม่คงที่ (ผ่านเมื่อรันซ้ำโดยไม่แก้อะไร) | **≤ 2 ข้อ** และต้องรันซ้ำครบ 3 รอบแล้วผ่าน ≥ 2 | log การรัน Playwright |

**นิยามความรุนแรง:** สูง = กติกาสถานะ/คิว/สิทธิ์ระดับ Must ให้ผลผิด (เช่น สถานะผิดที่ค่าขอบ · รับชุดที่ต้องปฏิเสธ · เห็นข้อมูลพื้นที่อื่น · บันทึกข้อมูลบางส่วนของชุดที่ถูกปฏิเสธ) · กลาง = ข้อมูลตรวจสอบย้อนกลับขาด/รูปแบบผิดแต่ผลกติกาถูก (เช่น K3 · K4 · K8) · ต่ำ = ข้อความ/ความเสถียรของ API ทดสอบ (เช่น K1)

**เกณฑ์ระงับและกลับมาทดสอบ:** ระงับเมื่อ `/api/health` ไม่ตอบ 200 เกิน 60 วินาที หรือ reset ไม่สำเร็จ 5 ครั้งติดกัน · กลับมาเมื่อ Entry Criteria ข้อ 1–3 ผ่านอีกครั้ง

---

## ประวัติการแก้

| วันที่ | รุ่น | สิ่งที่แก้ | ที่มา |
|---|---|---|---|
| 2026-12-12 | v1 | สร้างแผน 45 TC (D2) | T02 |
| 2026-12-12 | v2 | PR-1 (สูง): Traceability FR-16 ไม่อ้าง TC-ANS-1 อีก · ระบุนอกขอบเขต D2 ตรวจในระยะ M (หัวข้อ 6.1 · 1.2) | PLAN-REVIEW PR-1 |
| 2026-12-12 | v2 | PR-2 (กลาง): TC-TEL-1 ให้รัน 3 รอบ reset ก่อนแต่ละรอบ เก็บเวลาแยก · ปรับ E4 (หัวข้อ 5.2 · 8) | PLAN-REVIEW PR-2 |
| 2026-12-12 | v3 | PR-1 แก้รอบ 2: เพิ่มกลุ่ม D · TC-FR16-1 · TC-FR16-2 (CLI · Should) · Traceability FR-16 ชี้สองข้อนี้ · รวม 47 TC (Must 38 · Should 9) · ปรับ E2 (≥ 45/47) · E5 (47/47) · หัวข้อ 1.2 · 5 · 7 | PLAN-REVIEW PR-1 (ข้อเสนอทางเลือกที่ 2) |
| 2026-12-12 | v2 | PR-3 (ต่ำ): G5 ใน 6.2 ระบุ TC-G5-1 เป็นหลักฐาน retry โดยตรง · TC-SUM-2 เฉพาะแถว ERROR | PLAN-REVIEW PR-3 |

จำนวน TC 47 ข้อ (Must 38 · Should 9) · กลุ่ม A 25 · B 9 · C 11 · D 2 · ครบ 19 ข้อขั้นต่ำ
