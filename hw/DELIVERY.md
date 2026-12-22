# DELIVERY · StormEye (ข้อ 6 · แทร็ก B)

> **สถานะเอกสาร: ฉบับส่งมอบ (2026-12-22)** · ครบทุกระยะ A · B · D · M · C · E · ผลบน GPU จากเครื่องเช่าจริง (instance `67097936` · 2× RTX 3090 · 21 ธ.ค. 2569) · tag `hw-final`

## 1. สรุปผู้บริหาร

- **เว็บโหมดจำลองพร้อมส่งมอบ:** ทดสอบอัตโนมัติด้วย Playwright 47 Test Case ผ่านครบ 47/47 และรันซ้ำอีก 2 รอบก็ผ่านครบ · ผ่านเกณฑ์ออก (Exit Criteria) ของแผนทดสอบทุกข้อ · มี GIF ทุก Test Case
- **ชุดทดสอบจับบั๊กที่ฝังไว้ได้ครบ:** เปิดโหมดบั๊กแล้วชุดทดสอบเดิมจับได้ 3 จาก 3 บั๊ก (R2 (ภาพก้ำกึ่งที่ 35% พอดี) · R3 (เมฆ 60% พอดี) · G4 (ลำดับด่วน 4 : 1)) โดยบันทึกผลก่อนเปิดเฉลย
- **ข้อบกพร่องที่พบระหว่างทดสอบแก้ครบแล้ว:** 6 เรื่อง (หัวข้อ 4) · ไม่มีข้อบกพร่องค้าง
- **ส่วน GPU ทำครบบนเครื่องเช่าจริง:** เทรน Qwen3-VL-2B + LoRA 14.7 นาที · `f1_damaged` บน validation **0.990** (Baseline 0.702 · เป้า ≥ 0.820 ผ่าน) · ระบบ 2 GPU ผ่าน NGINX รับได้ **128 ผู้ใช้พร้อมกัน** ตาม SLO · Failover หยุด GPU 1 กลางโหลด 64 ผู้ใช้ `pass` · ผลทุกไฟล์ใน `results/` ตรงกับ heartbeat (sha256) · ค่าใช้จ่ายรวม **$0.569**

## 2. สถานะตามระยะ

| ระยะ | สถานะ | หลักฐาน |
|---|---|---|
| A · Requirement และ Design | เสร็จ | [docs/](docs/) |
| B · Planning และ Build (ทีม AI หลายบัญชี) | เสร็จ | [plan/](plan/) · [agent-team/](agent-team/) · [app/](app/) |
| M · เทรนโมเดล | เสร็จ (LoRA 2 epoch · เลือก epoch 2) | [results/train/](results/train/) · Release `hw-final` (`adapter.tar.gz`) |
| C · Deploy และวัดผลบน GPU | เสร็จ (C1 E2E · ชุดวัดผลลับ · ความจุ 3 แบบ · Failover) | [results/quality/](results/quality/) · [results/serving/](results/serving/) · [results/deploy/E2E.md](results/deploy/E2E.md) · `evidence/gif/gpu-*.gif` |
| D · Verification (โหมดจำลอง) | เสร็จ (3 รอบ) | [test/](test/) · [evidence/gif/](evidence/gif/) |
| E · ปิดงาน | เสร็จ (ลบเครื่อง · วิดีโอย้อนตรวจ · บิล · ตรวจตัวเองก่อนส่ง · ไฟล์นี้) | [results/cost.md](results/cost.md) · branch `evidence-live` · [selfcheck.txt](results/answers/E-run/selfcheck.txt) |

## 3. ตาราง User Story → Requirement → Test Case → ผล

User Story 20 เรื่อง (Must 19) · Requirement จาก [REQUIREMENTS.md หัวข้อ 4](docs/REQUIREMENTS.md) · Test Case จากตาราง Traceability ใน [TEST-PLAN.md](test/TEST-PLAN.md) · ผลจาก [results.json](test/e2e/results/results.json) · [repeat-2.json](test/e2e/results/repeat-2.json) · [repeat-3.json](test/e2e/results/repeat-3.json) (สร้างตารางด้วยสคริปต์ [make_trace.py](results/answers/E-run/make_trace.py))

