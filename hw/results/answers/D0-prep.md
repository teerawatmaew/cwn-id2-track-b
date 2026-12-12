# D0 · คำตอบของ AI · เตรียมระยะ D

เวลา: 2026-12-12T02:26:06Z · ไฟล์: [D-run/](D-run/) (make_graph.py · graph.json · blocks-d.json · env-check.txt · run_id.txt)

- เครื่องมือใน container: ffmpeg 6.1.1 · Playwright 1.65.0 (chromium-1254) · Google Chrome 159 · playwright-cli 0.1.23 (ตั้ง chromiumSandbox=false เพราะรันเป็น root)
- พื้นที่ทำงานแยกสำหรับทีมทดสอบ: `/workspace/plans/stormeye-test/work` มีเฉพาะ docs/ (USER-STORIES · REQUIREMENTS · DESIGN · TEST-DATA) และ spec/ · ไม่มีซอร์สโค้ดเว็บ · ไม่มี BUGS-SECRET (ค้นแล้ว 0 ไฟล์ใน plans ของข้อ 6)
- กติกาในพรอมต์ทุกบล็อก: ทดสอบแบบกล่องดำ ห้ามอ่านซอร์สโค้ดหรือไฟล์นอกพื้นที่ทำงาน ห้ามค้น/เปิด BUGS-SECRET
- แผน 10 บล็อก (ต่อกันเป็นสาย เพราะทุก TC ล้างข้อมูลเว็บตัวเดียวกัน):

| บล็อก | งาน | บัญชี |
|---|---|---|
| T01 | Charter ≥ 4 ใบ + สำรวจด้วย playwright-cli (D1) | yolo1 · Claude |
| T02 | Test Plan ≥ 30 TC + Traceability + Exit Criteria (D2) | yolo1 · Claude |
| T03 | ตรวจไขว้ Test Plan (D3) | cyolo2 · Codex (ต่างค่าย) |
| T04 | แก้ข้อรุนแรงสูง + เติมผลการแก้ (D3) | yolo1 · Claude |
| T05 | โครง Playwright + เครื่องมือ GIF | cyolo2 · Codex |
| T06 | สคริปต์กลุ่ม A (R1–R4 · G7 · SUM · MOCK) | cyolo2 · Codex |
| T07 | สคริปต์กลุ่ม B (G1–G6 · telemetry) | yolo1 · Claude |
| T08 | สคริปต์กลุ่ม C (login · สิทธิ์ · แก้ผล · รายงาน) | cyolo2 · Codex |
| T09 | รันทุก TC + GIF + TEST-REPORT (D4) | cyolo2 · Codex |
| T10 | ล่าบั๊ก BUG_MODE=1 แบบไม่ดูเฉลย (D5) | yolo1 · Claude |

- run: `stormeye-test-20261212-022517` · โควตาก่อนรัน: Codex เดือน 28% · Claude 5 ชม. 15% สัปดาห์ 38%
