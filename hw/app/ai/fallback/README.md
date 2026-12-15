> **ไม่ใช้แล้ว (15 ธ.ค. 2569):** ผู้สอนแจก `recorder.py` และ `hidden_eval/` จริงใน `t0_kit/` แล้ว · เก็บไว้เป็นหลักฐานการเตรียมแผนสำรองเท่านั้น

# แผนสำรอง (ใช้เมื่อผู้สอนไม่แจกของวัน T0)

ไฟล์ในโฟลเดอร์นี้ใช้ **เฉพาะเมื่อไม่ได้รับ** `recorder.py` หรือ `hidden_eval/` จากผู้สอน · ถ้าได้ของจริงให้ใช้ของจริงแทนทันที · การใช้ไฟล์ใดในนี้ต้องเขียนเปิดเผยใน `hw/DELIVERY.md`

| ไฟล์ | แทนอะไร | วิธี |
|---|---|---|
| `heartbeat_logger.py` | `recorder.py` ของผู้สอน | เขียน `heartbeat.jsonl` รูปแบบเดียวกับ recorder ในข้อตัวอย่างของผู้สอน (field เดียวกัน · hash chain · ทุก 60 วินาที / 5 วินาทีในช่วง eval load failover · push ทุก 10 นาที) · `recorder_version` = `fallback-own-1.0` และ `recorder_sha256` เป็นของไฟล์นี้เอง **ไม่ได้อ้างว่าเป็นของผู้สอน** |
| `make_proxy_hidden.py` | `hidden_eval/` 200 ภาพ | สุ่ม label ละ 100 ภาพจากลำดับที่ 1–400 ของแต่ละ label (ส่วนที่โจทย์ห้ามใช้เทรน) ด้วย `random.Random(20261211)` · วิธีเดียวกับข้อตัวอย่างของผู้สอน · ภาพและเฉลยเก็บนอก repo · commit เฉพาะ `manifest.csv` |

ตรวจแล้ว (15 ธ.ค.): ไม่ซ้ำกับลำดับ 401–2,650 (train + validation) (sha256 ซ้ำ 0) · damaged 100 · undamaged 100 · ตัวบันทึกทดสอบกับ nvidia-smi จำลอง: hash chain ถูก 10/10 บรรทัด · บรรทัด phase ทันทีที่เปลี่ยน · push ได้ · หยุดแล้วมีบรรทัด stop และ push รอบสุดท้าย

```bash
# บนเครื่องที่เช่า (แทนขั้นเปิด recorder ใน RUNBOOK)
nohup python3 ~/repo/hw/app/ai/fallback/heartbeat_logger.py --nonce "$NONCE" --examinee 2b \
  --repo ~/evidence --watch ~/hw/results --phase-file ~/hw/PHASE > ~/recorder.log 2>&1 &
# ชุดวัดผลแทน (สร้างบนเครื่องที่เช่าในช่วง setup หรือ scp ขึ้นไป)
python3 ~/repo/hw/app/ai/fallback/make_proxy_hidden.py --out ~/hidden_eval
```