| User Story | ระดับ | Requirement (FR · BR · NFR) | Test Case (โหมดจำลอง) | ผล (รอบหลัก + รันซ้ำ 2 รอบ) | ผลบน GPU (ระยะ M/C · เครื่องเช่าจริง) |
|---|---|---|---|---|---|
| US-01 เข้าสู่ระบบ | Must | FR-01 FR-12 · G12 · NFR-05 | TC-SUM-1 · TC-LOGIN-1 · TC-LOGIN-2 · TC-RES-1 · TC-G12-1 · TC-G12-2 · TC-G12-3 | ผ่าน 7/7 ทั้ง 3 การรัน | — |
| US-02 ส่งชุด 1–30 | Must | FR-02 FR-03 · G1 · NFR-04 | TC-G1-1 | ผ่าน 1/1 ทั้ง 3 การรัน | — |
| US-03 ชนิด/ขนาดไฟล์ | Must | FR-02 · G2 · NFR-05 | TC-G2-1 · TC-G2-2 | ผ่าน 2/2 ทั้ง 3 การรัน | — |
| US-04 ด่วน ≤ 5 | Must | FR-02 FR-03 · G3 · NFR-06 | TC-G3-1 · TC-G6-1 | ผ่าน 2/2 ทั้ง 3 การรัน | — |
| US-05 ด่วนก่อน 4 : 1 | Must | FR-03 FR-04 · G4 · NFR-06 | TC-G4-1 · TC-G5-1 · TC-TEL-1 | ผ่าน 3/3 ทั้ง 3 การรัน | — |
| US-06 คิวเต็ม 429 | Must | FR-02 FR-03 · G6 · NFR-06 | TC-G6-1 · TC-G6-2 | ผ่าน 2/2 ทั้ง 3 การรัน | — |
| US-07 label + summary_th | Must | FR-04 FR-05 FR-07 FR-16 · G5 · NFR-02 | TC-MOCK-1 · TC-SUM-2 · TC-ANS-1 · TC-G4-1 · TC-G5-1 · TC-TEL-1 · TC-RES-1 · TC-G10-2 · TC-G12-1 · TC-FR16-1 · TC-FR16-2 | ผ่าน 11/11 ทั้ง 3 การรัน | เทรนแล้ว · ชุดวัดผลลับ 200/200 ผ่าน NGINX · C1 ส่ง 10 รายการผ่านเว็บโหมด GPU ครบ ([E2E.md](results/deploy/E2E.md)) |
| US-08 p_pct → ระดับ | Must | FR-05 FR-06 · R1, G7 · NFR-02 | TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-R1-5 · TC-R1-6 · TC-PRI-1 · TC-PRI-2 · TC-SUM-1 · TC-MOCK-1 · TC-R1-7 · TC-PRI-3 · TC-ANS-1 · TC-G5-1 | ผ่าน 14/14 ทั้ง 3 การรัน | validation `f1_damaged` 0.990 (Baseline 0.702) · precision 1.000 · recall 0.980 |
| US-09 ก้ำกึ่ง 35–65 | Must | FR-06 · R2 · NFR-08 | TC-R1-1 · TC-R2-1 · TC-R2-2 · TC-R2-3 · TC-R1-7 · TC-PRI-3 | ผ่าน 6/6 ทั้ง 3 การรัน | — |
| US-10 เมฆบัง | Must | FR-03 FR-06 · R3, G7 · NFR-08 | TC-R3-1 · TC-R3-2 · TC-R3-3 · TC-PRI-1 · TC-PRI-2 · TC-R3-4 · TC-PRI-3 | ผ่าน 7/7 ทั้ง 3 การรัน | — |
| US-11 ภาพเล็กเกิน | Must | FR-03 FR-06 · R4, G7 · NFR-08 | TC-R4-1 · TC-R4-2 · TC-R4-3 · TC-PRI-1 · TC-PRI-2 · TC-R4-4 · TC-PRI-3 | ผ่าน 7/7 ทั้ง 3 การรัน | — |
| US-12 สรุปของชุด | Must | FR-08 · G12 · NFR-08 | TC-SUM-1 · TC-SUM-2 · TC-LOGIN-1 · TC-LOGIN-2 · TC-RES-1 · TC-G12-1 · TC-G12-2 · TC-G12-3 | ผ่าน 8/8 ทั้ง 3 การรัน | — |
| US-13 ดูผลตามสิทธิ์ | Must | FR-07 FR-12 · G12 · NFR-05 | TC-SUM-1 · TC-ANS-1 · TC-LOGIN-1 · TC-LOGIN-2 · TC-RES-1 · TC-G10-2 · TC-G12-1 · TC-G12-2 · TC-G12-3 | ผ่าน 9/9 ทั้ง 3 การรัน | — |
| US-14 แก้ผล | Must | FR-09 FR-12 · G8, G12 · NFR-06 | TC-LOGIN-2 · TC-G8-1 · TC-G9-1 · TC-G10-2 · TC-G12-1 · TC-G12-2 · TC-G12-3 | ผ่าน 7/7 ทั้ง 3 การรัน | — |
| US-15 รายงานรายวัน | Must | FR-10 · G9, G12 · NFR-06 | TC-G8-1 · TC-G9-1 · TC-G10-1 · TC-G10-2 · TC-G11-1 · TC-G12-3 | ผ่าน 6/6 ทั้ง 3 การรัน | — |
| US-16 สีแดง + CSV | Must | FR-10 · G10, G11 · NFR-08 | TC-G9-1 · TC-G10-1 · TC-G10-2 · TC-G11-1 · TC-G12-3 | ผ่าน 5/5 ทั้ง 3 การรัน | — |
| US-17 `/telemetry` | Must | FR-11 FR-12 · G12 · NFR-03 | TC-SUM-1 · TC-G6-1 · TC-TEL-1 · TC-LOGIN-1 · TC-LOGIN-2 · TC-RES-1 · TC-G12-1 · TC-G12-2 · TC-G12-3 | ผ่าน 9/9 ทั้ง 3 การรัน | `gpu-failover.gif`: GPU 1 เป็น `down` ที่ t+32.3 วินาที · GPU 0 รับงานต่อ |
| US-18 2 GPU + ลองซ้ำ + key | Must | FR-04 FR-14 FR-17 · G5 · NFR-03 NFR-05 | TC-MOCK-1 · TC-SUM-2 · TC-ANS-1 · TC-G4-1 · TC-G5-1 · TC-TEL-1 · TC-LOGIN-2 | ผ่าน 7/7 ทั้ง 3 การรัน | c3 2 GPU · Failover 64 ผู้ใช้ · error [30,40) 23 (สตรีมที่ค้างบน GPU 1) · [40,90) 0 · `pass` true |
| US-19 สตรีมเร็ว | Should | FR-17 · — · NFR-01 | TC-TEL-1 | ผ่าน 1/1 ทั้ง 3 การรัน | c3 ความจุ 128 ผู้ใช้ · TTFT p95 840 ms · speed p5 19.7 token/s · error 0% · **ผ่าน** |
| US-20 ความแม่น | Must | FR-16 FR-17 FR-18 · R1, R2 · NFR-02 NFR-07 | TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-R1-5 · TC-R1-6 · TC-R2-1 · TC-R2-2 · TC-R2-3 · TC-PRI-1 · TC-PRI-2 · TC-SUM-1 · TC-MOCK-1 · TC-R1-7 · TC-PRI-3 · TC-TEL-1 · TC-FR16-1 · TC-FR16-2 | ผ่าน 18/18 ทั้ง 3 การรัน | `f1_damaged` 0.990 ≥ 0.820 · ดีกว่า Baseline +0.288 (≥ 0.050) · **ผ่าน** (validation) |

