import json, sys, importlib.util
spec = importlib.util.spec_from_file_location("g1", __file__.replace("d_graph_b2.py", "d_graph_b.py"))
# reuse HEAD/TAIL/W from round 1 without running its main body
src = open(spec.origin, encoding="utf-8").read().split("blocks = [")[0]
ns = {}
exec(src, ns)
W, HEAD, TAIL = ns["W"], ns["HEAD"], ns["TAIL"]

CTX = ("บริบทรอบ 2: รอบ 1 (T01–T10) เสร็จแล้ว ผลรอบ 1 เก็บไว้ที่ test/evidence/round1/ (TEST-REPORT-round1.md · NOTES-A/B/C · run-round1.log · bughunt/ · BUG-HUNT-round1.md) ห้ามแก้หรือลบโฟลเดอร์นี้ · "
       "หลังรอบ 1 ผู้พัฒนาแก้เว็บตามข้อบกพร่องที่พบ 4 ข้อ (TC-SUM-2 · TC-G5-1 · TC-RES-1 · TC-G8-1): หน้า /results มีคอลัมน์ label (data-testid=result-label) · แถวที่ไม่มีคำตอบไม่มีแอตทริบิวต์ data-p-pct/data-label · "
       "ผลตอบรับของ POST /api/items/<id>/override มี edited_by และ edited_at · เว็บ build ใหม่แล้ว (BUG_MODE=0) · "
       "ชุดเทรนของระบบ (ai/train/ ไม่ใช่ซอร์สของเว็บ) คัดลอกไว้ให้ทดสอบแบบรันคำสั่งที่ " + W + "/sut/app/ai/train/ (ใช้เฉพาะคำสั่ง --help · --dry-run · --self-test ห้ามแก้ไฟล์ในนั้น)\n")

