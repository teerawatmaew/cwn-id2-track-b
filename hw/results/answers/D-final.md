# ระยะ D รอบ 2–3 และสรุประยะ D · คำตอบของ AI

เวลา: 2026-12-12T11:14:08Z · ไฟล์หลัก: [test/](../../test/) · [evidence/gif/](../../evidence/gif/) · บันทึกทีม: [D-run/agent-team/](D-run/agent-team/)

## รอบที่รัน

| รอบ | run id | บล็อก (บัญชี · วินาที) | ผล |
|---|---|---|---|
| 1 | `stormeye-test-20261212-022517` | T01–T10 (ดู [D-round1.md](D-round1.md)) | ok 10/10 · ผ่าน 41/45 · พบเว็บผิด 4 ข้อ → แก้เว็บ |
| 2 | `stormeye-test2-20261212-040910` | R01 yolo1 51 · R02 cyolo2 233 · R03 cyolo2 1,524 · R04 yolo1 462 | ok 4/4 · เพิ่ม TC-FR16-1/2 · ผ่าน 46/47 (TC-SUM-2 ล้ม) |
| 3 | `stormeye-test3-20261212-061542` | R05 cyolo2 1,499 · R06 yolo1 513 | ok 2/2 · ผ่าน 47/47 ทั้ง 3 การรัน |

- ตรวจผลรอบ 2 เอง: TC-SUM-2 ล้มเพราะสคริปต์เทียบ `toBeNull()` แต่ได้ `undefined` (เว็บไม่ส่งแอตทริบิวต์ ซึ่งถูกตามที่คาด) ทีมจัดเป็น "เว็บผิด" ไม่ถูก → สั่งรอบ 3 แก้ assertion · รันซ้ำ · แก้รายงานให้จัดเป็น "สคริปต์ผิด"

## ผลสุดท้ายเทียบเกณฑ์ D

| เกณฑ์ | ผล | ไฟล์ |
|---|---|---|
| D1 Charter ≥ 4 · บันทึกสำรวจครบทุกใบ | 5 Charter (CH-1…CH-5) · EXPLORATION ครบ 5 ใบ | [CHARTERS.md](../../test/CHARTERS.md) · [EXPLORATION.md](../../test/EXPLORATION.md) |
| D2 TC ≥ 30 · TC ขั้นต่ำครบ · ทุก FR/BR มี TC · Exit Criteria ตัวเลข | 47 TC · ขั้นต่ำ 19/19 · FR-01–18 และ G1–G12 R1–R4 มี TC ทุกข้อ · Exit Criteria 7 ข้อ | [TEST-PLAN.md](../../test/TEST-PLAN.md) |
| D3 ตรวจไขว้ต่างค่าย | ผู้ตรวจ cyolo2 · Codex CLI · OpenAI / ผู้เขียน yolo1 · Claude Code · Anthropic · สูง 1 กลาง 1 ต่ำ 1 แก้ครบ | [PLAN-REVIEW.md](../../test/PLAN-REVIEW.md) · ledger รอบ 1 |
| D4 ผลรายข้อ + GIF ทุก TC | 47/47 ผ่าน × 3 การรัน · GIF 47 ไฟล์ 960 px 10 fps · ใหญ่สุด 2,967,365 ไบต์ · ยาวสุด 19.7 วินาที · รวม 45,211,908 ไบต์ · ข้อที่เคยล้มจัดสาเหตุครบ | [TEST-REPORT.md](../../test/TEST-REPORT.md) · [results.json](../../test/e2e/results/results.json) |
| D5 ล่าบั๊ก | ไม่ดูเฉลย: 4 TC ล้มในโหมดบั๊ก (TC-R2-2 · TC-R3-2 · TC-PRI-3 · TC-G4-1) · เทียบเฉลย: **จับได้ 3 จาก 3** | [BUG-HUNT.md](../../test/BUG-HUNT.md) · [evidence/bughunt/](../../test/evidence/bughunt/) |

## ลำดับ commit

1. `d08e20a` ผลแบบไม่ดูเฉลย (ก่อนเปิด BUGS-SECRET)
2. commit ถัดไป: เติมส่วน "เทียบกับ BUGS-SECRET.md" ใน BUG-HUNT.md + บันทึกนี้

## หมายเหตุ

- ไม่เก็บไฟล์ทดสอบขนาด 5 MB 3 ไฟล์ (`fixtures/p10_size52428*.png`) สร้างใหม่ได้ด้วย `python3 tools/make_images.py`
- สแกนแล้วไม่มีอีเมล คีย์ `.env` หรือ storage state ใน `test/`
- เว็บกลับเป็น BUG_MODE=0 · health 200
