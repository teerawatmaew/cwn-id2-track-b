# PROMPTS · พรอมต์ที่ใช้จริงทุกขั้น (StormEye · แทร็ก B)

บันทึกตามลำดับเวลา (UTC) · คำตอบของ AI แต่ละขั้นอยู่ใน [results/answers/](results/answers/) · ลำดับงานทั้งหมดอยู่ใน [WORKLOG.md](WORKLOG.md)

| ขั้น | เวลา (UTC) | เครื่องมือ / บัญชี | ไฟล์คำตอบ |
|---|---|---|---|
| A0 ตั้งโครง repo | 2026-12-11T04:28Z | Claude Code (VS Code) · Claude Opus 5.5 | [answers/A0-setup.md](results/answers/A0-setup.md) |
| A1 User Story | 2026-12-11T05:15Z | Claude Code (VS Code) · Claude Opus 5.5 | [answers/A1-user-stories.md](results/answers/A1-user-stories.md) |
| A2 Requirement | 2026-12-11T05:16Z | Claude Code (VS Code) · Claude Opus 5.5 | [answers/A2-requirements.md](results/answers/A2-requirements.md) |
| A3 Design | 2026-12-11T05:20Z | Claude Code (VS Code) · Claude Opus 5.5 | [answers/A3-design.md](results/answers/A3-design.md) |
| A4 Test Data + Bug Mode | 2026-12-11T05:23Z | Claude Code (VS Code) · Claude Opus 5.5 | [answers/A4-test-data-bugs.md](results/answers/A4-test-data-bugs.md) |
| B1 แตกงานเป็นบล็อก (dag-planner) | 2026-12-11T05:26Z | Claude Code (VS Code) · Claude Opus 5.5 + สกิล dag-planner ใน container multi-account-devtool | [answers/B1-blocks.md](results/answers/B1-blocks.md) |
| B2 DAG + Gantt + What-if (dag-planner KC-QUEST) | 2026-12-11T05:46Z | Claude Code (VS Code) · Claude Opus 5.5 + สกิล dag-planner · agent-team ใน container multi-account-devtool | [answers/B2-plan.md](results/answers/B2-plan.md) |
| B3 ทีม AI รันจริง (หยุดเพราะโควตา Claude แล้วรันต่อ) + REPORT | 2026-12-12T02:00Z | Claude Code (VS Code) · Claude Opus 5.5 + dag-planner/agent-team · ทีม: yolo1 (Claude) + cyolo2 (Codex) | [answers/B3-report.md](results/answers/B3-report.md) |
| D0 เตรียมระยะ D: เครื่องมือทดสอบ + พื้นที่ทำงานแยก + แผนทีมทดสอบ | 2026-12-12T02:26Z | Claude Code (VS Code) · Claude Opus 5.5 + agent-team · ทีม: yolo1 (Claude) + cyolo2 (Codex) | [answers/D0-prep.md](results/answers/D0-prep.md) |
| D1-D5 รอบ 1 ทีมทดสอบรอบ 1 + แก้เว็บตามข้อบกพร่องที่พบ | 2026-12-12T04:10Z | Claude Code (VS Code) · Claude Opus 5.5 + agent-team · ทีม: yolo1 (Claude) + cyolo2 (Codex) | [answers/D-round1.md](results/answers/D-round1.md) |
| D1-D5 ทีมทดสอบรอบ 2–3 · สรุประยะ D · เทียบเฉลยบั๊ก | 2026-12-12T11:14Z | Claude Code (VS Code) · Claude Opus 5.5 + agent-team · ทีม: yolo1 (Claude) + cyolo2 (Codex) | [answers/D-final.md](results/answers/D-final.md) |
| E ระยะ E ฉบับระหว่างทาง · DELIVERY.md · ตรวจตัวเอง | 2026-12-12T16:30Z | Claude Code (VS Code) · Claude Opus 5.5 | [answers/E-delivery.md](results/answers/E-delivery.md) |
| M-prep เตรียมระยะ M/C · ตรวจและซ้อมรันสคริปต์ก่อนเช่าเครื่อง | 2026-12-12T17:30Z | Claude Code (VS Code) · Claude Opus 5.5 + subagent | [answers/M-prep.md](results/answers/M-prep.md) |
| PUB เผยแพร่ repository แบบ Public | 2026-12-13T02:00Z | Claude Code (VS Code) · Claude Opus 5.5 | [answers/PUB-public-repo.md](results/answers/PUB-public-repo.md) |
| T0-nonce รับ nonce · ใส่ป้ายเครื่อง · สร้าง evidence-live | 2026-12-15T00:00Z | Claude Code (VS Code) · Claude Opus 5.5 | [answers/T0-nonce.md](results/answers/T0-nonce.md) |
| C-prep-1 ตรวจเว็บจาก GitHub ด้วยป้ายจริง | 2026-12-15T05:00Z | Claude Code (VS Code) · Claude Opus 5.5 | [answers/C-prep-1-fresh-github.md](results/answers/C-prep-1-fresh-github.md) |
| FALLBACK แผนสำรอง recorder / ชุดวัดผล · ราคาเครื่อง | 2026-12-15T06:00Z | Claude Code (VS Code) · Claude Opus 5.5 | [answers/FALLBACK-prep.md](results/answers/FALLBACK-prep.md) |

