# A4 · คำตอบของ AI · Test Data + Bug Mode

เวลา: 2026-12-11T05:23:17Z · ไฟล์ผล: [docs/TEST-DATA.md](../../docs/TEST-DATA.md) · [docs/BUGS-SECRET.md](../../docs/BUGS-SECRET.md)

- TEST-DATA: 19 TC ขั้นต่ำของโจทย์ (R1 6 · R2 3 · R3 3 · R4 3 · PRI 2 · SUM 1 · MOCK 1) + ข้อมูลเสริม 13 ข้อ + กติกากลาง G1–G12 + โหลด/failover/dataset
- BUGS-SECRET: **R2** (p35 → OK) · **R3** (เมฆ 60 แถวพอดี → INVALID) · **G4** (ด่วนติดกัน 5 แทน 4) → ชุดตรวจผู้สอนควรไม่ผ่าน V3 · V4 · V9 · ไม่ซ้ำข้อตัวอย่าง B (R1 · R4 · G3)
- ตรวจตัวเลข: [A4-verify.py](A4-verify.py) → [A4-verify.txt](A4-verify.txt) `TOTAL BAD (final) = 0` · รวมสร้าง PNG จริงด้วย Pillow แล้วนับ W (5,900 · 6,000 · 6,100 ÷ 10,000) · ไฟล์ PNG เติมไบต์ 5,242,879–5,242,881 ยัง decode ได้ · mock logprob แปลงกลับ p 0–100 ตรงทุกค่า
- G10 (เกณฑ์ 50.0): 49.9 = OK 167 ÷ 335 · 50.1 = OK 168 ÷ 335 (unit test) · ผ่านเว็บใช้ 49 + 50 → 49.5 แดง
