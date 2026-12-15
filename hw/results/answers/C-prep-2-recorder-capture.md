# C-prep-2 · ซ้อม recorder ตัวจริงและตัวจับภาพกับหน้า Vast จริง (15 ธ.ค. 2569 · ไม่เสียเงิน)

## 1. recorder.py ของผู้สอน (1.0-rc1) · ซ้อมใน container ทดลองที่สร้างแล้วลบทิ้ง

- วิธี: container `python:3.11-slim` · nvidia-smi ปลอม 2 GPU (`RTX 5090`) · clone branch `evidence-live` ของแทร็ก A จาก GitHub แล้วเปลี่ยน remote เป็น bare repo ในเครื่อง (push จริงแต่ไม่ขึ้น GitHub) · สลับช่วง setup → train → eval → failover → teardown · ปิดด้วย `kill <pid>`
- recorder ใช้ไฟล์เดียวกับใน t0_kit (sha256 `954d3c36…f4d3a` ตรง) · recorder ตัวเดียวกันทั้ง 2 แทร็ก (ป้ายสร้างจาก `--examinee 2b` = `hw-2b-hnatbh`)
- ผล (ไฟล์ผลอยู่ใน repository แทร็ก A: `hw/results/answers/C-prep/recorder-dryrun/`):
  - บรรทัดแรก `instance_id=29000001 (env)` หา id เครื่องจาก `CONTAINER_ID` ได้
  - 13 บรรทัด · ลูกโซ่ `prev_hash` ต่อกันครบ · ทุกช่วงมีบรรทัด `phase-change` · ช่วง eval/failover/teardown เขียนทุก 5 วินาที
  - ไฟล์ใน `~/hw/results` ที่เปลี่ยนถูกบันทึก sha256 (`train-log.csv` · `val_predictions.jsonl` · ไฟล์ 70 MB)
  - หน่วยความจำ GPU 1 ที่จำลองให้ลดลงช่วง failover ปรากฏในบรรทัดถัดไป (ภายใน 5 วินาที)
  - push 3 ครั้ง (หลังบรรทัดแรก · เข้า teardown · ตอนปิด) · log สุดท้าย `exit on signal 15 final_push=ok lines=13`
- ตรวจว่าสคริปต์ของเราเขียนผลลง `~/hw/results` (ที่ recorder เฝ้า) ทั้ง 2 แทร็ก: ใช่ (`HW_HOME` / `HW_RESULTS` ค่าเริ่มต้น `~/hw`)
- ข้อที่ต้องระวังวันจริง: ไฟล์ asset ของ Release (`best.pt` / `adapter.tar.gz`) ต้องอยู่ใต้ `~/hw/results` ก่อนช่วง teardown และต้องอัปโหลดไฟล์เดิมไม่แก้ (K5)

## 2. ตัวจับภาพ (`app/dashboard/capture.js`) กับหน้า cloud.vast.ai จริง

- ใช้ storage state ที่ผู้ใช้ล็อกอินเอง (เก็บนอก repo) · บัญชียังไม่มีเครื่อง
- **พบข้อบกพร่อง:** รอหน้า Vast แบบ `networkidle` แต่หน้า Vast ดึงข้อมูลตลอด จึงหมดเวลาทุกครั้ง → ช่อง 1 ไม่มีภาพ
- **แก้:** รอ `domcontentloaded` + `load` + 5 วินาที (หน้าโหลดจริง 8–10 วินาที ยังอยู่ในรอบ 20 วินาที) · แก้ทั้ง 2 แทร็ก
- ตรวจซ้ำ: ช่อง 1 แสดงหน้า Instances · ยอดเครดิตมุมขวาบนเบลอ · ไม่มีอีเมลในภาพ · [ภาพทดสอบ](C-prep/capture-test/dashboard-with-vast-blurred.jpg)
- ยังไม่ได้ทดสอบ: หน้า Instances ตอนมีเครื่องรันอยู่ (ต้องดูภาพแรกด้วยตาในวันจริงตาม RUNBOOK)
