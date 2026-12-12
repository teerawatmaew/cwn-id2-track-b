import json, sys

W = "/workspace/plans/stormeye-test/work"
HEAD = (
    "เป้าหมายรวม: ระยะ D (Verification · โหมดจำลอง) ของระบบ StormEye (โจทย์ 6 · แทร็ก B · ผู้สอบเลข 2) · "
    "เว็บโหมดจำลองเปิดอยู่แล้วที่ http://localhost:3430 (ห้ามปิดหรือ build ใหม่) · API ทดสอบ: POST /api/test/reset และ "
    "POST /api/test/dispatcher body {\"paused\":true|false} ต้องมี header X-Test-Key: hw-test-key · บัญชี staff1 (U1) staff2 (U2) "
    "reviewer1 admin1 รหัส Hw-test-pass · เอกสารอ้างอิง: " + W + "/docs/ (USER-STORIES.md · REQUIREMENTS.md · DESIGN.md · TEST-DATA.md) "
    "และโจทย์ " + W + "/spec/ (README.md หัวข้อ 'ระยะ D · Verification', 'D · Verification (14)', 'หน้าเว็บและ data-testid', "
    "'สิ่งที่ชุดทดสอบของผู้สอนตรวจ', 'เพดานขนาดไฟล์' · 06_stormeye.md หัวข้อ 4–5 และ 9) · "
    "ทดสอบแบบกล่องดำ: ห้ามอ่านซอร์สโค้ดของเว็บหรือไฟล์ใด ๆ นอก " + W + " และห้ามค้นหาหรือเปิดไฟล์ชื่อ BUGS-SECRET (ต้องจับบั๊กโดยไม่รู้เฉลย) · "
    "เขียนไฟล์เฉพาะใต้ " + W + " · ห้ามใส่ความลับจริง อีเมล หรือ storage state ของ Playwright ในไฟล์ · เอกสารเขียนเป็นภาษาไทย รหัสและชื่อไฟล์เป็นอังกฤษ · "
    "เครื่องมือ: playwright-cli (รันจากโฟลเดอร์ " + W + " ซึ่งมี .playwright/cli.config.json แล้ว) · Playwright Test ติดตั้งด้วย "
    "npm i -D @playwright/test@1.65.0 ใน test/e2e (เบราว์เซอร์ chromium ติดตั้งแล้วที่ /ms-playwright · รันเป็น root จึงต้องตั้ง "
    "launchOptions.chromiumSandbox=false) · ffmpeg · python3 + Pillow\n"
)
TAIL = ("\nห้ามแก้หรือลบไฟล์ที่บล็อกอื่นรับผิดชอบ (ยกเว้นที่รายละเอียดงานอนุญาต) · เขียนได้ทุกไฟล์ใน \"ไฟล์ของบล็อกนี้\" และต้องทำให้ครบตามเกณฑ์เสร็จ"
        "\nเมื่อเสร็จ ตอบสั้น ๆ 1–2 บรรทัดว่าเขียนไฟล์อะไร (path) และผ่านเกณฑ์เสร็จหรือไม่")

GROUPS = ("กลุ่ม A = TC ของกติกาสถานะ R1–R4 · G7 (TC-R*, TC-PRI-*) · TC-SUM-* · TC-MOCK-* · TC-ANS-* · "
          "กลุ่ม B = TC ของการส่งชุดและคิว G1–G6 · ขนาดไฟล์ · ชุดด่วน · ลำดับ Dispatcher · retry fail2/poison · 429 Retry-After · telemetry/upstream · "
          "กลุ่ม C = TC ที่เหลือ: login · build-stamp · สิทธิ์ G12 · แก้ผล G8 · รายงาน/CSV G9–G11 · /results")