---

## A0 · ตั้งโครง repository

พรอมต์จากผู้ใช้ (ข้อความจริง):

> เลขผู้สอบ 2 ธีรวัฒน์ ผ่องสกุล รหัสพนักงาน 33267
> ใช้ github owner teerawatmaew ได้เลย แล้วเริ่มงานได้ ติดอะไรแจ้งเลย

งานที่สั่งต่อให้ AI ทำ: สร้าง `cwn-id2-track-a` และ `cwn-id2-track-b` ตาม "โครงของ repository ที่ส่ง" ใน README โจทย์กลาง · README.md บนสุดตามแบบที่กำหนด · `submission.json` · `.gitignore` ที่กันไฟล์ลับ

## A1 · User Story

พรอมต์จากผู้ใช้ (ข้อความจริง): "ทำ A ให้เสร็จไปก่อน เริ่มระยะ B ได้"

งานที่สั่งต่อให้ AI ทำ:

> อ่านบทสัมภาษณ์ลูกค้าในหัวข้อ 1.1 ของ problems/06_stormeye.md (บรรทัด 22–150) แล้วเขียน docs/USER-STORIES.md: User Story ≥ 15 เรื่อง · ทุกเรื่องมี Must / Should / Could · ผู้ใช้ในเรื่องเป็น 1 ใน 3 บทบาทของโจทย์ · อ้างบทพูดพร้อมเลขบรรทัด · Acceptance Criteria แบบ Given/When/Then ที่ใช้ค่าขอบจากตารางค่าขอบของโจทย์ (p_pct · เมฆ · ด้านสั้น · batch-summary) · ระบุสิ่งที่อยู่นอกขอบเขต (L150)

## A2 · Requirement

พรอมต์จากผู้ใช้ (ข้อความจริง): "ทำ A ให้เสร็จไปก่อน เริ่มระยะ B ได้"

งานที่สั่งต่อให้ AI ทำ:

> เขียน docs/REQUIREMENTS.md จาก USER-STORIES.md, problems/06_stormeye.md และ README โจทย์กลาง: FR ครบทุกส่วน (เว็บ · Outbox · Dispatcher · แปลงคำตอบ + logprobs → conf_pct → p_pct · batch-summary · โหมดจำลอง · เทรน · vLLM serving · Dashboard) · BR ครบ 16 ข้อ (G1–G12, R1–R4) ค่าขอบ 3 จุดตรงกับโจทย์ · NFR ≥ 6 ข้อ มี SLO (p95 ttft ≤ 2,000 ms · p5 speed ≥ 15.0 token/s · error < 1%) และเกณฑ์คุณภาพ (f1_damaged ≥ 0.820 · ดีกว่า Baseline ≥ 0.050) ตรงกับโจทย์ · ตาราง User Story → Requirement

## A3 · Design

พรอมต์จากผู้ใช้ (ข้อความจริง): "ทำ A ให้เสร็จไปก่อน เริ่มระยะ B ได้"

