# Playwright E2E

รันจาก `test/e2e`:

- ชุดเต็ม: `npm test` (เขียนผลที่ `results/results.json`)
- กลุ่มเดียว: `RESULTS_JSON=results/group-d.json npx playwright test specs/group-d-train.spec.ts` แล้วใช้ชื่อไฟล์ผลเฉพาะกลุ่มให้ไม่ซ้ำสำหรับกลุ่มอื่น
- สร้าง GIF จาก JSON: `python3 tools/collect_gifs.py results/group-d.json ../../evidence/gif`
- โหมดบั๊ก: ใช้ชุดคำสั่งเดียวกันกับเว็บที่เปิด `BUG_MODE=1` และตั้ง `RESULTS_JSON` เป็นไฟล์เฉพาะรอบ เช่น `RESULTS_JSON=results/bughunt-group-d.json` (ตัวแปรนี้เลือกไฟล์ผลของ Playwright; โหมดเว็บกำหนดตอนเปิดเว็บ)

ทุกการรันที่ไม่ใช่ชุดเต็มต้องกำหนด `RESULTS_JSON` เป็นไฟล์ใหม่/เฉพาะรอบเสมอ เพื่อไม่เขียนทับ `results/results.json` ของชุดเต็ม ตัวอย่างข้างต้นใช้ผล JSON แยก และสร้าง GIF จากวิดีโอในผลนั้น