blocks = [
    dict(id="R01", acc="yolo", deps=[], diff=2, title="เพิ่ม TC ของ FR-16 ให้ Traceability ครบ (D2c)",
         detail=("ผู้เขียน Test Plan (yolo1 · Claude) ปรับ test/TEST-PLAN.md: เกณฑ์ D2c ต้องให้ทุก FR มี TC ≥ 1 ข้อ แต่รอบ 1 แก้ PR-1 โดยตั้ง FR-16 เป็น 'ไม่มี TC' จึงต้องเพิ่ม TC ที่ทดสอบ FR-16 ได้ในโหมดจำลอง · "
                 "เพิ่ม TC-FR16-1 (ระดับ Should · ชนิด CLI · กลุ่ม D): รัน cd " + W + "/sut/app && NONCE=dryrun0000000000 python3 ai/train/train_lora.py --dry-run --limit 8 --output <โฟลเดอร์ชั่วคราว> → คาดว่าออกด้วยรหัส 0 · มี train-log.csv val-log.csv train-config.json (มี lora_rank epoch batch_size learning_rate image_size) curves.png model-card.json weights/ · ตัวตัดเวลาหยุดก่อนงบ 60 นาที (stopped_by_guard=True) · "
                 "และ TC-FR16-2 (Should · CLI · กลุ่ม D): python3 ai/train/eval_val.py --self-test → recall 0.800 · precision 0.667 · f1 0.727 ตามตัวอย่างในโจทย์ (TP4 FN1 FP2 TN3) · อ่าน --help ของสคริปต์ได้เพื่อเขียนขั้นตอน · "
                 "แก้ Traceability แถว FR-16 ให้ชี้ TC-FR16-1 · TC-FR16-2 (ส่วนที่ต้องใช้ GPU/ข้อมูลจริงยังอยู่ในระยะ M) · ปรับจำนวน TC และตัวเลข Exit Criteria ที่ขึ้นกับจำนวน TC ให้ตรง · เพิ่มแถวใน 'ประวัติการแก้' · "
                 "ใน test/PLAN-REVIEW.md เติมท้ายช่องผลการแก้ของ PR-1 ว่า 'แก้รอบ 2: เพิ่ม TC-FR16-1 · TC-FR16-2 ตามข้อเสนอทางเลือกที่ 2 ของผู้ตรวจ' และปรับหัวข้อสรุปการแก้ (ห้ามแก้ข้อความของผู้ตรวจ) · "
                 "ไฟล์ของบล็อกนี้: test/TEST-PLAN.md · test/PLAN-REVIEW.md"),
         done="TEST-PLAN.md มี TC-FR16-1 และ TC-FR16-2 · Traceability ทุก FR-01…FR-18 และทุก BR มี TC ≥ 1 · Exit Criteria ตัวเลขตรงกับจำนวน TC ใหม่ · PLAN-REVIEW.md PR-1 มีผลการแก้รอบ 2",
         output="test/TEST-PLAN.md"),
    dict(id="R02", acc="cyolo", deps=["R01"], diff=3, title="สคริปต์ TC-FR16-* + แก้เครื่องมือ GIF และไฟล์ผล",
         detail=("เขียน test/e2e/specs/group-d-train.spec.ts: 1 test ต่อ 1 TC (ชื่อขึ้นต้น TC-FR16-1 · TC-FR16-2) รันคำสั่งตาม TEST-PLAN.md ด้วย child_process ตรวจผลตามผลที่คาด และใช้ showEvidence แสดงคำสั่ง · stdout ท้าย ๆ · รายการไฟล์ที่ได้ ให้วิดีโอมีภาพ · "
                 "แก้ tools/to_gif.sh และ tools/collect_gifs.py ให้ทุก GIF < 3,000,000 ไบต์ (รอบ 1 มีไฟล์ 3,037,736 ไบต์) โดยลดสีหรือ fps ทีละขั้นจนผ่าน · "
                 "กันไฟล์ผลถูกเขียนทับ: การรันที่ไม่ใช่ชุดเต็มต้องตั้ง RESULTS_JSON เป็นไฟล์อื่นเสมอ (เขียนไว้ใน test/e2e/README.md สั้น ๆ: วิธีรันชุดเต็ม · รันกลุ่มเดียว · สร้าง GIF · โหมดบั๊ก) · "
                 "อัปเดต ASSIGNMENT.md ให้มีกลุ่ม D · รัน group-d แล้วผ่าน (RESULTS_JSON=results/group-d.json) · "
                 "ไฟล์ของบล็อกนี้: test/e2e/specs/group-d-train.spec.ts · test/e2e/tools/ · test/e2e/README.md · test/e2e/ASSIGNMENT.md · test/e2e/lib/ (เพิ่มฟังก์ชันได้)"),
         done="group-d ผ่าน 2/2 · to_gif.sh ให้ GIF < 3,000,000 ไบต์ ≤ 20 วินาที กว้าง 960 · README.md อธิบายการรันไม่ให้เขียนทับ results.json",
         output="test/e2e/specs/group-d-train.spec.ts"),
    dict(id="R03", acc="cyolo", deps=["R02"], diff=3, title="รันทุก TC 3 รอบ (E7) + GIF + TEST-REPORT.md รอบ 2 (D4)",
         detail=("ลบ test/e2e/test-results และ evidence/gif/*.gif เก่า · รันชุดเต็มรอบที่ 1 ด้วย video (ผลไป test/e2e/results/results.json · log test/e2e/results/run.log) · สร้าง GIF ทุก TC ใหม่จากรอบนี้ → evidence/gif/TC-*.gif · "
                 "รันชุดเต็มซ้ำอีก 2 รอบโดยไม่แก้อะไร (RESULTS_JSON=results/repeat-2.json และ results/repeat-3.json · ปิด video ได้) เพื่อประเมิน E7 · ถ้ามีข้อที่ล้มเพราะสคริปต์ผิด ให้แก้แล้วเริ่มรันทั้ง 3 รอบใหม่ และบันทึกว่าแก้อะไร · "
                 "เขียน test/TEST-REPORT.md ใหม่ทั้งไฟล์: สภาพแวดล้อม (build-stamp อ่านจากหน้าเว็บ · เวลา UTC · Playwright) · ประวัติรอบ: รอบ 1 (อ้าง evidence/round1/TEST-REPORT-round1.md: 41/45 ผ่าน · 4 ข้อเว็บผิด) → ผู้พัฒนาแก้เว็บ → รอบ 2 · "
                 "สรุปจำนวน ผ่าน/ไม่ผ่าน/ทั้งหมด ของรอบสุดท้าย (ตรงกับ results.json) และของ repeat-2/3 · ตารางรายข้อทุก TC ใน TEST-PLAN.md: รหัส · ชื่อ · ผลรอบ 1 · ผลรอบ 2 · เวลา · ลิงก์ GIF · ถ้าไม่ผ่านจัดสาเหตุ เว็บผิด / แผนผิด / สคริปต์ผิด พร้อมเหตุผล · "
                 "ตรวจซ้ำ 4 ข้อที่แก้เว็บ (เดิมไม่ผ่าน → ตอนนี้) · ประเมิน Exit Criteria ทีละข้อด้วยตัวเลขจริง · รายการข้อบกพร่อง (สถานะ แก้แล้ว/ยังเปิด) · ตารางขนาด GIF (ใหญ่สุด · รวม) · "
                 "ไฟล์ของบล็อกนี้: test/TEST-REPORT.md · test/e2e/results/ · evidence/gif/ · แก้ test/e2e/specs/ ได้เฉพาะข้อที่เป็นสคริปต์ผิด"),
         done="ทุก TC ใน TEST-PLAN.md มีผลใน TEST-REPORT.md และมี GIF < 3,000,000 ไบต์ ≤ 20 วินาที · จำนวนในรายงานตรงกับ results.json · มี repeat-2.json repeat-3.json · ทุกข้อที่ไม่ผ่านมีการจัดสาเหตุ",
         output="test/TEST-REPORT.md"),
    dict(id="R04", acc="yolo", deps=["R03"], diff=2, title="ล่าบั๊กกับเว็บ BUG_MODE=1 รอบ 2 แบบไม่ดูเฉลย (D5)",
         detail=("เปิดโหมดบั๊กด้วยคำสั่งนี้เท่านั้น (ห้ามเปิดอ่านไฟล์ในโฟลเดอร์นั้น): cd /workspace/plans/stormeye/app && BUG_MODE=1 docker compose up -d --no-deps web · รอ /api/health = 200 · "
                 "รันชุดเต็มเดิมโดยไม่แก้สคริปต์ (RESULTS_JSON=" + W + "/test/evidence/bughunt/results-bugmode.json) log ที่ test/evidence/bughunt/run-bugmode.log · "
                 "เทียบกับ test/e2e/results/results.json (โหมดปกติรอบ 2) → compare.json (ทุก TC: ผลโหมดปกติ · ผลโหมดบั๊ก · จับได้หรือไม่) · TC ที่ผ่านในโหมดปกติแต่ไม่ผ่านในโหมดบั๊ก = จับได้ · GIF ของ TC ที่จับได้ที่ test/evidence/bughunt/gif/ (< 3,000,000 ไบต์ ≤ 20 วินาที) · "
                 "เขียน test/BUG-HUNT.md ใหม่ ส่วน 'ผลแบบไม่ดูเฉลย': วิธีรัน · เวลา UTC · ตารางเทียบ · TC ที่จับได้ · อาการ (ค่าที่คาด vs ค่าที่ได้) · สมมติฐานว่าเป็นบั๊กของกติกาใด · จำนวนบั๊กที่คาดว่าจับได้ (นับตามกติกาที่ต่างกัน) · เทียบกับรอบ 1 (evidence/round1/BUG-HUNT-round1.md) · "
                 "เว้นหัวข้อ 'เทียบกับ BUGS-SECRET.md' ไว้ว่าง (ผู้สอบเติมเองภายหลัง) · สุดท้ายคืนโหมดปกติ: cd /workspace/plans/stormeye/app && BUG_MODE=0 docker compose up -d --no-deps web · รอ health 200 · รัน specs/smoke.spec.ts ด้วย RESULTS_JSON=" + W + "/test/evidence/bughunt/results-smoke-after-restore.json (ห้ามเขียนทับ test/e2e/results/results.json) · "
                 "ไฟล์ของบล็อกนี้: test/BUG-HUNT.md · test/evidence/bughunt/"),
         done="results-bugmode.json และ run-bugmode.log มีจริง · BUG-HUNT.md มี TC ที่จับได้ตรงกับ compare.json · test/e2e/results/results.json ยังเป็นผลชุดเต็มของ R03 · เว็บกลับเป็น BUG_MODE=0 และ smoke ผ่าน",
         output="test/BUG-HUNT.md"),
]

