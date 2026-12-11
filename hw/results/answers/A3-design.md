# A3 · คำตอบของ AI · Design

เวลา: 2026-12-11T05:20:01Z · ไฟล์ผล: [docs/DESIGN.md](../../docs/DESIGN.md)

- Mermaid 4 ภาพ: Architecture · ER · Sequence · State
- ตรวจด้วย mermaid@11 ใน browser: ผ่านครบ 4 ภาพ (`d0..d3: OK`) · ภาพหลักฐาน [A3-mermaid/design-mermaid-render.png](A3-mermaid/design-mermaid-render.png)
- API contract: `POST /v1/chat/completions` · `logprobs: true` · `top_logprobs: 1` · `model` = `stormeye` (รุ่นที่ฝึก) หรือ `base` (Baseline) บน replica เดียวกัน
- แปลงคำตอบ: JSON → หา token ของค่า `label` → `conf_pct = floor(exp(Σ logprob) × 100)` → `p_pct` · mock ส่ง logprob = ln(min(conf+0.5,100)/100) ให้ได้ค่าเต็มพอดี
- G3 · G4 (4:1 ด้วย `dispatcher_state`) · G5 (≤ 3 ครั้ง รวม JSON ผิดรูป) · G6 (advisory lock + `Retry-After`) · `batch-summary` (นับต่อสถานะ + 3 อันดับ `p_pct` เท่ากันเรียงตาม `seq`)
- ข้อกำหนดของเว็บ 5 ส่วน + ตาราง V1–V17