หมายเหตุ: Test Case ของเรื่องที่ต้องใช้ GPU ตรวจส่วนที่รันได้ในโหมดจำลอง (กติกาสถานะ · ตัวคำนวณตัวชี้วัด · สคริปต์ยิงโหลด) · ผลบนเครื่องจริงอยู่ในคอลัมน์สุดท้ายและหัวข้อ 6

## 4. ข้อบกพร่องที่พบและการแก้

| ช่วง | อาการ | สาเหตุ | การแก้ |
|---|---|---|---|
| รอบ 1 | หน้า `/results` ไม่แสดง label (TC-RES-1) | ขาดคอลัมน์ตาม FR-07 | เพิ่มคอลัมน์ label |
| รอบ 1 | แถว ERROR มีแอตทริบิวต์ค่าว่าง (TC-SUM-2 · TC-G5-1) | ส่งค่าว่างแทนการไม่ใส่แอตทริบิวต์ | ไม่ใส่แอตทริบิวต์เมื่อไม่มีคำตอบ |
| รอบ 1 | ผลการแก้ผลไม่บอกผู้แก้และเวลา (TC-G8-1) | ข้อมูลเก็บในตารางแต่ไม่ส่งออก (G8) | ส่ง `edited_by` `edited_at` ในผลตอบ |
| รอบ 1 | FR-16 ไม่มี TC | แก้ผลตรวจไขว้โดยตัด TC ออก | เพิ่ม TC-FR16-1 · TC-FR16-2 |
| รอบ 2 | TC-SUM-2 ยังล้ม | สคริปต์เทียบ `null` กับ `undefined` (สคริปต์ผิด) | แก้ assertion · ผ่านทั้ง 3 การรัน |
| ตรวจตัวเอง (ระยะ E) | API ล้างข้อมูลทดสอบ (`/api/test/reset`) ตอบ 500 หนึ่งครั้งตอนเปิดจาก clone ใหม่ | ล็อกฐานข้อมูลคนละลำดับกับตัวจ่ายงาน (deadlock) แบบเดียวกับที่พบใน Track A | แก้ลำดับล็อก · ล้างข้อมูลขณะมีงานค้าง 15/15 ครั้งสำเร็จ |