nodes = []
for b in blocks:
    reads = "\n".join(f"- {W}/{x['output']} (ผลของ {x['id']}: {x['title']})" for x in blocks if x["id"] in b["deps"])
    p = HEAD + CTX + f"คุณรับผิดชอบบล็อก {b['id']} (1 ใน {len(blocks)} บล็อกของระยะ D รอบ 2): {b['title']}\nรายละเอียดงาน: {b['detail']}\nเกณฑ์เสร็จ: {b['done']}"
    if reads:
        p += "\nไฟล์ของบล็อกก่อนหน้าที่ต้องอ่านก่อนเริ่ม (อ่านเองจากไฟล์):\n" + reads
    p += TAIL
    nodes.append(dict(id=b["id"], depends_on=b["deps"], difficulty=b["diff"], cwd=W, timeout=3000, prompt=p, account=b["acc"]))

g = dict(goal="ระยะ D รอบ 2 · StormEye (โจทย์ 6 แทร็ก B)", defaults=dict(difficulty=1, timeout=3000), nodes=nodes)
json.dump(g, open(sys.argv[1], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
bl = [dict(id=b["id"], title=b["title"], skill=b["acc"], depends_on=b["deps"], output=b["output"], done=b["done"]) for b in blocks]
json.dump(bl, open(sys.argv[2], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(len(nodes), "nodes")
