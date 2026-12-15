# ตรวจเว็บจากโค้ดบน GitHub ด้วยป้ายจริง · คำตอบของ AI

เวลา: 2026-12-15 · วิธี: `git clone` repo สาธารณะลงโฟลเดอร์ใหม่ใน container → `cp .env.example .env` → `docker compose up -d --build` (3 คำสั่งตามสเปก)

| เรื่อง | ผล |
|---|---|
| ป้ายที่คาด | `hw-2b-hnatbh` |
| ผลตรวจ | health 200 · ทุก service ขึ้น · `build-stamp` = `hw-2b-hnatbh` · **พบข้อบกพร่อง:** `log_format` ของ NGINX โหมดจำลองลงท้ายด้วยคำว่า `mock` ตายตัว ไม่ใช่ป้ายเครื่อง (สเปก: ช่องสุดท้ายเป็นป้ายเครื่อง ใช้ทั้งโหมด GPU และโหมดจำลอง) |
| การแก้ | `hw/app/nginx/nginx.conf` ใช้ `${STUDENT_TAG}` · `hw/app/docker-compose.yml` mount เป็น template ของ image nginx (envsubst) แบบเดียวกับ Track A · ตรวจซ้ำ: ล็อกลงท้าย `hw-2b-hnatbh` · ชุดทดสอบเต็มรันกับโค้ดจาก GitHub + การแก้ ผ่าน 48/48 ([C-prep/fresh-github-full-suite.log](C-prep/fresh-github-full-suite.log)) |
| หมายเหตุการตรวจ | รอบแรกชนพอร์ตกับ stack `roadcount` ที่เปิดขึ้นเองหลัง container รีสตาร์ต ผลรอบนั้นจึงไม่นับ · หยุด stack เดิมชั่วคราวแล้วตรวจใหม่ · เปิดกลับแล้ว health 200 |
