# ฉาก GPU 3 ไฟล์ (README สเปก ขั้นที่ 6)

`scenes.mjs` อัดหน้าเว็บบนเครื่องเรา (`AI_MODE=gpu`) ด้วย Playwright แล้วแปลงเป็น GIF ด้วย `../tools/to_gif.sh`
(10 fps · กว้าง 960 · < 3 MB · ≤ 20 วินาที) ได้ไฟล์ชื่อตรงสเปกใน `hw/evidence/gif/`

| คำสั่ง | ไฟล์ | ช่วง (`phase`) | สคริปต์ทำอะไร |
|---|---|---|---|
| `node gpu-scenes/scenes.mjs e2e` | `gpu-e2e.gif` | `serve` | staff1 เลือก 10 ไฟล์ของ C1 → ส่ง → หน้า `/batches/<id>` จนครบ (ใต้ชื่อไฟล์แสดง `x_upstream · request_id`) → admin1 เปิด `/telemetry` เห็น 2 กลุ่ม GPU `up` |
| `node gpu-scenes/scenes.mjs load` | `gpu-load.gif` | `load` (c3) | ส่งงานผ่านเว็บต่อเนื่อง (ตัวนับใน `/telemetry` นับเฉพาะงานที่ผ่านเว็บ ไม่นับ loadgen) แล้วอัด `/telemetry` 18 วินาที |
| `node gpu-scenes/scenes.mjs failover` | `gpu-failover.gif` | `failover` | ส่งงานผ่านเว็บตั้งแต่วินาทีที่ 0 แล้วอัด `/telemetry` วินาทีที่ 25–45 ของ `failover.py` |

ทุกฉากโหลดหน้าใหม่ทุก 5 วินาทีให้เวลา UTC ใน `build-stamp` เป็นปัจจุบัน · โหมด GPU ตรึง `build-stamp` ไว้ล่างจอ
หลังอัดเสร็จสคริปต์ตรวจเองแล้วจบด้วย exit 1 ถ้าไม่ผ่าน: สถานะครบ 10 · `request_id` 32 hex · มีทั้ง :8001 และ :8002 ·
ตัวนับ 2 กลุ่มเพิ่ม · GPU 1 เป็น `down` หลังวินาทีที่ 30 และ GPU 0 ยังรับงาน · `build-stamp` มี `AI_MODE=gpu` commit 7 หลัก instance id
สิ่งที่เห็นจริงเขียนไว้ที่ `gpu-scenes/out/<ฉาก>.json` (ไม่ commit) · ฉาก e2e พิมพ์ batch id ให้ใช้กับ `hw/app/ai/deploy/e2e_report.py`

## ใช้งาน (รันใน `hw/test/e2e` ที่มี `node_modules` แล้ว · ต้องมี ffmpeg)

```bash
cd hw/test/e2e
export BASE_URL=http://127.0.0.1:3430          # เว็บบนเครื่องเรา (AI_MODE=gpu)
# C1: เตรียม 10 รายการแรกของ ORDER ก่อน
NONCE=<nonce> python3 ../../app/ai/deploy/c1_items.py --manifest <hidden_eval>/manifest.csv --images <hidden_eval> --out /tmp/c1-items
ITEMS_DIR=/tmp/c1-items node gpu-scenes/scenes.mjs e2e
# C3: เริ่มหลัง loadgen c3 เริ่มยิงแล้ว
IMAGES_DIR=<hidden_eval> node gpu-scenes/scenes.mjs load
# C4: สคริปต์เรียก failover.py ทาง ssh เอง แล้วจับเวลาจากบรรทัด "[failover] t0"
IMAGES_DIR=<hidden_eval> FAILOVER_CMD='ssh -p <port> root@<ip> "cd ~/repo/hw/app/ai && ..."' node gpu-scenes/scenes.mjs failover
```

ตัวแปรอื่น: `OUT_DIR` (ค่าเริ่ม `hw/evidence/gif`) · `PREFIX` (ซ้อมใช้ `rehearsal-`) · `META_DIR` · `STAFF`/`ADMIN`/`PASSWORD` ·
`FEED_BATCH` (5 ภาพต่อชุด) · `FEED_MAX_PENDING` (ส่งชุดใหม่เมื่อ pending < 20) · `DURATION` (load 18 วินาที) · `KEEP_VIDEO=1`

จับเวลา failover ได้ 3 แบบ: `FAILOVER_CMD` (แนะนำ · ใช้เวลาที่บรรทัด t0 มาถึงเครื่องเรา · `T0_CLOCK=remote` ใช้เวลาของเครื่องที่เช่า) ·
`T0=<t0_utc หรือ epoch วินาที>` · `TIMELINE_CMD='ssh ... cat /root/hw/results/serving/failover_timeline.json'` (รอ t0_utc ค่าใหม่)
ต้องได้ t0 ก่อนวินาทีที่ 22 · GPU 1 จะเป็น `down` ในหน้าเว็บได้ก็ต่อเมื่อมีงานของเว็บค้างอยู่ที่ :8002 ตอนวินาทีที่ 30
(feeder ทำให้ Dispatcher มีงานตลอด) เพราะเว็บนับเฉพาะคำขอของตัวเอง

ซ้อมบน CPU แล้ว (vLLM จำลอง + NGINX จริง): ผลที่ `hw/results/answers/C-prep/rehearsal-b/` · ห้ามวางไฟล์ซ้อมใน `hw/evidence/gif/`
