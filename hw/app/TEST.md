# B13 · รวมระบบและทดสอบโหมดจำลอง

วันที่ทดสอบ: 2026-12-12 · compose project `app` · `AI_MODE=mock`

## การแก้รวมระบบ

- `web/instrumentation.ts`: เริ่ม `startDispatcher()` เมื่อ Next.js รันใน Node runtime เพื่อให้ Outbox ถูกประมวลผลจริง
- `mock-ai/server.mjs`: ส่ง token logprobs ที่ประกอบเป็น JSON เต็ม โดย token ของค่า `label` ยังคงใช้ logprob จำลองเดิม เพื่อให้ `web/lib/answer.ts` หา span ของ label ได้
- สร้าง `.env` จาก `.env.example` ตามขั้นตอนเปิดระบบ

## คำสั่งและผลจริง

1. `cp .env.example .env && docker compose up -d --build` — exit 0; สร้างและเริ่ม `db`, `web`, `nginx`, `mock-ai-0`, `mock-ai-1` สำเร็จ (build Next.js ผ่าน)
2. `curl http://127.0.0.1:3430/api/health` — HTTP 200, body `{"status":"ok"}` ภายในช่วงตรวจ 600 วินาที (ตอบ 200 ในการตรวจครั้งแรกหลัง compose start)
3. เข้าระบบด้วย `staff1` / `Hw-test-pass`, ส่งชุด 30 ภาพ PNG เทา 128×128 (`p10.png` ถึง `p39.png`) ผ่าน `POST /api/submit` — HTTP 201, `count=30`; SQL ตรวจพบสถานะสุดท้ายครบ 30 รายการ: OK 25, WARN 5, ERROR 0, attempts สูงสุด 1; เวลา `max(finished_at)-min(created_at)` = 1.912 วินาที.
4. ตรวจ `upstream_stats` หลังชุด 30: `mock-ai-0:8001` response_count 16 และ `mock-ai-1:8002` response_count 14 (ทั้งคู่ > 0).
5. G5 ส่ง `p10-fail2.png` และ `p10-poison.png` — ผล SQL: `p10-fail2.png` → OK, attempts 3; `p10-poison.png` → ERROR, attempts 3; ไม่มี attempt ที่ 4.
6. TC-SUM-1 ส่ง `p10.png`, `p45.png`, `p72.png`, `p90.png` — `GET /api/batches/5513e929-78d5-4144-9b2d-6f822c84c380` ตอบ `done=true`, counts `OK=1, WARN=1, ALERT=2`; top summaries เรียง `สรุปจำลอง p90`, `สรุปจำลอง p72`, `สรุปจำลอง p45`.

## สรุปเกณฑ์

- compose build/up, `/api/health` 200, ชุด 30 ภาพใน 60 วินาที, TC-SUM-1, G5 fail2/poison และ upstream ทั้งสองมี `data-count`/response_count มากกว่า 0: **ผ่าน**.
- ทดสอบด้วยภาพสังเคราะห์ในโหมดจำลอง; ไม่ใช่การวัด load ของ GPU/vLLM.
