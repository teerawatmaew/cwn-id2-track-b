# รับ nonce และใส่ป้ายเครื่องจริง · คำตอบของ AI

เวลา: 2026-12-15 · ที่มา: ผู้สอนแจกในตารางลงทะเบียน (คอลัมน์ nonce ของเลขผู้สอบ 2)

| เรื่อง | ค่า |
|---|---|
| nonce | `hnatbhhwby9n` · ตรวจแล้ว 12 ตัวอักษร `a–z` `0–9` |
| ป้ายเครื่อง | `hw-2b-hnatbh` |
| SEED | `1780708236` (sha256 ของ nonce · 8 ตัวแรก ฐาน 16) |
| ไฟล์ที่แก้ | `hw/app/.env.example` (`STUDENT_TAG` · `NONCE`) · `submission.json` (`tag`) · `hw/docs/DESIGN.md` · `hw/DELIVERY.md` |
| branch `evidence-live` | สร้างแบบไม่มีประวัติร่วมกับ `main` · มีไฟล์เดียว `evidence/live/TAG` = `hw-2b-hnatbh` · push 1 ครั้งตามขั้นที่ 1 ของระบบหลักฐาน |
| ยังรอ | ชุดวัดผลลับ (`hidden_eval/` + `manifest.csv`) · `recorder.py` + sha256 · `hw_checker` |