ผลแต่ละรอบ: [TEST-REPORT.md](test/TEST-REPORT.md) · รอบก่อนหน้าใน [test/evidence/](test/evidence/) · run ของทีมทดสอบ: รอบ 1 `stormeye-test-20261212-022517` · รอบ 2 `stormeye-test2-20261212-040910` · รอบ 3 `stormeye-test3-20261212-061542`

## 5. ผลทดสอบเว็บโหมดจำลอง

- 47/47 ผ่าน ทั้งรอบหลักและรันซ้ำ 2 รอบ · TC ระดับ Must 38/38
- GIF: 47 ไฟล์ · 10 fps · กว้าง 960 px · ใหญ่สุด 2,967,365 ไบต์ · ยาวสุด 19.7 วินาที · รวม 45,211,908 ไบต์
- ล่าบั๊ก ([BUG-HUNT.md](test/BUG-HUNT.md)): TC ที่ผ่านโหมดปกติแต่ไม่ผ่านโหมดบั๊ก TC-R2-2 · TC-R3-2 · TC-PRI-3 · TC-G4-1 → จับได้ 3 จาก 3
- แผนทดสอบผ่านการตรวจไขว้ต่างค่าย ([PLAN-REVIEW.md](test/PLAN-REVIEW.md)) · ข้อค้นพบแก้ครบ

## 6. ผล Serving และคุณภาพโมเดล

เครื่องเช่า Vast.ai instance `67097936` · 2× RTX 3090 · 2026-12-21 08:43–09:54Z · ผลรายละเอียด: [SERVING.md](results/serving/SERVING.md) · [COMPARE.md](results/train/COMPARE.md) · [cost.md](results/cost.md)

| เรื่อง | เป้าหมาย | ผลจริง | ผล |
|---|---|---|---|
| Serving SLO | p95 ของ `ttft_ms` ≤ 2,000 ms · p5 ของ `speed_tps` ≥ 15.0 token ต่อวินาที · error rate < 1% | ความจุ c1 **4** · c2 **64** · c3 **128** ผู้ใช้ (TTFT p95 ที่ความจุ 1225 · 455 · 840 ms · speed p5 106.9 · 30.5 · 19.7) · error 0% ทุกขั้น | ผ่าน |
| Failover | หยุดกลุ่ม GPU 1 ระหว่างยิงโหลด แล้วระบบยังตอบได้ | 64 ผู้ใช้ · error [0,30) 0 · [30,40) 23 (`stream_broken` ของสตรีมที่กำลังตอบบน GPU 1) · [40,90) 0 · `pass` true | ผ่าน |
| คุณภาพโมเดล | `f1_damaged` ≥ 0.820 · ดีกว่า Baseline ≥ 0.050 | validation 0.990 vs Baseline 0.702 (+0.288) · ชุดวัดผลลับ 200 รายการส่งครบทั้ง 2 โมเดล (ผู้สอนเป็นผู้คิดคะแนน) | ผ่าน (validation) |
| End-to-end ผ่านเว็บ (C1) | 10 รายการแรกของ `ORDER` ได้ผลผ่าน NGINX ทั้ง 2 GPU | 10/10 · พบ `request_id` ในล็อก NGINX ครบ · ตอบจากทั้ง GPU 0 และ GPU 1 | ผ่าน |

