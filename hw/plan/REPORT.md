# REPORT · stormeye

**run:** `stormeye-20261211-080610` · `/workspace/.agent-team/stormeye-20261211-080610` · โจทย์: สร้างระบบ StormEye ครบชุด (โจทย์ 6 · แทร็ก B · ผู้สอบเลข 2 · ป้ายเครื่องอ่านจาก env STUDENT_TAG = hw-2b-<nonce6> · nonce อ่านจาก env NONCE หรือไฟล์ hw/nonce.txt ห้าม hard-code): เว็บ Next.js + TypeScript พอร์ต 3430 + PostgreSQL Outbox + Dispatcher + โหมดจำลอง nginx/mock-ai-0/mock-ai-1 (OpenAI Chat Completions + logprobs) ใน docker compose, ชุดเตรียมข้อมูลและเทรน LoRA ของ Qwen/Qwen3-VL-2B-Instruct ใต้ ai/train/, ชุด Serving vLLM 2 GPU + NGINX ใต้ ai/serve/, ชุดวัดผล/loadgen/failover ใต้ ai/eval/ และ ai/loadgen/ และ Live Training Dashboard ใต้ dashboard/ · เอกสารอ้างอิงอยู่ที่ /workspace/plans/stormeye/docs/ (USER-STORIES.md · REQUIREMENTS.md · DESIGN.md · TEST-DATA.md) และโจทย์ที่ /workspace/plans/stormeye/spec/ (README.md โจทย์กลาง · 06_stormeye.md) · ทำตาม DESIGN.md ข้อ 5–8 เป็นหลัก

## ตารางบล็อก (แผน vs จริง)

| บล็อก | สกิล | บัญชีแผน | บัญชีจริง | นาทีแผน | นาทีจริง | tokens (ไม่รวม cache read) | ครั้ง | สถานะ | ไฟล์ผล |
|---|---|---|---|---|---|---|---|---|---|
| **B01** | ⚙️ cyolo | cyolo2(ทำ) | cyolo2(ทำ) | 7.50 | 1.73 | 40,007 | 1 | ok | ✅ docker-compose.yml |
| B02 | 🖼️ image | cyolo2(ทำ) | cyolo2(ทำ) | 7.50 | 0.48 | 6,094 | 1 | ok | ✅ web/public/logo.png |
| **B03** | 🔍 review | yolo1(ทำ), cyolo2(ตรวจ) | yolo1(ทำ), cyolo2(ตรวจ) | 18.12 | 7.03 | 202,171 | 2 | ok | ✅ web/lib/rules.ts |
| B04 | ⚙️ cyolo | cyolo2(ทำ) | cyolo2(ทำ) | 18.75 | 1.37 | 35,872 | 1 | ok | ✅ mock-ai/server.mjs |
| B05 | 🔍 review | yolo1(ทำ), cyolo2(ตรวจ) | yolo1(ทำ), cyolo2(ตรวจ) | 18.12 | 839.30 | 438,434 | 6 | ok | ✅ web/dispatcher/index.ts |
| **B06** | 🧠 yolo | yolo1(ทำ) | yolo1(ทำ) | 25.00 | 8.25 | 158,075 | 1 | ok | ✅ web/app/api/health/route.ts |
| **B07** | 🧠 yolo | yolo1(ทำ) | yolo1(ทำ) | 25.00 | 2.62 | 72,247 | 1 | ok | ✅ web/app/layout.tsx |
| B08 | ⚙️ cyolo | cyolo2(ทำ) | cyolo2(ทำ) | 18.75 | 1.80 | 56,948 | 1 | ok | ✅ ai/train/prepare_data.py |
| B09 | 🔍 review | yolo1(ทำ), cyolo2(ตรวจ) | yolo1(ทำ), cyolo2(ตรวจ) | 36.25 | 7.08 | 181,154 | 2 | ok | ✅ ai/train/train_lora.py |
| B10 | ⚙️ cyolo | cyolo2(ทำ) | cyolo2(ทำ) | 18.75 | 1.90 | 34,822 | 1 | ok | ✅ ai/serve/start_vllm.sh |
| B11 | ⚙️ cyolo | cyolo2(ทำ) | cyolo2(ทำ) | 18.75 | 8.22 | 131,456 | 1 | ok | ✅ ai/loadgen/loadgen.py |
| B12 | ⚙️ cyolo | cyolo2(ทำ) | cyolo2(ทำ) | 18.75 | 2.28 | 42,112 | 1 | ok | ✅ dashboard/server.py |
| **B13** | ⚙️ cyolo | cyolo2(ทำ) | cyolo2(ทำ) | 18.75 | 4.60 | 82,464 | 1 | ok | ✅ TEST.md |

