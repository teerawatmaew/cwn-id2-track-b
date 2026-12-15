# T0-kit · ชุดแจกวัน T0 และการปรับตามโจทย์ที่แก้ (15 ธ.ค. 2569)

## 1. ตรวจชุดแจก (บนเครื่องเรา · repository ของวิชา commit `85e83085`)

| รายการ | ค่าที่ได้ | ผล |
|---|---|---|
| `t0_kit/recorder.py` (1.0-rc1) | sha256 `954d3c36115e00a9f0d90f5f1024283e3d6addc6126e3ac0ead50517545d4f3a` · ไม่มี CRLF | ตรงกับประกาศ · `recorder.py.sha256` · `SHA256SUMS.txt` |
| `hidden_eval_p06_stormeye.zip` | sha256 `bf57aa6119327274a3bf27e0c21b37dd1437aed9f107e91331eca1f027f9e578` | ตรงกับ `SHA256SUMS.txt` |
| เนื้อใน zip | 201 ไฟล์ใต้ `hidden_eval/` (ไม่มี path อันตราย) · `manifest.csv` คอลัมน์ `id,sha256` 200 แถว · ภาพชื่อ `<id>.jpg` 200 ไฟล์ | sha256 ตรง 200/200 · id ไม่ซ้ำ · ตรงกับตาราง "200 ภาพ" ใน `t0_kit/README.md` |
| สคริปต์ของเราอ่านชุดจริง | `deploy/c1_items.py` `order_ids` + `find_image` 200 รายการ · ORDER[0] = `b53729a5` → `b53729a5.jpg` | ผ่าน |

แตก zip ไว้นอก repository เท่านั้น · ไม่ commit ภาพ · `manifest.csv` จะ commit ลง `results/quality/` ในวันเช่าเครื่องตามโจทย์

## 2. โจทย์ที่แก้ (`t0_kit/README.md` หัวข้อ "สิ่งที่แก้ใน README") กับผลต่องานแทร็ก B

| เรื่องที่แก้ | ของเราก่อนแก้ | ทำอะไร |
|---|---|---|
| `client_max_body_size 32m;` | 16m | แก้ `app/ai/serve/nginx.conf` · `nginx_c1.conf` · `nginx_c2.conf` เป็น 32m |
| `t_first` แทร็ก B = chunk แรกที่มีข้อความคำตอบ (ไม่นับ chunk เปิดที่ `content` ว่าง) | byte แรกของคำตอบ | แก้ `loadgen/loadgen.py` · `stream_broken` ยังดูจาก byte แรกเหมือนเดิม · ทดสอบกับ SSE server จำลอง: สตรีมปกติ ttft 0.58 วินาที (ข้าม chunk เปิดที่ค้าง 0.5 วินาที) · สตรีมขาด → `t_first` null · `stream_broken` true |
| Failover: คำขอที่ค้างตอนหยุด upstream นับเป็นช่วง [30, 40) | นับตาม `t_start` อย่างเดียว | แก้ `loadgen/summarize.py` (ฟังก์ชัน `failover_window` ใช้ `stop_utc`) และ `loadgen/failover.py` · ทดสอบ 8 กรณีผ่าน |
| `proxy_next_upstream error timeout non_idempotent` (เพิ่มให้แทร็ก B) | มีอยู่แล้ว | ไม่ต้องแก้ |
| API key ห้ามอยู่ใน `nginx*.conf` ที่ commit | key อยู่ใน `~/hw/private/nginx_auth.conf` ที่ `nginx_ctl.sh` สร้างตอนรัน | ไม่ต้องแก้ |
| `hw_checker precheck` ยกเลิก | DELIVERY.md อ้างว่ารอแจก | แก้ข้อความใน `DELIVERY.md` |
| M4b: ระบุไม่เกิน 10 `id` (อย่างน้อย 3) ผิดจริง ≥ 80% · ล็อกเกิน 50 MB → `.gz` | — | เพิ่มใน RUNBOOK ขั้นที่ 7 |
| ข้อควรระวัง: image `pytorch/pytorch` · `torch.cuda` ต้อง `True 2` · `VLLM::EngineCore` ค้าง · NGINX 1.18+ | — | เพิ่มใน RUNBOOK ขั้นที่ 0.6 · 1 · 2 · 7 |
| transformers 5: `warmup_ratio` · `HF_HUB_OFFLINE=1` | `train_lora.py` ใช้ warmup ของตัวเอง (ไม่ผ่าน `TrainingArguments`) · dry-run ใช้ transformers 5.27.1 แล้ว · venv เทรนแยกจาก vLLM | เอา `HF_HUB_OFFLINE=1` ออกจากคำสั่งเทรนตามคำแนะนำผู้สอน |
| ปิด recorder ด้วย `kill <pid>` รอ `final_push=ok` · ตรวจ `instance_id=None` | — | เพิ่มใน RUNBOOK ขั้นที่ 1 และ 8 |

## 3. งานจาก agent ซ้อม C1 โหมด GPU (บน CPU) ที่ commit รวมในรอบนี้

- `test/e2e/gpu-scenes/scenes.mjs` อัด `gpu-e2e.gif` · `gpu-load.gif` · `gpu-failover.gif` · `app/ai/deploy/c1_items.py` · `e2e_report.py` สร้าง `E2E.md`
- แก้: ส่ง `GIT_COMMIT` เข้าเว็บ · หน้า batch แสดง `upstream · request_id` และ `build-stamp` ติดล่างจอ (เฉพาะโหมด GPU · โหมดจำลองเหมือนเดิม)
- ผลซ้อม: [C-prep/rehearsal-b/README.md](C-prep/rehearsal-b/README.md) · C1 10/10 แบ่ง :8001 5 / :8002 5 · failover ผ่าน
- โฟลเดอร์ `app/ai/fallback/` ไม่ใช้แล้ว · เก็บไว้เป็นหลักฐานการเตรียมแผนสำรอง
