# WORKLOG · บันทึกการทำงานพร้อมหลักฐาน (StormEye · แทร็ก B)

ทุกขั้นบันทึก: เวลา UTC · ทำอะไร · หลักฐานที่เก็บ · commit ที่เกี่ยว

| # | เวลา (UTC) | ขั้น | ทำอะไร | หลักฐาน |
|---|---|---|---|---|
| 1 | 2026-12-11T04:28:21Z | A0 | AI สร้างโครง repo · README · submission.json · .gitignore | [answers/A0-setup.md](results/answers/A0-setup.md) · commit A0 |
| 2 | 2026-12-11T04:31:45Z | — | `.gitattributes` ให้ไฟล์ข้อความเป็น LF · ผู้ commit เป็น GitHub noreply ของ `teerawatmaew` | commit "Keep LF line endings…" |
| 3 | 2026-12-11T05:15:07Z | A1 | AI เขียน USER-STORIES.md (20 เรื่อง) | [answers/A1-user-stories.md](results/answers/A1-user-stories.md) · commit A1 |
| 4 | 2026-12-11T05:16:25Z | A2 | AI เขียน REQUIREMENTS.md (FR 18 · BR 16 · NFR 8) | [answers/A2-requirements.md](results/answers/A2-requirements.md) · commit A2 |
| 5 | 2026-12-11T05:20:01Z | A3 | AI เขียน DESIGN.md (Mermaid 4 ภาพ · API contract · G3–G6 · เว็บ 5 ส่วน) | [answers/A3-design.md](results/answers/A3-design.md) · commit A3 |
| 6 | 2026-12-11T05:20:01Z | A3 | ตรวจ Mermaid ด้วย mermaid@11 ผ่าน 4/4 | [A3-mermaid/design-mermaid-render.png](results/answers/A3-mermaid/design-mermaid-render.png) |
| 7 | 2026-12-11T05:23:17Z | A4 | AI เขียน TEST-DATA.md + BUGS-SECRET.md (บั๊ก R2 · R3 · G4) | [answers/A4-test-data-bugs.md](results/answers/A4-test-data-bugs.md) · commit A4 |
| 8 | 2026-12-11T05:23:17Z | A4 | สคริปต์ตรวจตัวเลขทุกค่า TOTAL BAD = 0 (รวม PNG จริง) | [A4-verify.txt](results/answers/A4-verify.txt) |
| 9 | 2026-12-11T05:26:15Z | B1 | ตรวจความพร้อม dag-planner (doctor) · แตก 13 บล็อก · dag ผ่าน | [answers/B1-blocks.md](results/answers/B1-blocks.md) · [plan/dag.png](plan/dag.png) · commit B1 |
| 10 | 2026-12-11T05:46:53Z | B2 | ตรวจบัญชี yolo1 + cyolo2 · วางแผน KC-QUEST · What-if cyolo2 10% · เขียนบล็อกเสี่ยงสุด | [answers/B2-plan.md](results/answers/B2-plan.md) · [plan/PLAN.md](plan/PLAN.md) · commit B2 |
| 11 | 2026-12-12T02:00:29Z | B3 | ทีมรันจริง ช่วง 1 ผ่าน 10/13 · โควตา Claude เต็ม (B05 B07 ล้ม) | [plan/run.json](plan/run.json) · [agent-team/run.log](agent-team/run.log) |
| 12 | 2026-12-12T02:00:29Z | B3 | รอโควตารีเซ็ตแล้วรันต่อ (--resume) → ผ่าน 13/13 · 1,481,856 tokens | [agent-team/board.md](agent-team/board.md) · [agent-team/ledger.jsonl](agent-team/ledger.jsonl) |
| 13 | 2026-12-12T02:00:29Z | B3 | REPORT.md + gantt จริง + อธิบาย B05 ที่คลาดมากที่สุด + ผล B13 | [answers/B3-report.md](results/answers/B3-report.md) · [plan/REPORT.md](plan/REPORT.md) · [plan/gantt-actual.png](plan/gantt-actual.png) · commit B3 |
| 14 | 2026-12-12T02:26:06Z | D0 | ติดตั้งเครื่องมือทดสอบใน container · พื้นที่ทำงานแยกไม่มีซอร์ส/BUGS-SECRET | [answers/D0-prep.md](results/answers/D0-prep.md) · [D-run/env-check.txt](results/answers/D-run/env-check.txt) |
| 15 | 2026-12-12T02:26:06Z | D0 | เขียนกราฟระยะ D 10 บล็อก · dry-run · เริ่มรันทีมทดสอบ | [D-run/graph.json](results/answers/D-run/graph.json) · [D-run/make_graph.py](results/answers/D-run/make_graph.py) · commit D0 |
| 16 | 2026-12-12T04:10:08Z | D1-D5 รอบ 1 | ทีมทดสอบรอบ 1 ok 10/10 · ผ่าน 41/45 · ล่าบั๊กจับได้ 4 TC | [answers/D-round1.md](results/answers/D-round1.md) · [D-run/round1/run.log](results/answers/D-run/round1/run.log) |
| 17 | 2026-12-12T04:10:08Z | D1-D5 รอบ 1 | แก้เว็บ 4 ข้อบกพร่องที่ทีมทดสอบพบ (label · แอตทริบิวต์ว่าง · ผู้แก้/เวลา) · build ใหม่ · เริ่มรอบ 2 | [app/web/components/ResultsTable.tsx](app/web/components/ResultsTable.tsx) · [D-run/graph-r2.json](results/answers/D-run/graph-r2.json) · commit D รอบ 1 |
| 18 | 2026-12-12T11:14:08Z | D1-D5 | ทีมทดสอบรอบ 2 ok 4/4 · เพิ่ม TC FR-16 · ผ่าน 46/47 · ตรวจพบ TC-SUM-2 เป็นสคริปต์ผิด | [D-run/run-r2.log](results/answers/D-run/run-r2.log) · [D-run/agent-team/](results/answers/D-run/agent-team/) |
| 19 | 2026-12-12T11:14:08Z | D1-D5 | ทีมทดสอบรอบ 3 ok 2/2 · ผ่าน 47/47 × 3 การรัน · GIF 47 ไฟล์ใต้เพดาน · ล่าบั๊กจับได้ 4 TC | [test/TEST-REPORT.md](test/TEST-REPORT.md) · [test/BUG-HUNT.md](test/BUG-HUNT.md) · commit d08e20a |
| 20 | 2026-12-12T11:14:08Z | D1-D5 | เทียบ BUGS-SECRET หลัง commit ผล: จับได้ 3 จาก 3 · สรุประยะ D | [answers/D-final.md](results/answers/D-final.md) · commit D เทียบเฉลย |
| 21 | 2026-12-12T16:30:00Z | E | ตรวจตัวเองแทน precheck: เปิดจากโค้ดที่ commit ในโฟลเดอร์ใหม่ · health 94 วินาที · ผ่าน 31/31 (พบและแก้ reset deadlock) | [answers/E-run/selfcheck.txt](results/answers/E-run/selfcheck.txt) |
| 22 | 2026-12-12T16:30:00Z | E | DELIVERY.md ฉบับระหว่างทาง: ตาราง US → Requirement → TC → ผล · ผล Serving รอระยะ C · ข้อสรุปตาม Exit Criteria | [DELIVERY.md](DELIVERY.md) · [answers/E-delivery.md](results/answers/E-delivery.md) · commit E |
| 23 | 2026-12-12T17:30:00Z | M-prep | เตรียมระยะ M/C: ตรวจสคริปต์เทียบสเปก แก้ 23 ข้อ ซ้อมรันบน CPU ด้วย nonce ปลอม ผ่านทุกขั้น · ชุดทดสอบเดิม TC-FR16-1 และ TC-FR16-2 รันซ้ำกับสคริปต์ใหม่ ผ่าน 2/2 | [answers/M-prep.md](results/answers/M-prep.md) · [M-prep/dryrun/](results/answers/M-prep/dryrun/) |
| 24 | 2026-12-12T17:30:00Z | M-prep | คู่มือรันวันเช่าเครื่องตามระยะ setup → teardown | [M-prep/RUNBOOK.md](results/answers/M-prep/RUNBOOK.md) |
| 25 | 2026-12-13T02:00:00Z | PUB | repository เป็น public · push main 8be4782 · ตรวจข้อมูลลับก่อน push และตรวจเปิดได้จากภายนอก | [answers/PUB-public-repo.md](results/answers/PUB-public-repo.md) · https://github.com/teerawatmaew/cwn-id2-track-b |
| 26 | 2026-12-15T00:00:00Z | T0-nonce | ได้ nonce `hnatbhhwby9n` · ป้าย `hw-2b-hnatbh` · SEED 1780708236 · ใส่ใน .env.example และ submission.json · สร้างและ push branch evidence-live (TAG) | [answers/T0-nonce.md](results/answers/T0-nonce.md) |
| 27 | 2026-12-15T05:00:00Z | C-prep-1 | ตรวจเว็บจากโค้ดบน GitHub ด้วยป้าย `hw-2b-hnatbh` · พบและแก้ป้ายในล็อก NGINX โหมดจำลอง · ชุดทดสอบเต็มผ่าน 48/48 | [answers/C-prep-1-fresh-github.md](results/answers/C-prep-1-fresh-github.md) |
| 28 | 2026-12-15T06:00:00Z | FALLBACK | แผนสำรอง: ตัวบันทึก heartbeat (ทดสอบผ่าน) + ชุดวัดผลแทน (ชุดแทน 200 ภาพ (label ละ 100) จากลำดับ 1–400 · sha256 ซ้ำกับลำดับ 401–2,650 = 0) · ราคา 2× 5090 ราว $1/ชม. | [answers/FALLBACK-prep.md](results/answers/FALLBACK-prep.md) · [app/ai/fallback/](app/ai/fallback/) |
| 29 | 2026-12-15T13:30:00Z | T0-kit | ได้ชุดแจก T0: recorder sha256 ตรง · hidden_eval ข้อ 6 200 ภาพ sha ตรง 200/200 · ปรับตามโจทย์ที่แก้ (body 32m · t_first · นับ failover · RUNBOOK) · รวมงานซ้อม C1 โหมด GPU | [answers/T0-kit.md](results/answers/T0-kit.md) |
| 30 | 2026-12-15T15:30:00Z | C-prep-2 | ซ้อม recorder ตัวจริง (ลูกโซ่ครบ · final_push=ok) · ตัวจับภาพกับหน้า Vast จริง: แก้การรอหน้า (networkidle ไม่จบ) · เบลอเครดิตได้ · ทดสอบเว็บโหมดจำลองซ้ำ 48/48 | [answers/C-prep-2-recorder-capture.md](results/answers/C-prep-2-recorder-capture.md) · [C-prep/regression-2026-12-15.log](results/answers/C-prep/regression-2026-12-15.log) |
