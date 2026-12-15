# ซ้อมระยะ C1 และฉาก GPU 3 ไฟล์บน CPU (แทร็ก B) · 2026-12-15

ไม่ใช่หลักฐานจริง ห้ามคัดลอกไปที่ `hw/evidence/gif/` หรือ `hw/results/deploy/`

| เรื่อง | ค่า |
|---|---|
| เว็บ | clone ใหม่จาก GitHub (`e87b287`) + แก้ในรอบนี้ · compose project แยก · `AI_MODE=gpu` · `AI_BASE_URL=http://<container serving>:8080` · API key สุ่มใหม่ · `VAST_INSTANCE_ID=dryrun-0000` |
| ฝั่ง serving | container ชั่วคราว: `start_vllm.sh start c3` (vLLM จำลองจาก `M-prep/dryrun/scripts/fake_vllm.py` ผ่าน `VLLM_BIN`) + NGINX จริง 1.26 ผ่าน `nginx_ctl.sh use c3` · tag `hw-2b-hnatbh` |
| ชุดวัดผลลับจำลอง | ภาพ validation 30 ภาพ เปลี่ยนชื่อเป็น id สุ่ม + `manifest.csv` · `ORDER` จาก nonce `hnatbhhwby9n` (`c1_items.py` ตรงกับ `common.order_ids`) |
| C1 | 10 รายการผ่านเว็บ ได้สถานะครบ (OK 6 · ALERT 4) · GPU 0 = 5 · GPU 1 = 5 · ทุก `request_id` 32 hex พบในล็อก NGINX สถานะ 200 upstream ตรง tag ตรง → [rehearsal-E2E.md](rehearsal-E2E.md) |
| เส้นทางโหมด GPU | คำขอ model `stormeye` · system prompt = `prompt.md` (419 ตัวอักษร) · ภาพ PNG 448 × 448 · temperature 0 · max_tokens 128 · logprobs + top_logprobs 1 · conf_pct / p_pct / สถานะ R1–R4 คำนวณซ้ำจาก logprobs ในฐานข้อมูลตรงทั้ง 10 · `batch-summary` 3 อันดับเรียงถูก |
| `gpu-e2e` | [rehearsal-gpu-e2e.gif](rehearsal-gpu-e2e.gif) 17 วินาที 2.7 MB |
| `gpu-load` | ระหว่าง loadgen c3 (8 และ 16 ผู้ใช้) · ส่งผ่านเว็บ 250 รายการ · ตัวนับ GPU 0 32→126 · GPU 1 29→115 · [rehearsal-gpu-load.gif](rehearsal-gpu-load.gif) 17 วินาที 0.5 MB |
| `gpu-failover` | ใช้คำสั่งรูปแบบเดียวกับ RUNBOOK ขั้น 6 ([rehearsal-failover-cmd.sh](rehearsal-failover-cmd.sh)) · GPU 1 `down` ที่ t+30.5 วินาที · GPU 0 ตัวนับ 615→762 หลังวินาทีที่ 30 · failover.py ผ่าน · [rehearsal-gpu-failover.gif](rehearsal-gpu-failover.gif) 20 วินาที 0.6 MB |

ข้อบกพร่องที่พบและแก้: `build-stamp` แสดง commit `dev` เสมอเพราะ compose ไม่ส่ง `GIT_COMMIT` เข้า container ·
หน้าเว็บไม่แสดง `request_id`/upstream เป็นตัวอักษร (มีแค่ใน attribute) จึงตรวจจาก GIF ไม่ได้ → โหมด GPU แสดงใต้ชื่อไฟล์ในหน้าชุดงาน ·
`build-stamp` หลุดจอเมื่อหน้ายาว → โหมด GPU ตรึงไว้ล่างจอ (โหมดจำลองไม่เปลี่ยน)
