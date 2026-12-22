# C1 · End-to-end ผ่านเว็บ (phase `serve`)

สร้างเมื่อ 2026-12-21T09:15:28Z โดย `ai/deploy/e2e_report.py` · เว็บ `http://localhost:13431` (ผู้ใช้ `staff1`) · ชุด `48b127b5-b7e4-401c-aa5f-eaf208cd905a` · ป้ายเครื่อง `hw-2b-hnatbh`

10 รายการแรกของ `ORDER` ส่งผ่านเว็บโหมด GPU → Dispatcher → NGINX (least_conn) → vLLM model `stormeye` · สถานะคิดที่เว็บตามกติกา R1–R4 · คอลัมน์ `nginx_access.log` = พบ `request_id` ในล็อก NGINX ของเครื่องที่เช่า (POST `/v1/chat/completions` สถานะ 200 · upstream และป้ายเครื่องตรงกัน)

| # | item | request_id | x_upstream | กลุ่ม GPU | status | label | p_pct | nginx_access.log |
|---|---|---|---|---|---|---|---|---|
| 1 | `b53729a5.jpg` | `c942e1cbe845413bf8a2cf08369cfd7b` | `127.0.0.1:8002` | GPU 1 | OK | undamaged | 1 | yes |
| 2 | `dee3d6ea.jpg` | `611d313cd4c3e916fc6d6f0cd023e198` | `127.0.0.1:8001` | GPU 0 | OK | undamaged | 1 | yes |
| 3 | `653136d3.jpg` | `f1638064a3b234e4444796046f032a27` | `127.0.0.1:8001` | GPU 0 | OK | undamaged | 1 | yes |
| 4 | `6c348b17.jpg` | `7845e1a135a90bd491d379a1ddd9e539` | `127.0.0.1:8002` | GPU 1 | OK | undamaged | 1 | yes |
| 5 | `05650744.jpg` | `7f38441615d846a53bd0b88eec4eac77` | `127.0.0.1:8001` | GPU 0 | OK | undamaged | 1 | yes |
| 6 | `22a7d43f.jpg` | `c10b24cd616cb8fa250eb999f9c88bd4` | `127.0.0.1:8002` | GPU 1 | ALERT | damaged | 99 | yes |
| 7 | `cd7f9666.jpg` | `952293b40dee4ba1b6e15d17408c51da` | `127.0.0.1:8002` | GPU 1 | OK | undamaged | 1 | yes |
| 8 | `1e9e2070.jpg` | `7dde51202b921e518d18e49f62f37f77` | `127.0.0.1:8001` | GPU 0 | OK | undamaged | 10 | yes |
| 9 | `185c6be5.jpg` | `ff7134a72b382d92e104c311053658a6` | `127.0.0.1:8001` | GPU 0 | WARN | damaged | 67 | yes |
| 10 | `fce24c00.jpg` | `ed543976c782ce8067c3a972c3ca5689` | `127.0.0.1:8002` | GPU 1 | OK | undamaged | 5 | yes |

สรุป: 10 รายการ · upstream ที่ตอบ: GPU 0 (:8001), GPU 1 (:8002) · ตรวจกับล็อก: ผ่านทุกข้อ