blocks = [
    dict(id="T01", acc="yolo", deps=[], diff=2, title="Test Charter ≥ 4 ใบ + สำรวจเว็บด้วย playwright-cli (D1)",
         detail=("เขียน test/CHARTERS.md อย่างน้อย 5 ใบ (CH-1…): กติกาสถานะ R1–R4/G7 ที่ค่าขอบ · การส่งชุด G1–G3/G6 · ลำดับ Dispatcher และ retry G4/G5 + telemetry · "
                 "สิทธิ์และการแก้ผล G8/G12 · รายงานรายวันและ CSV G9–G11 · แต่ละใบมี ภารกิจ (สำรวจ <เป้า> ด้วย <ทรัพยากร> เพื่อหา <ข้อมูล>) · ขอบเขต · เวลา (timebox) · ความเสี่ยง · ข้อมูลที่ใช้ · "
                 "สร้างภาพทดสอบด้วย test/tools/make_images.py (Pillow ตาม TEST-DATA.md เช่น p35.png · ภาพ 100×100 ที่มีแถวขาว 59/60/61 แถว · ภาพเทา 99×128 ฯลฯ) เก็บที่ test/fixtures/ · "
                 "จากนั้นสำรวจเว็บจริงด้วย playwright-cli ครบทุกใบ (reset ก่อนเริ่มแต่ละใบ) · เขียน test/EXPLORATION.md: ต่อ Charter มีตาราง 'สิ่งที่ทำ · ผลที่คาด (เขียนก่อนลงมือ) · ผลที่พบ · ตรง/ไม่ตรง' "
                 "+ สิ่งที่พบ/คำถาม/ความเสี่ยง + ไอเดีย Test Case · เก็บภาพหน้าจออย่างน้อย 1 ภาพต่อ Charter ที่ test/evidence/exploration/CH-*.png และบันทึกคำสั่ง playwright-cli ที่ใช้ใน test/evidence/exploration/commands.txt · "
                 "ไฟล์ของบล็อกนี้: test/CHARTERS.md · test/EXPLORATION.md · test/tools/make_images.py · test/fixtures/ · test/evidence/exploration/"),
         done="CHARTERS.md มี ≥ 4 ใบ · EXPLORATION.md มีผลที่พบของทุกใบโดยผลที่คาดอยู่ก่อนผลที่พบ · มีภาพ CH-*.png ทุกใบ · make_images.py รันซ้ำได้",
         output="test/EXPLORATION.md"),
    dict(id="T02", acc="yolo", deps=["T01"], diff=3, title="Test Plan ≥ 30 Test Case + Traceability + Exit Criteria (D2)",
         detail=("เขียน test/TEST-PLAN.md: ขอบเขต · สภาพแวดล้อม · เกณฑ์เริ่ม · ความเสี่ยง (อ้าง EXPLORATION.md) · ตาราง Test Case 35–45 ข้อ แต่ละข้อมี รหัส TC-… · ชื่อ · FR/BR ที่โยง · "
                 "เงื่อนไขก่อน · ขั้นตอน · ข้อมูล (ไฟล์ใน test/fixtures/) · ผลที่คาด (ค่า data-status/data-attempts/HTTP/header ที่ตรวจได้) · ระดับ (Must/Should) · UI หรือ API · "
                 "ต้องมี Test Case ขั้นต่ำ 19 ข้อของ 06_stormeye.md หัวข้อ 9 ครบด้วยรหัสเดิม (TC-R1-1…6 · TC-R2-1…3 · TC-R3-1…3 · TC-R4-1…3 · TC-PRI-1 · TC-PRI-2 · TC-SUM-1 · TC-MOCK-1) "
                 "ใช้รหัสและค่าจาก TEST-DATA.md เป็นหลัก · เพิ่ม TC ของกติกากลาง G1–G12 (TC-G1-1 …) และ login/สิทธิ์ ให้ครอบคลุม V1–V11 ของผู้สอน · "
                 "ตาราง Traceability: ทุก FR-01…FR-18 และทุก BR (G1–G12 · R1–R4) มี TC ≥ 1 ข้อ (FR ที่ทดสอบในโหมดจำลองไม่ได้ เช่นฝั่ง GPU ให้ระบุ TC ที่ตรวจส่วนที่ทำได้ในโหมดจำลอง) · "
                 "Exit Criteria เป็นตัวเลข ≥ 3 ข้อ (เช่น TC ระดับ Must ผ่าน 100% · ทั้งหมดผ่าน ≥ 95% · ข้อบกพร่องรุนแรงสูงค้าง = 0 · ชุด 30 รายการได้สถานะสุดท้ายภายใน 60 วินาที) · "
                 "ตารางแบ่ง TC เป็นกลุ่มสำหรับเขียนสคริปต์: " + GROUPS + " · ไฟล์ของบล็อกนี้: test/TEST-PLAN.md"),
         done="≥ 30 TC (นับรหัส TC- ไม่ซ้ำ) · มี 19 ข้อขั้นต่ำครบ · Traceability ครบทุก FR และ BR · Exit Criteria ตัวเลข ≥ 2 ข้อ · มีคอลัมน์กลุ่ม A/B/C ครบทุก TC",
         output="test/TEST-PLAN.md"),
    dict(id="T03", acc="cyolo", deps=["T02"], diff=2, title="ตรวจไขว้ Test Plan โดย CLI ต่างค่าย (D3)",
         detail=("คุณคือผู้ตรวจต่างค่าย: บัญชี cyolo2 · CLI Codex (OpenAI) · ผู้เขียน Test Plan คือบัญชี yolo1 · Claude Code (Anthropic) · "
                 "อ่าน test/TEST-PLAN.md เทียบกับ docs/ และ spec/ (หัวข้อ 9 ของ 06_stormeye.md · ตาราง V1–V11 · data-testid) แล้วเขียน test/PLAN-REVIEW.md: "
                 "หัวเอกสารระบุ ผู้ตรวจ (บัญชี · CLI · ค่าย) · ผู้เขียน (บัญชี · CLI · ค่าย) · บล็อก T03 ของ agent-team · วันที่เวลา UTC · "
                 "นิยามความรุนแรง สูง (ทำให้พลาดบั๊ก/ผิดเกณฑ์ D2/ผลที่คาดผิดจากโจทย์) · กลาง · ต่ำ · "
                 "ตารางข้อค้นพบ PR-1… คอลัมน์: รหัส · ความรุนแรง · ตำแหน่ง (TC หรือหัวข้อ) · ปัญหา · ข้อเสนอแก้ · ผลการแก้ (เว้นว่างให้ผู้เขียนเติม) · "
                 "ตรวจอย่างน้อย: ค่าที่คาดของ TC ขั้นต่ำตรงโจทย์ทุกข้อ · ค่าขอบครบ 3 จุดของ R1–R4 และ G1–G12 · Traceability ครบจริง · Exit Criteria วัดได้ · ขั้นตอนทำซ้ำได้ (reset/หยุด Dispatcher) · "
                 "ห้ามแก้ TEST-PLAN.md · ไฟล์ของบล็อกนี้: test/PLAN-REVIEW.md"),
         done="PLAN-REVIEW.md มีหัวระบุผู้ตรวจ Codex/cyolo2 และผู้เขียน Claude/yolo1 · ตารางข้อค้นพบพร้อมความรุนแรงทุกข้อ · คอลัมน์ผลการแก้",
         output="test/PLAN-REVIEW.md"),
    dict(id="T04", acc="yolo", deps=["T03"], diff=2, title="แก้ Test Plan ตามข้อค้นพบรุนแรงสูง + เติมผลการแก้ (D3)",
         detail=("อ่าน test/PLAN-REVIEW.md · แก้ test/TEST-PLAN.md ตามข้อค้นพบความรุนแรงสูงทุกข้อ (และกลางเท่าที่สมเหตุผล) · เติมคอลัมน์ 'ผลการแก้' ของทุกข้อใน PLAN-REVIEW.md "
                 "(แก้แล้ว: แก้อะไรที่ TC/หัวข้อใด · ไม่แก้: เหตุผล) — ข้อสูงต้องมีผลการแก้ทุกข้อ · เพิ่มหัวข้อ 'สรุปการแก้' (จำนวนข้อแต่ละระดับ · แก้แล้ว/ไม่แก้) ท้าย PLAN-REVIEW.md "
                 "และหัวข้อ 'ประวัติการแก้' ท้าย TEST-PLAN.md · ยังคงเกณฑ์ D2 ครบ (≥ 30 TC · 19 ข้อขั้นต่ำ · Traceability · Exit Criteria · กลุ่ม A/B/C) · "
                 "ไฟล์ของบล็อกนี้: test/TEST-PLAN.md · test/PLAN-REVIEW.md (แก้ได้เฉพาะคอลัมน์ผลการแก้และหัวข้อสรุปการแก้ ห้ามแก้ข้อความของผู้ตรวจ)"),
         done="ทุกข้อรุนแรงสูงใน PLAN-REVIEW.md มีผลการแก้ · TEST-PLAN.md ยังผ่านเกณฑ์ D2 ครบ",
         output="test/PLAN-REVIEW.md"),
    dict(id="T05", acc="cyolo", deps=["T04"], diff=3, title="โครง Playwright + ตัวช่วย + เครื่องมือ GIF (D4)",
         detail=("สร้าง test/e2e/: package.json (@playwright/test 1.65.0 · ห้าม commit node_modules) · playwright.config.ts (baseURL จาก env BASE_URL ค่าเริ่ม http://localhost:3430 · workers 1 และ fullyParallel false เพราะทุก TC reset ข้อมูลร่วมกัน · "
                 "viewport และ video size 960×540 · video 'on' · screenshot on · timeout 120 วินาที · outputDir test-results · reporter list + json ไปที่ test/e2e/results/results.json (เปลี่ยนได้ด้วย env RESULTS_JSON) · launchOptions.chromiumSandbox false) · "
                 "lib/: reset · dispatcher(paused) · login ผ่าน UI · ส่งชุดผ่าน UI และผ่าน API · รอให้ result-row ได้สถานะสุดท้าย · อ่านแอตทริบิวต์ data-* ของแถว · showEvidence(page, title, data) แสดงคำขอ/คำตอบของ TC แบบ API เป็นหน้า HTML ให้วิดีโอมีภาพ · "
                 "ใช้ภาพจาก test/fixtures/ (เรียก test/tools/make_images.py ใน globalSetup ถ้าไฟล์ไม่ครบ) · tools/to_gif.sh (ffmpeg: 10 fps · กว้าง 960 · palettegen/paletteuse · วิดีโอยาวเกิน 20 วินาทีให้เร่งด้วย setpts ให้ ≤ 19 วินาที · เกิน 3 MB ให้ลดสี/fps แล้วทำซ้ำ) · "
                 "tools/collect_gifs.py (อ่าน results.json หาวิดีโอของแต่ละ test ที่ชื่อขึ้นต้นด้วยรหัส TC- แล้วสร้าง evidence/gif/<รหัส>.gif · พิมพ์ตารางขนาด/ความยาว · ตรวจเพดาน 3 MB · 20 วินาที · รวม ≤ 90 MB) · "
                 "test/e2e/ASSIGNMENT.md: รายการรหัส TC ทุกข้อใน TEST-PLAN.md แยกกลุ่ม A/B/C (ตามคอลัมน์กลุ่ม) และไฟล์ spec ที่จะเขียน · specs/smoke.spec.ts 1 ข้อ (health 200 + login staff1 สำเร็จ · ชื่อ test ไม่ขึ้นต้นด้วย TC-) · "
                 "ไฟล์ของบล็อกนี้: test/e2e/package.json · playwright.config.ts · tsconfig.json · lib/ · tools/ · ASSIGNMENT.md · specs/smoke.spec.ts · .gitignore"),
         done="npx playwright test specs/smoke.spec.ts ผ่าน · tools/to_gif.sh แปลงวิดีโอ smoke เป็น GIF ≤ 3 MB ≤ 20 วินาที กว้าง 960 ได้ (ลบ GIF ทดลองทิ้ง) · ASSIGNMENT.md ครอบคลุมทุก TC",
         output="test/e2e/playwright.config.ts"),
    dict(id="T06", acc="cyolo", deps=["T05"], diff=3, title="สคริปต์ Playwright กลุ่ม A (กติกาสถานะ R1–R4 · G7 · SUM · MOCK · ANS)",
         detail=("เขียน test/e2e/specs/group-a-*.spec.ts ครบทุก TC กลุ่ม A ใน ASSIGNMENT.md · 1 test ต่อ 1 TC · ชื่อ test ขึ้นต้นด้วยรหัส TC ตรงกับ TEST-PLAN.md เช่น 'TC-R2-2 p35 → WARN' · "
                 "ทุก TC เริ่มด้วย reset · ส่งผ่านหน้าเว็บ (/submit แล้วดูผลที่ /results หรือหน้าชุด) เป็นหลัก · ตรวจผลจาก data-* ของ result-row ตามผลที่คาดใน TEST-PLAN.md เท่านั้น (ห้ามปรับผลที่คาดให้ตรงกับเว็บ) · "
                 "รันเฉพาะกลุ่มนี้จนสคริปต์ไม่มีข้อผิดของตัวเอง · TC ที่ไม่ผ่านเพราะเว็บให้ผลต่างจากที่คาด ให้คงไว้ไม่ผ่าน และบันทึกใน test/e2e/NOTES-A.md (รหัส · ผลที่คาด · ผลที่ได้ · คิดว่าเว็บผิด/แผนผิด/สคริปต์ผิด เพราะอะไร) · "
                 "ไฟล์ของบล็อกนี้: test/e2e/specs/group-a-*.spec.ts · test/e2e/NOTES-A.md (แก้ lib/ ได้เฉพาะเพิ่มฟังก์ชันใหม่)"),
         done="ทุก TC กลุ่ม A มี test ที่ชื่อขึ้นต้นด้วยรหัส · รันกลุ่ม A แล้วไม่มีข้อที่ล้มเพราะสคริปต์ · NOTES-A.md มีทุกข้อที่ไม่ผ่าน",
         output="test/e2e/NOTES-A.md"),
    dict(id="T07", acc="yolo", deps=["T06"], diff=3, title="สคริปต์ Playwright กลุ่ม B (ส่งชุด · คิว · Dispatcher · retry · 429 · telemetry)",
         detail=("เขียน test/e2e/specs/group-b-*.spec.ts ครบทุก TC กลุ่ม B ใน ASSIGNMENT.md · 1 test ต่อ 1 TC · ชื่อ test ขึ้นต้นด้วยรหัส TC · ทุก TC เริ่มด้วย reset · "
                 "ลำดับ G4 ทำแบบผู้สอน: หยุด Dispatcher → ส่งปกติ 10 และด่วน 5 + 5 → เปิด → ตรวจ data-seq · G6 หยุด Dispatcher ก่อนส่งให้ค้าง 200 (ใช้ API ส่งชุดได้เพื่อความเร็ว แต่ข้อที่ถูกปฏิเสธต้องเห็น submit-error ในหน้าเว็บ) แล้วตรวจ 429 + Retry-After · "
                 "TC แบบ API ใช้ showEvidence ให้วิดีโอมีภาพ · ตรวจตามผลที่คาดใน TEST-PLAN.md เท่านั้น · รันกลุ่มนี้จนสคริปต์ไม่มีข้อผิดของตัวเอง · ข้อที่ไม่ผ่านเพราะเว็บบันทึกใน test/e2e/NOTES-B.md (รหัส · ผลที่คาด · ผลที่ได้ · คิดว่าเว็บผิด/แผนผิด/สคริปต์ผิด เพราะอะไร) · "
                 "ไฟล์ของบล็อกนี้: test/e2e/specs/group-b-*.spec.ts · test/e2e/NOTES-B.md (แก้ lib/ ได้เฉพาะเพิ่มฟังก์ชันใหม่)"),
         done="ทุก TC กลุ่ม B มี test ที่ชื่อขึ้นต้นด้วยรหัส · รันกลุ่ม B แล้วไม่มีข้อที่ล้มเพราะสคริปต์ · NOTES-B.md มีทุกข้อที่ไม่ผ่าน",
         output="test/e2e/NOTES-B.md"),
    dict(id="T08", acc="cyolo", deps=["T07"], diff=3, title="สคริปต์ Playwright กลุ่ม C (login · สิทธิ์ · แก้ผล · รายงาน · CSV)",
         detail=("เขียน test/e2e/specs/group-c-*.spec.ts ครบทุก TC กลุ่ม C ใน ASSIGNMENT.md · 1 test ต่อ 1 TC · ชื่อ test ขึ้นต้นด้วยรหัส TC · ทุก TC เริ่มด้วย reset · "
                 "ตรวจ build-stamp · login ผิด · สิทธิ์ G12 (ถูกพากลับ /login หรือ 403) · แก้ผล G8 ผ่านกล่อง override · report-row data-* · ดาวน์โหลด CSV แล้วตรวจเนื้อหา · ตรวจตามผลที่คาดใน TEST-PLAN.md เท่านั้น · "
                 "รันกลุ่มนี้จนสคริปต์ไม่มีข้อผิดของตัวเอง · ข้อที่ไม่ผ่านเพราะเว็บบันทึกใน test/e2e/NOTES-C.md (รหัส · ผลที่คาด · ผลที่ได้ · คิดว่าเว็บผิด/แผนผิด/สคริปต์ผิด เพราะอะไร) · "
                 "ไฟล์ของบล็อกนี้: test/e2e/specs/group-c-*.spec.ts · test/e2e/NOTES-C.md (แก้ lib/ ได้เฉพาะเพิ่มฟังก์ชันใหม่)"),
         done="ทุก TC กลุ่ม C มี test ที่ชื่อขึ้นต้นด้วยรหัส · รันกลุ่ม C แล้วไม่มีข้อที่ล้มเพราะสคริปต์ · NOTES-C.md มีทุกข้อที่ไม่ผ่าน",
         output="test/e2e/NOTES-C.md"),
    dict(id="T09", acc="cyolo", deps=["T08"], diff=3, title="รันทุก TC + GIF รายข้อ + TEST-REPORT.md (D4)",
         detail=("ลบ test/e2e/test-results เก่า แล้วรันทุก spec ครั้งเดียวด้วย video (npx playwright test) เก็บ test/e2e/results/results.json และ log ที่ test/e2e/results/run.log · "
                 "ถ้ามีข้อที่ล้มเพราะสคริปต์ผิด ให้แก้สคริปต์แล้วรันทั้งชุดใหม่ (บันทึกว่าแก้อะไรใน TEST-REPORT.md) · สร้าง GIF ทุก TC ด้วย tools/collect_gifs.py → evidence/gif/TC-*.gif (ทุกไฟล์ ≤ 3 MB ≤ 20 วินาที กว้าง 960 · รวม ≤ 90 MB) · "
                 "เขียน test/TEST-REPORT.md: สภาพแวดล้อม (build-stamp ที่อ่านจากหน้าเว็บ · วันเวลา UTC · เวอร์ชัน Playwright) · สรุปจำนวน ผ่าน/ไม่ผ่าน/ทั้งหมด (ต้องตรงกับ results.json) · "
                 "ตารางรายข้อทุก TC ใน TEST-PLAN.md: รหัส · ชื่อ · ผล · เวลา · ลิงก์ GIF (../evidence/gif/TC-….gif) · ถ้าไม่ผ่านระบุสาเหตุ เว็บผิด / แผนผิด / สคริปต์ผิด พร้อมเหตุผล (ใช้ NOTES-A/B/C) · "
                 "ประเมิน Exit Criteria ทีละข้อด้วยตัวเลขจริง · รายการข้อบกพร่องที่พบ · ไฟล์ของบล็อกนี้: test/TEST-REPORT.md · test/e2e/results/ · evidence/gif/ · แก้ test/e2e/specs/ ได้เฉพาะข้อที่เป็นสคริปต์ผิด"),
         done="ทุก TC ใน TEST-PLAN.md มีผลใน TEST-REPORT.md และมี GIF ใน evidence/gif/ ตามเพดานขนาด · จำนวนในรายงานตรงกับ results.json · ทุกข้อที่ไม่ผ่านมีการจัดสาเหตุ",
         output="test/TEST-REPORT.md"),
    dict(id="T10", acc="yolo", deps=["T09"], diff=2, title="ล่าบั๊กกับเว็บ BUG_MODE=1 แบบไม่ดูเฉลย (D5)",
         detail=("เปิดโหมดบั๊กด้วยคำสั่งนี้เท่านั้น (ห้ามเปิดอ่านไฟล์ในโฟลเดอร์นั้น): cd /workspace/plans/stormeye/app && BUG_MODE=1 docker compose up -d --no-deps web · รอ /api/health = 200 · "
                 "รันชุดทดสอบเดิมทั้งชุดโดยไม่แก้สคริปต์ (RESULTS_JSON=" + W + "/test/evidence/bughunt/results-bugmode.json) เก็บ log ที่ test/evidence/bughunt/run-bugmode.log · "
                 "เทียบกับ test/e2e/results/results.json (โหมดปกติ) → รายการ TC ที่ผ่านในโหมดปกติแต่ไม่ผ่านในโหมดบั๊ก = จับได้ · เก็บ GIF ของ TC ที่จับได้ที่ test/evidence/bughunt/gif/ (≤ 3 MB ≤ 20 วินาที) และ compare.json · "
                 "เขียน test/BUG-HUNT.md ส่วน 'ผลแบบไม่ดูเฉลย': วิธีรัน · เวลา UTC · ตารางเทียบโหมดปกติกับโหมดบั๊ก · TC ที่จับได้ · อาการที่เห็น (ค่าที่คาด vs ค่าที่ได้) · สมมติฐานว่าเป็นบั๊กของกติกาใด · จำนวนบั๊กที่คาดว่าจับได้ (นับตามกติกาที่ต่างกัน) · "
                 "แล้วเว้นหัวข้อ 'เทียบกับ BUGS-SECRET.md' ไว้ว่าง (ผู้สอบเติมเองภายหลัง) · สุดท้ายคืนโหมดปกติ: cd /workspace/plans/stormeye/app && BUG_MODE=0 docker compose up -d --no-deps web · รอ health 200 และรัน specs/smoke.spec.ts ผ่าน · "
                 "ไฟล์ของบล็อกนี้: test/BUG-HUNT.md · test/evidence/bughunt/"),
         done="results-bugmode.json และ run-bugmode.log มีจริง · BUG-HUNT.md มีรายการ TC ที่จับได้ตรงกับ compare.json · เว็บกลับเป็น BUG_MODE=0 และ smoke ผ่าน",
         output="test/BUG-HUNT.md"),
]

