# บันทึกผลกลุ่ม B

สคริปต์: `specs/group-b-queue.spec.ts` (9 test · 1 test ต่อ 1 TC · ทุก TC เริ่มด้วย reset) · รันครบ 2 รอบเต็ม (BUG_MODE=0) ผลตรงกันทั้ง 2 รอบ: ผ่าน 8 · ไม่ผ่าน 1

| TC | ผลที่คาด | ผลที่ได้ | วิเคราะห์สาเหตุ |
|---|---|---|---|
| TC-G5-1 | `ok` → `OK` attempts 1 · `fail2` → `OK` attempts 3 · `poison` → `ERROR` attempts 3 (ไม่เพิ่มหลังรอ 10 วินาที) · แถว `ERROR` **ไม่มี** `data-p-pct`/`data-label` · ส่ง `poison` ใหม่ได้แถวใหม่ `ERROR` attempts 3 และ `data-seq` ใหม่ | ทุกข้อตรงตามแผน ยกเว้นแถว `ERROR` มี `data-p-pct=""` และ `data-label=""` (มี attribute แต่ค่าว่าง) | **เว็บผิด** (รุนแรงต่ำถึงกลาง): แผนกำหนดว่าเมื่อ `answer = null` ต้องไม่มี attribute ทั้งสอง เว็บกลับใส่ attribute ค่าว่าง อาการเดียวกับ TC-SUM-2 ใน NOTES-A · ตรวจด้วย `expect.soft` จึงตรวจข้ออื่นของ TC ครบและข้ออื่นผ่านทั้งหมด |

## ข้อสังเกตที่ไม่ทำให้ไม่ผ่าน

- **reset (K1):** `POST /api/test/reset` ตอบ 500 (ใช้เวลา 1–2 วินาที) เป็นช่วง ๆ ที่วนซ้ำประมาณทุก 3 วินาที ถ้าลองซ้ำห่างคงที่ 2 วินาทีตาม `reset()` เดิม (+1 วินาทีของคำขอที่ล้ม) จะตกช่วงเดิมจนล้มครบ 5 ครั้ง (เกิดจริงในรอบแรกที่ TC-G2-2 · ทดลองด้วย curl ห่าง 2 วินาทีได้ 500 ติดกัน 11 ครั้ง) จึงเพิ่ม `resetJitter()` ใน `lib/api.ts` ที่เว้นช่วงสุ่ม 0.3–1.7 วินาที (ยังไม่เกิน 5 ครั้งตาม PRE-R) · หลังเปลี่ยนไม่พบ reset ล้มอีก
- **TC-TEL-1 (E4):** เวลาจากกด `submit-send` จนครบ 30 แถว รอบ 1/2/3 = 3.4 / 3.4 / 3.4 วินาที (ทั้ง 2 การรัน) · `upstream-row` 2 แถว (`mock-ai-0:8001` · `mock-ai-1:8002`) `data-state="up"` `data-count` > 0 ทั้งคู่ · `telemetry-pending` = 0 · เวลาแต่ละรอบเก็บใน annotation ของ test และไฟล์แนบ `tel-1-seconds.json`
- **K4:** `data-upstream` ของ `result-row` เป็น IP (`172.19.0.2:8000` · `172.19.0.3:8000`) ส่วน `upstream-row` เป็นชื่อ `mock-ai-N:800N` (บนกระดานกลางเขียนเป็น `mock-ai-N` ตรงกัน) จับคู่สองหน้าไม่ได้โดยตรง
- **TC-G6-1:** UI ส่งชุดปกติขณะ P = 200 ได้ `submit-error` และคำขอ `POST /api/submit` จากหน้าเว็บตอบ 429 + `Retry-After: 60` ตรงกับ ST-API · `/telemetry` แสดงปกติ 200 · ด่วนที่รอ 5
- **TC-G1-1:** ชุด 0 ไฟล์ผ่าน API ตอบ 400 พร้อมข้อความ "ต้องเลือกภาพอย่างน้อย 1 ไฟล์"
- ไม่ใช้ `test.describe.configure({ mode: 'serial' })` ตามที่ตาราง 7 ของแผนแนะนำ เพราะ serial ทำให้ข้อหลังจากข้อที่ล้มถูกข้าม · `workers: 1` ใน config ทำให้รันตามลำดับไฟล์อยู่แล้ว และทุก TC ที่หยุด Dispatcher เปิดคืนใน `finally`
- ไฟล์ JSON ผลของกลุ่มนี้: `results/group-b.json` (รันด้วย `RESULTS_JSON=results/group-b.json npx playwright test specs/group-b-queue.spec.ts`)