- tokens รวมของบล็อก **1,481,856** = ผลรวมจาก ledger ของ run (20 การเรียก) **1,481,856** ✅ ตรงกัน
- การเรียกที่ไม่ใช่บล็อก (ตรวจความพร้อม ฯลฯ): 0 ครั้ง · 0 tokens (ไม่นับในตาราง)
- เวลารวม: แผน 113.1 นาที · จริง 1070.3 นาที
- บล็อกเสร็จ 13/13

## ภาพ

![Gantt จริง](gantt-actual.png)

![แผน vs จริง](compare.png)

## ความต่างระหว่างแผนกับของจริง

- บัญชีจริงตรงกับแผนทุกบล็อก
- (export ส่งเป็นฝั่ง yolo/cyolo ไม่ผูกบัญชี เพื่อให้ failover ของ agent-team ทำงาน → agent-team เลือกบัญชีในฝั่งเองตามโหลด/โควตา ดู references/run.md)
- event worker_stop:  → โควตา 98% ≥ เกณฑ์ 98%
- event worker_switch: B07 yolo1→ บัญชี yolo1 หยุดรับงาน: โควตา 98% ≥ เกณฑ์ 98%

## ตัวปรับเวลา k (calib.json)

`/workspace/plans/calib.json`: {"cyolo": 0.1825, "image": 0.0644, "review": 11.7706, "yolo": 0.2173}

k = นาทีจริง ÷ นาทีแผน (ก่อนคูณ k) แยกตามสกิล · `plan` ครั้งถัดไปคูณเวลาแต่ละบล็อกด้วย k ของสกิลนั้น

---

## ช่วงการรัน (run เดียว `stormeye-20261211-080610` · เลขเวลาในชื่อเป็น UTC · ทีม = `yolo1` Claude + `cyolo2` Codex ของผู้สอบ)

| ช่วง | เวลา (Asia/Bangkok) | ผล | หมายเหตุ |
|---|---|---|---|
| 1 | 11 ธ.ค. 15:06–15:23 (17 นาที) | ok 10 · failed 2 (B05 · B07) · blocked 1 (B13) | `yolo1` ใช้โควตารอบ 5 ชม. ถึง 98% (รันข้อ 1 ไปก่อนในรอบเดียวกัน) → agent-team หยุดรับงานฝั่ง Claude (`worker_stop`) · B05 ได้ผลตรวจรอบ 1 แล้วแต่ไม่มี Claude แก้ต่อ · B07 ยังไม่เริ่ม |
| รอ | 15:23–18:52 | – | รอโควตารอบ 5 ชม. ของ `yolo1` รีเซ็ต (18:50) |
| 2 (`--resume`) | 11 ธ.ค. 18:52 – 12 ธ.ค. 08:57 | ok 3 (B05 · B07 · B13) → **ok 13/13** | `team.py run --resume ... --workers cyolo2,yolo1 --threshold 98` · บล็อกที่ ok แล้วไม่รันซ้ำ |

- รวม 20 ครั้งที่เรียกโมเดล · 1,481,856 tokens (= ledger) · โควตาหลังจบ: Codex เดือน 28% · Claude 5 ชม. 9% · สัปดาห์ 37%
- รันด้วย `team.py run` ตาม `references/run.md` (ผู้สอบอนุญาตใช้โควตา Claude เต็ม · `dagplan.py run` ตั้ง threshold ไม่ได้) · บันทึกทั้ง 2 ช่วงใน `run.json`
- ก่อนรันแก้ `blocks.json`/`graph.json` ตามบทเรียนจากข้อ 1 (ระบุไฟล์ของแต่ละบล็อก · B02 วาดด้วย Pillow · เกณฑ์ B09 ตรวจได้ใน container) → B02 และ B09 ผ่านในครั้งแรก (ข้อ 1 ต้องรัน 2 รอบ)
- **ตรงกับ What-if ของข้อ 1** (`yolo1` เหลือ 10%): บล็อกฝั่ง Claude ที่ยังไม่เริ่ม (B05 · B07) แจกไม่ได้ และ B13 ถูกบล็อก ส่วนงาน AI ฝั่ง Codex เดินต่อได้ครบ · แผนรับมือข้อ 2 (รอรอบ 5 ชม. ถัดไปแล้ว `--resume`) ใช้ได้จริง