งานที่สั่งต่อให้ AI ทำ:

> เขียน docs/DESIGN.md จาก REQUIREMENTS.md: Mermaid ≥ 4 ภาพ (Architecture · ER · Sequence · State) · API contract แบบ OpenAI Chat Completions ของ vLLM (logprobs · top_logprobs 1 · model stormeye/base) · วิธีแปลงคำตอบ → conf_pct → p_pct · NGINX least_conn + proxy_buffering off + failover · การออกแบบ G3 G4 G5 G6 และหน้า batch-summary · ข้อกำหนดของเว็บเพื่อการตรวจครบ 5 ส่วน · ตาราง V1–V17 → กลไกในระบบ · ตรวจว่า Mermaid ทุกภาพ render ได้จริง

## A4 · Test Data + Bug Mode

พรอมต์จากผู้ใช้ (ข้อความจริง): "ทำ A ให้เสร็จไปก่อน เริ่มระยะ B ได้"

งานที่สั่งต่อให้ AI ทำ:

> เขียน docs/TEST-DATA.md (ข้อมูลทดสอบครบทุกค่าขอบของ R1–R4 · G7 · batch-summary · mock · 19 TC ขั้นต่ำของโจทย์ข้อ 6 · กติกากลาง G1–G12 · ข้อมูลโหลด/failover/dataset · วิธีสร้างไฟล์) และ docs/BUGS-SECRET.md (BUG_MODE=1 ผิด 3 กติกาในกลุ่ม R1–R4/G3–G6 ที่ค่าขอบพอดี ไม่ซ้ำกับข้อตัวอย่าง B) · ตรวจทุกตัวเลขด้วยสคริปต์ รวมการสร้างภาพ PNG จริงแล้วนับพิกเซลเมฆ

## B1 · แตกงานเป็นบล็อก (dag-planner)

พรอมต์จากผู้ใช้ (ข้อความจริง): "ทำ A ให้เสร็จไปก่อน เริ่มระยะ B ได้"

งานที่สั่งต่อให้ AI ทำ:

> อ่าน SKILL.md ของ dag-planner และ agent-team · รัน dagplan.py doctor · แตกงาน StormEye เป็น 10–14 บล็อกตามกติกาของสกิล (บล็อกแรก = โครงโปรเจกต์ · บล็อกสุดท้าย = รวม + ทดสอบ exclusive · ใช้ ≥ 4 สกิล · มีบล็อก review ≥ 1) โครงไฟล์ตรงกับ DESIGN.md ข้อ 8 · copy docs + spec เข้า /workspace/plans/stormeye/ (BUGS-SECRET แยกไว้ใน secret/ ให้เฉพาะบล็อกกติกาใช้) · รัน dag จนไม่มี ERROR

## B2 · DAG + Gantt + What-if (dag-planner KC-QUEST)

พรอมต์จากผู้ใช้ (ข้อความจริง): "ล็อกอิน cyolo2 เสร็จแล้ว ทำ B2 ต่อเลย"

งานที่สั่งต่อให้ AI ทำ:

> ตรวจความพร้อมเฉพาะบัญชีของผู้สอบ (team.py check --workers yolo1,cyolo2) · วางแผน KC-QUEST จากโควตาจริง (dagplan.py plan stormeye --accounts yolo1,cyolo2) → PLAN.md · dag.png · gantt-plan.png · What-if บัญชีหนึ่งโควตาหมด (--accounts yolo1,cyolo2:10) แล้วรันแผนจริงซ้ำเพื่อคืนค่า · เพิ่มใน PLAN.md: ทีม (งานเดี่ยว) · บล็อกที่เสี่ยงที่สุดพร้อมเหตุผล · ผล What-if และแผนรับมือ · ยังไม่ export/run (ใช้โทเค็น)

## B3 · ทีม AI รันจริง (หยุดเพราะโควตา Claude แล้วรันต่อ) + REPORT

พรอมต์จากผู้ใช้ (ข้อความจริง): "แก้ blocks ข้อ 6 แล้วรัน B3 ต่อเลย / รอผลแล้วทำ report ต่อเลย"

