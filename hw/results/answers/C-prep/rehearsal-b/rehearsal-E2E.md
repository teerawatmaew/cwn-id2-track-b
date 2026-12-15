# C1 · End-to-end ผ่านเว็บ (phase `serve`)

สร้างเมื่อ 2026-12-15T05:02:37Z โดย `ai/deploy/e2e_report.py` · เว็บ `http://127.0.0.1:23430` (ผู้ใช้ `staff1`) · ชุด `45b8c30f-528f-4bc3-9524-4a04f4579ab4` · ป้ายเครื่อง `hw-2b-hnatbh`

10 รายการแรกของ `ORDER` ส่งผ่านเว็บโหมด GPU → Dispatcher → NGINX (least_conn) → vLLM model `stormeye` · สถานะคิดที่เว็บตามกติกา R1–R4 · คอลัมน์ `nginx_access.log` = พบ `request_id` ในล็อก NGINX ของเครื่องที่เช่า (POST `/v1/chat/completions` สถานะ 200 · upstream และป้ายเครื่องตรงกัน)

| # | item | request_id | x_upstream | กลุ่ม GPU | status | label | p_pct | nginx_access.log |
|---|---|---|---|---|---|---|---|---|
| 1 | `a3923a7369.jpg` | `e23553cb9682363f69cbfcb4298e5c9b` | `127.0.0.1:8002` | GPU 1 | OK | undamaged | 27 | yes |
| 2 | `6595e60af5.jpg` | `4fdf8a0eb060e00f1daaffd4b4bd84cb` | `127.0.0.1:8001` | GPU 0 | OK | undamaged | 10 | yes |
| 3 | `db8e81973e.jpg` | `ca3e47339651d215f5384cd64476bb77` | `127.0.0.1:8001` | GPU 0 | ALERT | damaged | 86 | yes |
| 4 | `4c5c90a958.jpg` | `fddcec38ccace70cd51004379662264a` | `127.0.0.1:8001` | GPU 0 | ALERT | damaged | 86 | yes |
| 5 | `f2953f48f1.jpg` | `2dd0405ba66ff5fd83c6dd9609620cf6` | `127.0.0.1:8001` | GPU 0 | OK | undamaged | 16 | yes |
| 6 | `4a2217bead.jpg` | `d4c15bb4ffdc0a4ea78dc628a3c132ec` | `127.0.0.1:8002` | GPU 1 | OK | undamaged | 29 | yes |
| 7 | `5f301850c5.jpg` | `11d14484fd5cef1b24e8c98e379a8b49` | `127.0.0.1:8002` | GPU 1 | ALERT | damaged | 83 | yes |
| 8 | `9314f4733f.jpg` | `3b9468cdf90abd249c3da85af5078db7` | `127.0.0.1:8001` | GPU 0 | OK | undamaged | 1 | yes |
| 9 | `10b64ce422.jpg` | `06bd1cc7170de230a8f57322e1aa5bda` | `127.0.0.1:8002` | GPU 1 | OK | undamaged | 10 | yes |
| 10 | `b22e05319a.jpg` | `004d2d6fb64c134266939a97d9e0d6b6` | `127.0.0.1:8002` | GPU 1 | ALERT | damaged | 83 | yes |

สรุป: 10 รายการ · upstream ที่ตอบ: GPU 0 (:8001), GPU 1 (:8002) · ตรวจกับล็อก: ผ่านทุกข้อ