## บล็อกที่คลาดจากแผนมากที่สุด: **B05 Outbox Dispatcher** (แผน 18.12 นาที · จริง 839.30 นาที)

| ครั้ง | บัญชี | เริ่ม–จบ | ระยะเวลา | ผล |
|---|---|---|---|---|
| ทำ รอบ 1 | yolo1 | 11 ธ.ค. 15:15–15:22 | 444 วินาที | เขียน dispatcher |
| ตรวจ รอบ 1 | cyolo2 | 15:22–15:23 | 65 วินาที | CHANGES → ต้องแก้ แต่ `yolo1` โควตาหมด → failed |
| ทำ รอบ 1 (resume เริ่มบล็อกใหม่) | yolo1 | 18:52–18:54 | 83 วินาที | |
| ตรวจ รอบ 1 | cyolo2 | 11 ธ.ค. 18:54 – 12 ธ.ค. 08:50 | **50,156 วินาที (≈ 13.9 ชม.)** | CHANGES: ตัด request ที่ 61 วินาทีแทน "เกิน 60 วินาที" ตาม G5 |
| ทำ รอบ 2 | yolo1 | 08:50–08:51 | 56 วินาที | แก้ timeout เป็น elapsed ms จริง |
| ตรวจ รอบ 2 | cyolo2 | 08:51–08:52 | 64 วินาที | **APPROVED** (ทดสอบกับ PostgreSQL จริง 18/18) |

**สาเหตุ**
1. **โควตา Claude หมดกลางบล็อก** — ข้อ 1 และข้อ 6 รันในรอบ 5 ชม. เดียวกัน ซึ่ง PLAN.md ข้อ 7 ระบุไว้แล้วว่าเสี่ยง (รวมกัน ≈ 98%) · B05 ต้องรอ 3.5 ชม. และ `--resume` เริ่มบล็อกใหม่ตั้งแต่ "ทำ รอบ 1" (ผลตรวจครั้งแรกไม่ถูกใช้ต่อ)
2. **การตรวจครั้งหนึ่งของ Codex ค้าง ≈ 13.9 ชม.** — ครั้งอื่นของ `cyolo2` ใช้ 1–8 นาที · `timeout` 600 วินาทีของ node ไม่ได้ตัดการเรียกนี้ · ผลตรวจที่ได้ถูกต้องและนำไปสู่การแก้จริง · สาเหตุที่ค้างยังไม่ทราบแน่ชัด (ผู้ตรวจรันชุดทดสอบกับฐานข้อมูลจริง)
3. ถ้าไม่นับการรอโควตาและครั้งที่ค้าง เวลาทำงานจริงของ B05 ≈ 712 วินาที (11.9 นาที) ต่ำกว่าแผน 18.12 นาที

**ผลต่อ `calib.json`:** k ของ `review` = 11.77 เพราะ B05 ครั้งเดียว · `calib.json` เป็นไฟล์กลางที่ `/workspace/plans/` ใช้ร่วมทุกแผน · ถ้าวางแผนครั้งถัดไปควรตัด B05 ออกหรือใช้ค่า k ของข้อ 1 (`review` 0.14)

**สิ่งที่ทำต่อจากบทเรียนนี้:** รันงานหลายข้อคนละรอบโควตา · ดูเวลาของแต่ละ call ระหว่างรัน (`team.py status`) และหยุดเองเมื่อ call ใดเกิน 30 นาที

## ผลทดสอบของบล็อกรวมระบบ (B13 · `app/TEST.md`)

`docker compose up -d --build` ผ่าน · `/api/health` 200 · ชุด 30 ภาพครบใน 1.912 วินาที (OK 25 · WARN 5 · ERROR 0) · G5 (`fail2` OK 3 ครั้ง · `poison` ERROR 3 ครั้ง ไม่มีครั้งที่ 4) · TC-SUM-1 นับ OK 1 · WARN 1 · ALERT 2 และสรุปเรียง p90 → p72 → p45 · upstream ทั้ง 2 มี count 16/14 · **ยังไม่ได้ทดสอบผ่านเว็บ** ค่าขอบ R3 (เมฆ) R4 (ด้านสั้น) และ G6 → ทำในระยะ D ตาม TEST-DATA.md