งานที่สั่งต่อให้ AI ทำ:

> รันทีมด้วย graph.json ที่แก้แล้ว (team.py run --workers cyolo2,yolo1 --threshold 98 · บันทึกใน run.json) · โควตา Claude เต็มกลางทาง → รอรีเซ็ตแล้วรันต่อด้วย --resume เฉพาะบล็อกที่ยังไม่ผ่าน · เมื่อจบตรวจไฟล์ครบตามรายการของแต่ละบล็อก · dagplan.py report → REPORT.md gantt-actual.png compare.png calib.json · คัดลอก agent-team/ (board.md state.json ledger.jsonl run.log) และ app/ เข้า repo (ไม่รวม node_modules .next .env) · ตรวจว่าไม่มี email/key/ข้อความจาก BUGS-SECRET · เพิ่มใน REPORT.md: ช่วงการรัน · บล็อกที่คลาดจากแผนมากที่สุด · ผลทดสอบ B13

## D0 · เตรียมระยะ D: เครื่องมือทดสอบ + พื้นที่ทำงานแยก + แผนทีมทดสอบ

พรอมต์จากผู้ใช้ (ข้อความจริง): "เริ่มระยะ D ต่อเลย"

งานที่สั่งต่อให้ AI ทำ:

> อ่านเกณฑ์ระยะ D (D1–D5) ใน README · ติดตั้ง ffmpeg · Playwright 1.65.0 + Chromium/Chrome · playwright-cli ใน container เดิม · สร้างพื้นที่ทำงานแยก /workspace/plans/stormeye-test/work ที่มีเฉพาะ docs (ไม่มี BUGS-SECRET) และโจทย์ ไม่มีซอร์สโค้ดเว็บ · ลบสำเนา BUGS-SECRET ออกจาก container (ฉบับใน repo ยังอยู่) · เขียนกราฟงาน 10 บล็อก T01–T10 ให้ทีมทดสอบแบบกล่องดำ · dry-run แล้วรันจริงด้วย team.py --threshold 98

## D1-D5 รอบ 1 · ทีมทดสอบรอบ 1 + แก้เว็บตามข้อบกพร่องที่พบ

พรอมต์จากผู้ใช้ (ข้อความจริง): "เริ่มระยะ D ต่อเลย"

งานที่สั่งต่อให้ AI ทำ:

> ตรวจผลรอบ 1 (T01–T10) เทียบเกณฑ์ D1–D5 · พบ: (1) ข้อ PR-1 แก้โดยตั้ง FR-16 ไม่มี TC ขัดเกณฑ์ D2c (2) results.json ถูกการรัน smoke ของ T10 เขียนทับ (3) GIF ใหญ่สุด 3,037,736 ไบต์ เกิน 3 MB (4) 4 TC ไม่ผ่านเพราะเว็บผิดจริงตาม REQUIREMENTS (FR-07 ไม่แสดง label · แถว ERROR มีแอตทริบิวต์ว่าง · G8 ไม่ส่งผู้แก้/เวลา) · แก้เว็บ 2 ไฟล์ แล้ว build ใหม่ · เก็บผลรอบ 1 ไว้ที่ test/evidence/round1 · ให้ทีมรันรอบ 2 (R01–R04): เพิ่ม TC FR-16 (dry-run ชุดเทรน + self-test ตัววัด) · แก้เครื่องมือ GIF · รันซ้ำ 3 รอบ · ล่าบั๊กใหม่

## D1-D5 · ทีมทดสอบรอบ 2–3 · สรุประยะ D · เทียบเฉลยบั๊ก

พรอมต์จากผู้ใช้ (ข้อความจริง): "รอผลรอบ 2 แล้วสรุปต่อเลย / รอผลรอบ 3 แล้วสรุปต่อเลย"

งานที่สั่งต่อให้ AI ทำ:

> ตรวจผลรอบ 2 (R01–R04) · พบ TC-SUM-2 เป็นสคริปต์ผิดแต่จัดเป็นเว็บผิด → รอบ 3 (R05–R06) แก้ assertion รันซ้ำ 3 ครั้ง แก้รายงานและล่าบั๊กใหม่ · ตรวจผล/GIF/traceability · คัดลอกเข้า repo · สแกนข้อมูลลับ · commit ผลแบบไม่ดูเฉลยก่อน แล้วเติมการเทียบ BUGS-SECRET