## 7. สิ่งที่ยังไม่ผ่านหรือยังไม่ได้ทำ

- **Failover กับคำตอบแบบสตรีม:** สตรีมที่กำลังตอบบน GPU 1 ตอนหยุดเครื่องขาดกลางทาง 23 คำขอ (ช่วง [30,40) ซึ่งโจทย์ยอมให้มี) เพราะ NGINX ลองซ้ำได้เฉพาะก่อนเริ่มส่งคำตอบ · หลังจากนั้นไม่มี error
- **เทรนล้ม 2 รอบแรก** บนเครื่องเช่า (ไม่มี torchvision · ไม่มี gcc) · แก้ `requirements.txt` แล้ว · log อยู่ใน [evidence/run-logs/](evidence/run-logs/) · ค่าเช่าเพิ่มจากเหตุนี้ราว 5 นาที
- E2: ผู้สอนยกเลิก `hw_checker precheck` (15 ธ.ค. 2569) · ตรวจตัวเองตามรายการ "ตรวจตัวเองก่อนส่ง" ครบแล้ว (22 ธ.ค.): sha256 ของ `results/` ตรง heartbeat 24/24 · predictions 200 บรรทัดเท่า manifest ไม่มี `id` ซ้ำ · `request_id` 400/400 อยู่ใน `nginx_access.log` · asset ของ Release ตรง `model-card.json` · ไฟล์ปิดงานใน `evidence-live` ครบ · ไม่มี key/token ใน repo (gitleaks)

## 8. ข้อสรุปการส่งมอบตาม Exit Criteria

| เกณฑ์ (จาก TEST-PLAN.md) | ผลจริง | ผล |
|---|---|---|
| E1 TC ระดับ Must ผ่าน 100% | 38/38 | ผ่าน |
| E2 TC ทั้งหมดผ่าน ≥ 95% | 47/47 = 100% ทั้ง 3 การรัน | ผ่าน |
| E3 ข้อบกพร่องรุนแรงสูงค้าง = 0 · กลาง ≤ 2 | สูง 0 · กลาง 0 | ผ่าน |
| E4 ชุด 30 ภาพเสร็จ ≤ 60 วินาที 3 รอบติดกัน | TC-TEL-1: 3.4 วินาที ทั้ง 9 ครั้ง | ผ่าน |
| E5 ผลรายข้อและ GIF ครบใต้เพดาน | 47/47 · ใหญ่สุด 2,967,365 ไบต์ · ยาวสุด 19.7 วินาที | ผ่าน |
| E6 จัดสาเหตุทุกข้อที่ไม่ผ่าน | ครบ (รอบ 1 เว็บผิด 4 ข้อ · รอบ 2 สคริปต์ผิด 1 ข้อ) | ผ่าน |
| E7 TC ไม่คงที่ ≤ 2 และรันซ้ำครบ 3 รอบ | 0 ข้อ | ผ่าน |
| ล่าบั๊ก (V17 · D5) | 3 กติกา (R2 · R3 · G4) = จับได้ 3 จาก 3 เมื่อเทียบเฉลย | ผ่าน |

**ข้อสรุป:** **ส่งมอบได้** · เว็บผ่าน Exit Criteria ของแผนทดสอบครบ · โมเดลที่เทรนผ่านเป้าความแม่น (`f1_damaged` 0.990 บน validation) · Serving ผ่าน SLO ที่ความจุ 128 ผู้ใช้ และ Failover `pass` · ข้อที่ควรรู้ก่อนใช้งานจริง: เมื่อ GPU ใบหนึ่งล้ม ผู้ใช้ที่กำลังรับคำตอบจาก GPU นั้นอยู่จะต้องส่งใหม่ (หัวข้อ 7)
