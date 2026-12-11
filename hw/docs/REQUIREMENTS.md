# Software Requirements Specification · StormEye (โจทย์ 6 · แทร็ก B)

**ระบบ:** StormEye — VLM ตัวเดียวประเมิน `damaged` / `undamaged` และเขียน `summary_th` ของภาพดาวเทียมอาคารหลังพายุ
**แทร็ก:** B · `Qwen/Qwen3-VL-2B-Instruct` + LoRA · vLLM 1 replica ต่อ GPU · NGINX `least_conn` + Failover
**เลขผู้สอบ:** 2 · **Nonce:** `<เติมวัน T0>` · **SEED:** `<คำนวณจาก nonce>` · **ป้ายเครื่อง (`tag`):** `hw-2b-<nonce6>`
**อ้างอิง:** [USER-STORIES.md](USER-STORIES.md) · [problems/06_stormeye.md](https://github.com/Tuchsanai/Teaching_CWN2026/blob/main/05_Final_Homework/problems/06_stormeye.md) · [README.md โจทย์กลาง](https://github.com/Tuchsanai/Teaching_CWN2026/blob/main/05_Final_Homework/README.md)

นิยามที่ใช้ทั้งเอกสาร

- `conf = exp(Σ logprob ของ token ที่ประกอบเป็นค่าของช่อง label)` · `conf_pct = ⌊conf × 100⌋` (0–100) · **ห้ามให้โมเดลพิมพ์ตัวเลขความมั่นใจเอง**
- `p_pct = conf_pct` เมื่อ `label = damaged` · `p_pct = 100 − conf_pct` เมื่อ `label = undamaged`
- `S` = ด้านสั้นของภาพจริง · `W` = จำนวนพิกเซลที่ R ≥ 230 และ G ≥ 230 และ B ≥ 230 · `P` = จำนวนพิกเซลทั้งภาพ · เทียบด้วยจำนวนเต็มเสมอ
- ความยาวข้อความนับเป็น Unicode code point หลัง `trim()`

---

## 1. Functional Requirements (FR)

| รหัส | ชื่อ | รายละเอียด |
|---|---|---|
| **FR-01** | เข้าสู่ระบบ | `/login` + `POST /api/auth/login` · `logout` · `me` · cookie `HttpOnly` `SameSite=Lax` · รหัสผิดแสดง `login-error` · พาไปหน้าหลักของบทบาท |
| **FR-02** | ส่งภาพเป็นชุด | `/submit` + `POST /api/submit` (`files[]`, `urgent`) · ตรวจ G1 · G2 · G3 · G6 ทั้งชุดก่อนบันทึก · ผิดปฏิเสธทั้งชุด แสดง `submit-error` · G6 → 429 + `Retry-After` · สำเร็จพาไปหน้าชุด `/batches/<id>` |
| **FR-03** | Outbox | 1 แถวต่อ 1 ภาพใน `items` สถานะ `QUEUED` · `attempts 0` · `seq NULL` · `unit` · `submit_date` (Asia/Bangkok) · ตอนรับคำนวณและเก็บ `S` และ `W × 100 > 60 × P` (`cloudy`) จากพิกเซลจริง |
| **FR-04** | Dispatcher | หยิบด้วย `FOR UPDATE SKIP LOCKED` ตาม G4 · `seq` ครั้งแรก · `POST /v1/chat/completions` (OpenAI-compatible) พร้อม `Authorization: Bearer <AI_API_KEY>` · `temperature 0` · `max_tokens 128` · `logprobs true` `top_logprobs 1` · prompt ชุดเดียวกับ `results/train/prompt.md` · เก็บ `X-Request-Id` `X-Upstream` · ลองซ้ำตาม G5 |
| **FR-05** | แปลงคำตอบ | แปลง `content` เป็น JSON `{"label","summary_th"}` · `label` ∉ {`damaged`,`undamaged`} หรือแปลงไม่ได้ → ไม่สำเร็จ (G5) · ดึง logprobs เฉพาะ token ของค่า `label` → `conf_pct` → `p_pct` · `summary_len` = code point ของ `summary_th` หลัง trim · `answer = {label, p_pct, summary_len}` |
| **FR-06** | ตัวคิดสถานะ | `web/lib/rules.ts` ไฟล์เดียว คิด R1–R4 + G7 จาก `p_pct` · `S` · `cloudy` · ใช้ชุดเดียวทั้งโหมดจำลองและ GPU |
| **FR-07** | หน้าผล `/results` | ทุกรายการที่มีสิทธิ์ ≥ 300 แถว ไม่แบ่งหน้า ใหม่อยู่บน · `result-row` มี `data-item` `data-unit` `data-urgent` `data-status` `data-original-status` `data-seq` `data-attempts` `data-upstream` `data-request-id` · แสดง `label` `p_pct` `summary_th` |
| **FR-08** | สรุปของชุด | `/batches/<id>` มี `data-testid="batch-summary"` แสดงจำนวนรายการต่อสถานะ และ `summary_th` ของ 3 รายการที่ `p_pct` สูงสุด (มาก→น้อย · เท่ากันเรียง `data-seq`) · ลิงก์จาก `/results` และหลังส่งชุด |
| **FR-09** | แก้ผล | เฉพาะ `reviewer1` · `override-open` `override-status` `override-reason` `override-submit` `override-error` · G8 · `overrides` เพิ่มอย่างเดียว · `original_status` ไม่ถูกเขียนทับ |
| **FR-10** | รายงาน `/report` | `report-date` (วันนี้ Asia/Bangkok) · `report-row` ต่อพื้นที่ พร้อม `data-*` ครบ · G9 · G10 · `report-export-csv` → CSV ตาม G11 |
| **FR-11** | `/telemetry` | เฉพาะ `admin1` · `telemetry-pending` · `upstream-row` (`data-upstream` `data-state` `data-count`) · อัปเดตทุก 2 วินาที |
| **FR-12** | สิทธิ์ (G12) | ตรวจทั้งระดับหน้า (redirect `/login` หรือ 403) และ API (401/403) |
| **FR-13** | `build-stamp` + health | ทุกหน้ามี `build-stamp` (`STUDENT_TAG` · `AI_MODE` · short commit · เวลา UTC · โหมด GPU มี `VAST_INSTANCE_ID`) · `GET /api/health` → 200 `{"status":"ok"}` |
| **FR-14** | โหมดจำลองและ API ทดสอบ | `nginx` `mock-ai-0` `mock-ai-1` · mock อ่านชื่อไฟล์ `p<p_pct>` (ต่อท้ายได้ · แบบอื่น = `p10`) · `label = damaged` เมื่อ `p_pct ≥ 50` · `summary_th = "สรุปจำลอง p<p_pct>"` · ตอบรูปแบบเดียวกับ vLLM พร้อม logprobs ที่ทำให้ได้ `p_pct` ตรงชื่อไฟล์ · `poison` / `fail2` · `MOCK_DELAY_MS` · `POST /api/test/reset` และ `/api/test/dispatcher` |
| **FR-15** | `BUG_MODE=1` | ทำให้กติกาผิดที่ค่าขอบ 3 ข้อตาม `BUGS-SECRET.md` |
| **FR-16** | เตรียมข้อมูลและเทรน (`hw/app/ai/train/`) | ดาวน์โหลด `jonathan-roberts1/Satellite-Images-of-Hurricane-Damage` · ลำดับภาพแยกตาม `label` ตามลำดับในไฟล์ · train = ลำดับ 401–2,400 ของแต่ละ label (4,000) · val = 2,401–2,650 (500) · **ห้ามใช้ 1–400 และ ≥ 2,651** · สร้าง `summary_th` เป้าหมายจากแม่แบบ 3–5 แบบต่อ label · LoRA บน `Qwen3-VL-2B-Instruct` ≤ 60 นาที · เขียน `train-log.csv` ทุก step · `val-log.csv` ทุก epoch · `prompt.md` · `split.json` · `DATA-CARD.md` |
| **FR-17** | Serving และการวัด (`hw/app/ai/serve/` `eval/` `loadgen/`) | vLLM replica พอร์ต `8001` (GPU 0) และ `8002` (GPU 1) เปิดรุ่นตั้งต้นพร้อม adapter (`--enable-lora --lora-modules`) เลือกด้วยช่อง `model` · NGINX `:8080` `least_conn` `proxy_buffering off` · วัด Baseline และรุ่นที่ฝึกบนชุดวัดผลลับ · `loadgen` `c1` `c2` `c3` แบบสตรีม · Failover · `summary.json` |
| **FR-18** | Live Training Dashboard (`hw/app/dashboard/`) | 1280 × 720 · 4 ช่อง + นาฬิกา UTC · nonce · short sha · `phase` · จับภาพทุก 20 วินาที เบลอข้อมูลส่วนตัว ส่งขึ้นเครื่องที่เช่า |

---

## 2. Business Rules (BR) — G1–G12 และ R1–R4 (ครบ 16 ข้อ)

### 2.1 กติกากลาง

| รหัส | เรื่อง | กติกา | ค่าขอบ 3 จุด (ต่ำกว่าเส้น · เท่ากับเส้น · สูงกว่าเส้น) |
|---|---|---|---|
| **G1** | ขนาดชุด | 1–30 ภาพ | 29 → รับ · 30 → รับ · 31 → ปฏิเสธ · (0 → ปฏิเสธ · 1 → รับ · 2 → รับ) |
| **G2** | ขนาดรายการ | JPG/PNG (magic bytes) ≤ 5,242,880 ไบต์ · ผิดไฟล์เดียวปฏิเสธทั้งชุด | 5,242,879 → รับ · 5,242,880 → รับ · 5,242,881 → ปฏิเสธ |
| **G3** | งานด่วน | ชุดด่วน ≤ 5 | 4 → รับ · 5 → รับ · 6 → ปฏิเสธ |
| **G4** | ลำดับ 4 : 1 | ด่วนก่อน · มีปกติรอ ด่วนติดกัน ≤ 4 · ในกลุ่มเรียงตามเวลารับ | ด่วนติดกัน 3 → ถัดไปด่วนได้ · 4 → ถัดไปต้องปกติ · ไม่มีปกติรอ → ไม่จำกัด |
| **G5** | ลองซ้ำ | ไม่สำเร็จ = HTTP ≠ 200 · เกิน 60 วินาที · คำตอบแปลงไม่ได้ · ส่งรวม ≤ 3 → `ERROR` | ล้มเหลว 2 แล้วสำเร็จ → ผลปกติ attempts 3 · ล้มเหลว 3 → `ERROR` attempts 3 · ไม่มีครั้งที่ 4 · เวลา 59 / 60 / 61 วินาที → สำเร็จ / สำเร็จ / ไม่สำเร็จ |
| **G6** | เพดาน 429 | P (ปกติ `QUEUED`+`PROCESSING`) + n ≤ 200 รับ · เกิน → 429 `Retry-After = max(60, ⌈(P+n−200)/8⌉×60)` · ด่วนไม่นับไม่ถูกปฏิเสธ | 199 → รับ · 200 → รับ · 201 → 429 `Retry-After: 60` · (เกิน 8 → 60 · 9 → 120 · 17 → 180) |
| **G7** | ลำดับสถานะ | `INVALID` > `ALERT` > `WARN` > `OK` | `p90` + เมฆ 61 แถว → `INVALID` · `p90` 99 × 128 → `INVALID` · `p70` + ไม่มีเมฆ → `ALERT` |
| **G8** | แก้ผล | เฉพาะผู้ตรวจทาน · เหตุผล ≥ 10 ตัวอักษรหลัง trim · เก็บผลเดิม ผู้แก้ เวลา | 9 → ปฏิเสธ · 10 → รับ · 11 → รับ |
| **G9** | อัตราปกติรายวัน | `OK ÷ (OK+WARN+ALERT) × 100` ปัดครึ่งขึ้น 1 ตำแหน่ง · หลังแก้ผล · ไม่นับ `INVALID` `ERROR` · ตัวหาร 0 → `NA` · วันตามวันที่ส่ง Asia/Bangkok | ตัวหาร 0 → `NA` · 1/16 = 6.25 → `6.3` · ส่ง 23:59:59 → วันนั้น · 00:00:00 → วันถัดไป |
| **G10** | สีแดง | อัตราหลังปัด **ต่ำกว่า 50.0** → แดง (`rate10 < 500`) | 49.9 → `red` · 50.0 → `none` · 50.1 → `none` |
| **G11** | CSV | `date,unit,total,ok,warn,alert,invalid,error,ok_rate` | ลำดับคอลัมน์ตรง · `total` = 5 สถานะสุดท้าย · ตรงกับ `report-row` |
| **G12** | สิทธิ์ | ผู้ส่งงาน: ส่ง + ดูพื้นที่ตัวเอง · ผู้ตรวจทาน: ทุกพื้นที่ แก้ผล รายงาน · ผู้ดูแลระบบ: `/telemetry` อย่างเดียว | `staff2` ไม่เห็น `U1` · `admin1` ส่ง/แก้ไม่ได้ · `staff1` เข้า `/telemetry` ไม่ได้ |

### 2.2 กติกาเฉพาะ StormEye

| รหัส | เรื่อง | เงื่อนไข → สถานะ | ค่าขอบ 3 จุด |
|---|---|---|---|
| **R1** | ระดับความเสียหาย | `p_pct < 40` → `OK` · `40 ≤ p_pct ≤ 69` → `WARN` · `p_pct ≥ 70` → `ALERT` | เส้น 40: `p39` → `WARN` (จาก R2) · `p40` → `WARN` · `p41` → `WARN`<br>เส้น 70: `p69` → `WARN` · `p70` → `ALERT` · `p71` → `ALERT` |
| **R2** | ผลก้ำกึ่ง | `35 ≤ p_pct ≤ 65` → อย่างน้อย `WARN` (มีผลจริงช่วง 35–39) | `p34` → `OK` · `p35` → `WARN` · `p36` → `WARN` |
| **R3** | เมฆบัง | `W × 100 > 60 × P` → `INVALID` | PNG 100 × 100 แถวบนขาว 59 แถว (`p10`) → `OK` · 60 แถว → `OK` · 61 แถว → `INVALID` |
| **R4** | ภาพเล็กเกิน | `S < 100` → `INVALID` | สีเทา 99 × 128 → `INVALID` · 100 × 128 → `OK` · 101 × 128 → `OK` |

**เกณฑ์สีแดงของรายงาน (G10):** อัตราปกติ < 50.0

---

## 3. Non-Functional Requirements (NFR · 8 ข้อ)

| รหัส | หมวด | ข้อกำหนดและเกณฑ์ตัวเลข |
|---|---|---|
| **NFR-01** | Serving SLO | ทุกขั้นของการวัด (closed-loop · think time 0 · `stream: true` · `temperature 0` · `max_tokens 128` · warm-up 10 วินาที + วัด 60 วินาที ผ่าน `http://127.0.0.1:8080`) ผ่านเมื่อ **p95 ของ `ttft_ms` ≤ 2,000 ms และ p5 ของ `speed_tps` ≥ 15.0 token/วินาที และ error rate < 1%** |
| **NFR-02** | คุณภาพโมเดล | บนชุดวัดผลลับ 200 ภาพ: **`f1_damaged` ของรุ่นที่ฝึก ≥ 0.820** และ **มากกว่า Baseline (รุ่นตั้งต้นไม่ใส่ adapter) ≥ 0.050** · prompt · ขนาดภาพ · `temperature 0` · `max_tokens 128` ชุดเดียวกัน · 1 ภาพเรียก 1 ครั้ง |
| **NFR-03** | Availability / Failover | แบบที่ 3 หยุด replica ของ GPU 1 (พอร์ต 8002) ที่วินาทีที่ 30 ของการทดสอบ 90 วินาที → **error ในช่วง [40, 90) = 0** · โหมดจำลอง stop `mock-ai-1` + 10 วินาที แล้ว 20 ภาพไม่มี `ERROR` |
| **NFR-04** | เปิดระบบและความเร็วโหมดจำลอง | 3 คำสั่ง → `/api/health` 200 ภายใน **≤ 600 วินาที** · ชุด 30 ภาพได้สถานะสุดท้ายครบ **≤ 60 วินาที** |
| **NFR-05** | ความปลอดภัย | Bearer key ทุกคำขอ (ผิด → 401) · ไม่ commit `.env` key token storage state · เบลออีเมล ยอดเงิน API key ในภาพ/วิดีโอ · **ภาพชุดวัดผลลับไม่ออกนอกเครื่องที่เช่า** |
| **NFR-06** | ถูกต้องและตรวจย้อนได้ | transaction + `FOR UPDATE SKIP LOCKED` + advisory lock (G4/G6) · `overrides` เพิ่มอย่างเดียว · `X-Request-Id`/`X-Upstream` ตามที่ NGINX ส่ง · ล็อก `log_format hw` ไฟล์เดียวไม่หมุน · `conf`/`logprobs` ไม่เป็นค่าคงที่ |
| **NFR-07** | ทำซ้ำได้และไม่รั่ว | `SEED` จาก nonce ใช้กับทุกไลบรารี · ช่วง `train` **≤ 60 นาที** · ไม่ใช้ลำดับ 1–400 / ≥ 2,651 หรือชุดวัดผลลับ ในการเทรน เลือก checkpoint หรือปรับ prompt |
| **NFR-08** | ทดสอบได้ | `data-testid` และ `data-*` ครบ · กติกาอยู่ไฟล์เดียวมี unit test ครบค่าขอบ · ไฟล์หลักฐานไม่เกินเพดาน |

---

## 4. ตาราง User Story → Requirement

| User Story | ระดับ | FR | BR | NFR |
|---|---|---|---|---|
| US-01 เข้าสู่ระบบ | Must | FR-01, FR-12 | G12 | NFR-05 |
| US-02 ส่งชุด 1–30 | Must | FR-02, FR-03 | G1 | NFR-04 |
| US-03 ชนิด/ขนาดไฟล์ | Must | FR-02 | G2 | NFR-05 |
| US-04 ด่วน ≤ 5 | Must | FR-02, FR-03 | G3 | NFR-06 |
| US-05 ด่วนก่อน 4 : 1 | Must | FR-03, FR-04 | G4 | NFR-06 |
| US-06 คิวเต็ม 429 | Must | FR-02, FR-03 | G6 | NFR-06 |
| US-07 label + summary_th | Must | FR-04, FR-05, FR-07, FR-16 | G5 | NFR-02 |
| US-08 p_pct → ระดับ | Must | FR-05, FR-06 | R1, G7 | NFR-02 |
| US-09 ก้ำกึ่ง 35–65 | Must | FR-06 | R2 | NFR-08 |
| US-10 เมฆบัง | Must | FR-03, FR-06 | R3, G7 | NFR-08 |
| US-11 ภาพเล็กเกิน | Must | FR-03, FR-06 | R4, G7 | NFR-08 |
| US-12 สรุปของชุด | Must | FR-08 | G12 | NFR-08 |
| US-13 ดูผลตามสิทธิ์ | Must | FR-07, FR-12 | G12 | NFR-05 |
| US-14 แก้ผล | Must | FR-09, FR-12 | G8, G12 | NFR-06 |
| US-15 รายงานรายวัน | Must | FR-10 | G9, G12 | NFR-06 |
| US-16 สีแดง + CSV | Must | FR-10 | G10, G11 | NFR-08 |
| US-17 `/telemetry` | Must | FR-11, FR-12 | G12 | NFR-03 |
| US-18 2 GPU + ลองซ้ำ + key | Must | FR-04, FR-14, FR-17 | G5 | NFR-03, NFR-05 |
| US-19 สตรีมเร็ว | Should | FR-17 | — | NFR-01 |
| US-20 ความแม่น | Must | FR-16, FR-17, FR-18 | R1, R2 | NFR-02, NFR-07 |