## E · ระยะ E ฉบับระหว่างทาง · DELIVERY.md · ตรวจตัวเอง

พรอมต์จากผู้ใช้ (ข้อความจริง): "เริ่มระยะ E กับ DELIVERY.md ต่อเลย"

งานที่สั่งต่อให้ AI ทำ:

> อ่านข้อกำหนดระยะ E และเกณฑ์ E3a/E3b · สร้างตาราง US → Requirement → TC → ผลด้วยสคริปต์ · เขียน DELIVERY.md · ตรวจตัวเองจาก clone ใหม่แทน hw_checker ที่ยังไม่ได้แจก · บันทึกขั้นที่ยังทำไม่ได้

## M-prep · เตรียมระยะ M/C · ตรวจและซ้อมรันสคริปต์ก่อนเช่าเครื่อง

พรอมต์จากผู้ใช้ (ข้อความจริง): "เริ่มเตรียมสคริปต์ M/C ทั้งสองข้อเลย"

งานที่สั่งต่อให้ AI ทำ:

> ตรวจสคริปต์ใน hw/app/ai และ hw/app/dashboard เทียบสเปกกลาง (บรรทัด 242-336 · 381-393 · 415-505 · 589-723 · 810-850) และไฟล์โจทย์ · ซ้อมรันบน CPU ใน container ชั่วคราวด้วย nonce ปลอม · ห้ามเขียนผลลง results/train quality serving · แก้ข้อบกพร่องโดยค่าเริ่มต้นเท่าสเปก · คำนวณ summary.json ซ้ำเองเพื่อเทียบ · รายงานคำสั่งวันเช่าเครื่อง

## PUB · เผยแพร่ repository แบบ Public

พรอมต์จากผู้ใช้ (ข้อความจริง): "ขอ readme หน่อยสำหรับแต่ละตัว · เปลี่ยนเป็น public แล้ว เช็กให้หน่อย"

งานที่สั่งต่อให้ AI ทำ:

> ตรวจข้อมูลลับด้วย gitleaks · ปรับ README ใต้ส่วนหัวบังคับ · push main · ตรวจว่าเปิดได้จากภายนอก

## T0-nonce · รับ nonce · ใส่ป้ายเครื่อง · สร้าง evidence-live

พรอมต์จากผู้ใช้ (ข้อความจริง): "ข้อ1 anrv0jf5b9kf ข้อ6 hnatbhhwby9n recheck ให้ด้วย แล้วจัดการได้เลย"

งานที่สั่งต่อให้ AI ทำ:

> ตรวจรูปแบบ nonce · คำนวณป้ายเครื่องและ SEED · แทนค่าชั่วคราวในไฟล์ · สร้าง branch evidence-live ที่มีไฟล์ TAG แล้ว push

## C-prep-1 · ตรวจเว็บจาก GitHub ด้วยป้ายจริง

พรอมต์จากผู้ใช้ (ข้อความจริง): "เริ่ม C → A → B → D → E ได้เลย"

งานที่สั่งต่อให้ AI ทำ:

> clone repo สาธารณะ เปิดด้วย 3 คำสั่ง ตรวจ build-stamp และ log_format ของ NGINX ว่าเป็นป้ายจริง

## FALLBACK · แผนสำรอง recorder / ชุดวัดผล · ราคาเครื่อง

พรอมต์จากผู้ใช้ (ข้อความจริง): "เริ่ม C → A → B → D → E ได้เลย"

งานที่สั่งต่อให้ AI ทำ:

> D: ค้นราคาเครื่อง 2 GPU บน Vast.ai (ค้นอย่างเดียว) · E: เขียนตัวบันทึก heartbeat สำรองตามรูปแบบในข้อตัวอย่าง และตัวสร้างชุดวัดผลแทนด้วยวิธีเดียวกับข้อตัวอย่างของผู้สอน แล้วตรวจไม่ซ้ำกับชุดเทรน