nodes = []
for b in blocks:
    reads = "\n".join(f"- {W}/{x['output']} (ผลของ {x['id']}: {x['title']})" for x in blocks if x["id"] in b["deps"])
    p = HEAD + f"คุณรับผิดชอบบล็อก {b['id']} (1 ใน {len(blocks)} บล็อกของระยะ D): {b['title']}\nรายละเอียดงาน: {b['detail']}\nเกณฑ์เสร็จ: {b['done']}"
    if reads:
        p += "\nไฟล์ของบล็อกก่อนหน้าที่ต้องอ่านก่อนเริ่ม (อ่านเองจากไฟล์):\n" + reads
    p += TAIL
    nodes.append(dict(id=b["id"], depends_on=b["deps"], difficulty=b["diff"], cwd=W, timeout=2400, prompt=p, account=b["acc"]))

g = dict(goal="ระยะ D · Verification โหมดจำลองของ StormEye (โจทย์ 6 แทร็ก B)", defaults=dict(difficulty=1, timeout=2400), nodes=nodes)
json.dump(g, open(sys.argv[1], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
bl = [dict(id=b["id"], title=b["title"], skill=b["acc"], depends_on=b["deps"], output=b["output"], done=b["done"]) for b in blocks]
json.dump(bl, open(sys.argv[2], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(len(nodes), "nodes", sum(len(n["prompt"]) for n in nodes), "chars")
