# board.md · run stormeye-test-20261212-022517
กระดานความรู้กลาง: อ่านก่อนเริ่มงาน เพิ่มข้อค้นพบแบบต่อท้ายเท่านั้น (ระบุผู้เขียนและเวลา)

- [2026-12-12 09:33:16 · T01@yolo1] POST /api/test/reset ตอบ HTTP 500 เป็นครั้งคราว (ประมาณ 3 ใน 15 ครั้ง เจอเมื่อเรียกติดกัน) ครั้งถัดไปได้ 200 ชุดทดสอบต้อง retry reset

- [2026-12-12 09:33:16 · T01@yolo1] หน้า /batches/<id> ของพื้นที่อื่น (เช่น staff2 เปิดชุดของ U1) ตอบ HTTP 200 แต่เนื้อหาเป็น "403 ไม่มีสิทธิ์" ส่วน /report และ /telemetry ตอบ 403 จริง Test Case ด้านสิทธิ์ต้องตรวจเนื้อหาหรือการไม่มี batch-summary

- [2026-12-12 09:33:16 · T01@yolo1] data-upstream ใน /results เป็น IP (172.19.0.x:8000) แต่ upstream-row ใน /telemetry เป็นชื่อ (mock-ai-N:800N) รูปแบบต่างกัน

- [2026-12-12 09:33:16 · T01@yolo1] API ที่พบนอกเอกสาร: GET /api/results, /api/telemetry (pending, pending_urgent, paused, upstreams[]), /api/report[?date=], /api/report/csv?date=, POST /api/auth/login|logout, POST /api/items/<id>/override ({status, reason}), GET /api/auth/me

- [2026-12-12 09:33:16 · T01@yolo1] เว็บโหมดจำลองใช้ร่วมกันหลายงาน reset ของงานอื่นระหว่างรันจะล้างข้อมูล ควรกรองด้วยชื่อไฟล์หรือรันไม่ซ้อนกัน

- [2026-12-12 09:39:26 · T02@yolo1] TEST-PLAN.md has 45 TCs split into groups A (25) / B (9) / C (11), with a table recommending script files `test/e2e/tests/group-a|b|c.spec.ts`. TC-G9-1 → TC-G11-1 must run serially with the Dispatcher paused (row `p10_20` held at QUEUED), and the Dispatcher is turned back on at the end of TC-G11-1.

- [2026-12-12 09:39:26 · T02@yolo1] TC-G10-1/TC-G10-2 need copies of `p45.png` with distinct names in `test/fixtures/gen/` (`p45_001…168.png`), created at run time. TC-G10-2 sends 335 images to check 49.9 red / 50.1 and that `/results` shows at least 300 rows in a single page.

- [2026-12-12 09:39:26 · T02@yolo1] V16 failover, G5 timing of 59/60/61 seconds and G9 date boundaries are out of scope for the web tests (listed in section 1.2 of TEST-PLAN). TC-G12-1 checks for no `batch-summary` in the page content as well as the HTTP code, because a `/batches/<id>` from another area returns 200.

- [2026-12-12 09:48:06 · T05@cyolo2] `/api/health` ตอบ 200 และล็อกอิน `staff1` ผ่าน UI สำเร็จ; ตัวแปลง GIF ผ่านเกณฑ์ขนาดและความยาวแล้ว

- [2026-12-12 10:00:20 · T06@cyolo2] แถว ERROR มี `data-p-pct=""` และ `data-label=""` แทนการไม่มี attribute ตามที่คาดไว้ในแผน

- [2026-12-12 10:09:38 · T07@yolo1] `POST /api/test/reset` returns 500 in a window that comes back about every 3 seconds. Retrying every 2 seconds, as `reset()` in lib does, keeps hitting that window: one run failed 5 times in a row, and a curl test failed 11 in a row. Use random spacing instead, such as `resetJitter()` in `lib/api.ts`.

- [2026-12-12 10:09:38 · T07@yolo1] TC-TEL-1 took 3.4 seconds per round for all 3 rounds. When the batch is refused at P = 200, `POST /api/submit` from the web page returns 429 with `Retry-After: 60`, and `submit-error` is shown. `/telemetry` shows `mock-ai-0:8001` and `mock-ai-1:8002`.

- [2026-12-12 10:34:33 · T08@cyolo2] `/results` มี `data-label` แต่ไม่แสดง label; ผลตอบรับการแก้ผลไม่มีข้อมูลผู้แก้หรือเวลา.

- [2026-12-12 10:53:06 · T09@cyolo2] รันรอบสุดท้ายได้ 42 ผ่าน/4 ไม่ผ่านจาก 46 checks (รวม smoke); 4 TC ที่ไม่ผ่านเป็นบั๊กเว็บ: SUM-2, G5-1, RES-1, G8-1.

- [2026-12-12 11:04:29 · T10@yolo1] โหมดบั๊กจับได้ 3 บั๊ก (R2 ขอบ 35 · R3 ขอบเมฆ 60% · G4 อัตรา 5:1); smoke ที่รันด้วยค่าตั้งต้นจะเขียนทับ test/e2e/results/results.json ให้ตั้ง RESULTS_JSON เสมอ
