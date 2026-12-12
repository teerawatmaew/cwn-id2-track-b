# ขอบเขตงาน Playwright · D4

สคริปต์จะใช้ Playwright Test `@playwright/test` 1.65.0 และแยกตามกลุ่มใน `test/TEST-PLAN.md` รหัส TC ทุกข้อมีเจ้าของไฟล์ดังนี้

| กลุ่ม | ไฟล์สเปก | รหัส Test Case |
|---|---|---|
| A · กติกาสถานะ สรุปชุด และ mock | `specs/group-a.spec.ts` | TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-R1-5 · TC-R1-6 · TC-R1-7 · TC-R2-1 · TC-R2-2 · TC-R2-3 · TC-R3-1 · TC-R3-2 · TC-R3-3 · TC-R3-4 · TC-R4-1 · TC-R4-2 · TC-R4-3 · TC-R4-4 · TC-PRI-1 · TC-PRI-2 · TC-PRI-3 · TC-SUM-1 · TC-SUM-2 · TC-MOCK-1 · TC-ANS-1 |
| B · ส่งชุด คิว retry และ telemetry | `specs/group-b.spec.ts` | TC-G1-1 · TC-G2-1 · TC-G2-2 · TC-G3-1 · TC-G4-1 · TC-G5-1 · TC-G6-1 · TC-G6-2 · TC-TEL-1 |
| C · login สิทธิ์ แก้ผล และรายงาน | `specs/group-c.spec.ts` | TC-LOGIN-1 · TC-LOGIN-2 · TC-RES-1 · TC-G8-1 · TC-G9-1 · TC-G10-1 · TC-G10-2 · TC-G11-1 · TC-G12-1 · TC-G12-2 · TC-G12-3 |
| D · CLI เทรนและประเมินผล | `specs/group-d-train.spec.ts` | TC-FR16-1 · TC-FR16-2 |

`specs/smoke.spec.ts` เป็น smoke test สำหรับ `/api/health` และการล็อกอิน `staff1` โดยตั้งใจไม่ใช้ชื่อที่ขึ้นต้นด้วย `TC-` จึงไม่อยู่ในรายการ 47 TC ของ Test Plan

## ตัวช่วย

- `lib/api.ts`: reset พร้อม retry สูงสุด 5 ครั้ง, ควบคุม Dispatcher, login ผ่าน UI, ส่งไฟล์ผ่าน UI/API, รอสถานะสุดท้าย และอ่าน `data-*` ของแถว
- `lib/evidence.ts`: แสดงข้อมูลคำขอและคำตอบของกรณี API เป็นหน้า HTML ในวิดีโอ
- `lib/global-setup.ts`: ตรวจไฟล์ fixture และเรียก `test/tools/make_images.py` เมื่อไฟล์หลักหรือ manifest ขาด
- `tools/to_gif.sh`: แปลงวิดีโอเป็น GIF กว้าง 960 px; เร่งวิดีโอที่ยาวเกิน 20 วินาที และลด fps/สีทีละขั้นจนไฟล์ต่ำกว่า 3,000,000 ไบต์และยาวไม่เกิน 20 วินาที
- `tools/collect_gifs.py`: อ่าน JSON reporter แล้วสร้าง `evidence/gif/TC-*.gif`; พิมพ์ตารางขนาดและเวลา และตรวจเพดานรายไฟล์กับยอดรวม 90 MB

วิธีรันชุดเต็ม กลุ่มเดียว โหมดบั๊ก และสร้าง GIF อยู่ใน [README.md](README.md) · เปลี่ยน URL ด้วย `BASE_URL`
