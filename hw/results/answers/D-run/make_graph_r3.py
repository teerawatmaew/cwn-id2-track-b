import json, sys, os
here = os.path.dirname(os.path.abspath(__file__))
s = open(os.path.join(here, "d_graph_b2.py"), encoding="utf-8").read()
ns = {"__file__": os.path.join(here, "d_graph_b2.py")}
exec(s.split("\nblocks = [\n")[0], ns)
W, HEAD, TAIL, CTX = ns["W"], ns["HEAD"], ns["TAIL"], ns["CTX"]

CTX3 = CTX + ("บริบทรอบ 3: รอบ 2 (R01–R04) เสร็จแล้ว · ผลรอบ 2: 46/47 TC ผ่าน · ข้อที่ไม่ผ่านคือ TC-SUM-2 ซึ่ง TEST-REPORT.md จัดเป็นเว็บผิด แต่ข้อความ error คือ "
              "expect(received).toBeNull() · Received: undefined ที่ specs/group-a.spec.ts บรรทัด 169–170 แปลว่าเว็บไม่มีแอตทริบิวต์ data-p-pct/data-label บนแถว ERROR แล้ว (ตรงผลที่คาดในแผน) "
              "แต่สคริปต์ตรวจด้วย toBeNull ขณะที่ readRowData คืน undefined เมื่อไม่มีแอตทริบิวต์ = สคริปต์ผิด\n")

blocks = [
    dict(id="R05", acc="cyolo", deps=[], diff=3, title="แก้สคริปต์ TC-SUM-2 + รันชุดเต็ม 3 รอบใหม่ + ปรับ TEST-REPORT.md",
         detail=("แก้ assertion ของ TC-SUM-2 ใน specs/group-a.spec.ts ให้ตรวจว่า 'ไม่มีแอตทริบิวต์' อย่างถูกต้อง (เช่น getAttribute ได้ null หรือใช้ ค่า ?? null) และค้นหา assertion แบบเดียวกันใน specs อื่นแล้วแก้ให้สอดคล้อง (ห้ามเปลี่ยนผลที่คาดของแผน) · "
                 "ลบ test/e2e/test-results และ evidence/gif/*.gif · รันชุดเต็มด้วย video → test/e2e/results/results.json + run.log · สร้าง GIF ทุก TC ใหม่ (< 3,000,000 ไบต์ ≤ 20 วินาที กว้าง 960) · รันซ้ำอีก 2 รอบ → results/repeat-2.json · results/repeat-3.json · "
                 "ปรับ test/TEST-REPORT.md ทั้งไฟล์ให้ตรงผลใหม่: เพิ่มประวัติรอบ 3 (สคริปต์ TC-SUM-2 ผิด · แก้อะไร) · คงคอลัมน์ผลรอบ 1 และรอบ 2 แล้วเพิ่มผลรอบ 3 (รอบสุดท้าย) · TC-SUM-2 รอบ 2 จัดสาเหตุใหม่เป็น 'สคริปต์ผิด' พร้อมเหตุผล · "
                 "สรุปจำนวนตรงกับ results.json · Exit Criteria ด้วยตัวเลขใหม่ · ตารางข้อบกพร่องอัปเดตสถานะ · ตารางขนาด GIF · "
                 "ไฟล์ของบล็อกนี้: test/e2e/specs/ (แก้เฉพาะ assertion ที่ผิด) · test/TEST-REPORT.md · test/e2e/results/ · evidence/gif/"),
         done="TC-SUM-2 ผ่านถ้าเว็บตรงผลที่คาด · results.json repeat-2.json repeat-3.json ใหม่ · TEST-REPORT.md ตัวเลขตรงกับ results.json · GIF ครบทุก TC ใต้เพดาน",
         output="test/TEST-REPORT.md"),
    dict(id="R06", acc="yolo", deps=["R05"], diff=2, title="ล่าบั๊ก BUG_MODE=1 รอบ 3 กับสคริปต์ที่แก้แล้ว (D5)",
         detail=("ย้ายผลล่าบั๊กรอบ 2 (test/evidence/bughunt/) ไป test/evidence/round2/bughunt/ และ test/BUG-HUNT.md ไป test/evidence/round2/BUG-HUNT-round2.md · "
                 "เปิดโหมดบั๊กด้วยคำสั่งนี้เท่านั้น (ห้ามเปิดอ่านไฟล์ในโฟลเดอร์นั้น): cd /workspace/plans/stormeye/app && BUG_MODE=1 docker compose up -d --no-deps web · รอ /api/health = 200 · "
                 "รันชุดเต็มโดยไม่แก้สคริปต์ (RESULTS_JSON=" + W + "/test/evidence/bughunt/results-bugmode.json) log test/evidence/bughunt/run-bugmode.log · เทียบกับ test/e2e/results/results.json → compare.json · GIF ของ TC ที่จับได้ที่ test/evidence/bughunt/gif/ (< 3,000,000 ไบต์ ≤ 20 วินาที) · "
                 "เขียน test/BUG-HUNT.md ใหม่ ส่วน 'ผลแบบไม่ดูเฉลย' (วิธีรัน · เวลา UTC · ตารางเทียบ · TC ที่จับได้ · อาการ · สมมติฐานกติกา · จำนวนบั๊กที่คาดว่าจับได้ · เทียบรอบ 1 และรอบ 2) · เว้นหัวข้อ 'เทียบกับ BUGS-SECRET.md' ไว้ว่าง · "
                 "คืนโหมดปกติ: cd /workspace/plans/stormeye/app && BUG_MODE=0 docker compose up -d --no-deps web · รอ health 200 · รัน smoke ด้วย RESULTS_JSON=" + W + "/test/evidence/bughunt/results-smoke-after-restore.json · "
                 "ไฟล์ของบล็อกนี้: test/BUG-HUNT.md · test/evidence/bughunt/ · test/evidence/round2/"),
         done="results-bugmode.json และ run-bugmode.log ใหม่ · BUG-HUNT.md ตรงกับ compare.json · results.json ของ R05 ไม่ถูกเขียนทับ · เว็บกลับ BUG_MODE=0 และ smoke ผ่าน",
         output="test/BUG-HUNT.md"),
]

nodes = []
for b in blocks:
    reads = "\n".join(f"- {W}/{x['output']} (ผลของ {x['id']}: {x['title']})" for x in blocks if x["id"] in b["deps"])
    p = HEAD + CTX3 + f"คุณรับผิดชอบบล็อก {b['id']} (ระยะ D รอบ 3): {b['title']}\nรายละเอียดงาน: {b['detail']}\nเกณฑ์เสร็จ: {b['done']}"
    if reads:
        p += "\nไฟล์ของบล็อกก่อนหน้าที่ต้องอ่านก่อนเริ่ม (อ่านเองจากไฟล์):\n" + reads
    p += TAIL
    nodes.append(dict(id=b["id"], depends_on=b["deps"], difficulty=b["diff"], cwd=W, timeout=3000, prompt=p, account=b["acc"]))
json.dump(dict(goal="ระยะ D รอบ 3 · StormEye", defaults=dict(difficulty=1, timeout=3000), nodes=nodes),
          open(sys.argv[1], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(len(nodes), "nodes")
