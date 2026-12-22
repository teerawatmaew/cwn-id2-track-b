# SERVING · StormEye (Track B · hw-2b-hnatbh)

เครื่อง: Vast.ai instance 67097936 · 2× RTX 3090 (24 GB) · NGINX 1.18 พอร์ต 8080 `least_conn` · vLLM 0.35.0 · Qwen3-VL-2B-Instruct + LoRA adapter (model `stormeye`)
SLO ของข้อ 6: TTFT p95 ≤ 2000 ms · speed p5 ≥ 15 token/s · error rate < 1% · ตัวเลขทั้งหมดมาจาก `results/serving/summary.json` (run 1)

## 1. ค่าที่ตั้งจริง

| แบบ | replica (process vLLM) | GPU | `--max-num-seqs` | `--gpu-memory-utilization` | `--max-model-len` | NGINX upstream |
|---|---|---|---|---|---|---|
| c1 | 1 (:8001) | GPU 0 | 1 (ไม่ batch) | 0.90 | 4096 | `max_fails=1 fail_timeout=30s` |
| c2 | 1 (:8001) | GPU 0 | 256 (continuous batching) | 0.90 | 4096 | `max_fails=1 fail_timeout=30s` |
| c3 | 2 (:8001 · :8002) · 1 ต่อ GPU | GPU 0 + GPU 1 | 256 ต่อ replica | 0.90 | 4096 | `least_conn` · `max_fails=1 fail_timeout=30s` |

ไฟล์ config: `nginx_c1.conf` · `nginx_c2.conf` · `nginx.conf` · คำสั่งเปิด: `ai/serve/start_vllm.sh start c1|c2|c3`

## 2. ความจุ

| แบบ | ความจุ (ผู้ใช้พร้อมกัน) | TTFT p95 ที่ความจุ | speed p5 ที่ความจุ | throughput ที่ความจุ | tokens/s ที่ความจุ | ขั้นแรกที่ไม่ผ่าน |
|---|---|---|---|---|---|---|
| c1 | **4** | 1225 ms | 106.9 tok/s | 2.78 req/s | 94.2 | n=8 · TTFT p95 2671 ms |
| c2 | **64** | 455 ms | 30.5 tok/s | 53.28 req/s | 1794.4 | n=128 · speed p5 7.6 tok/s |
| c3 | **128** | 840 ms | 19.7 tok/s | 76.72 req/s | 2584.0 | n=256 · speed p5 8.8 tok/s |

- อัตราส่วน **c2 ÷ c1 = 64 ÷ 4 = 16.0**
- อัตราส่วน **c3 ÷ c2 = 128 ÷ 64 = 2.0**
- error rate เป็น 0.0% ทุกขั้นของทั้ง 3 แบบ

## 3. คอขวด

- **c1 · ไม่มี batching คิวยาวที่ TTFT:** throughput ค้างที่ 2.57–2.85 req/s ทุกระดับ ขณะที่ speed p5 ยังสูง 106–107 tok/s แต่ TTFT p95 ขึ้นตามจำนวนผู้ใช้ (92 → 456 → 1225 → 2671 ms) เพราะ `--max-num-seqs 1` ทำทีละคำขอ คำขอที่เหลือรอคิว · GPU 0 ใช้เฉลี่ย 88.3% (heartbeat 09:19–09:23Z) แต่ใช้ได้แค่ทีละลำดับ คอขวดจึงเป็นการไม่ batch
- **c2 · batching เพิ่ม throughput 19 เท่า แต่แบ่งความเร็วต่อสตรีม:** throughput ขึ้นถึง 53.28 req/s ที่ n=64 (tokens/s 1794.4) แต่ speed p5 ลดลงตามจำนวนผู้ใช้ (105.8 → 47.6 → 30.5 → 7.6 tok/s ที่ n=1 · 32 · 64 · 128) และ throughput ที่ n=128 ตกเหลือ 28.30 req/s · GPU 0 ใช้เฉลี่ย 90.8% (09:31–09:35Z) คอขวดคือการคำนวณของ GPU ใบเดียว ซึ่งต้องแบ่งให้ทุกสตรีมจนความเร็วต่อสตรีมต่ำกว่า SLO 15 tok/s
- **c3 · 2 GPU เพิ่มความจุ 2 เท่าพอดี:** throughput สูงสุด 84.22 req/s ที่ n=64 และ 76.72 req/s ที่ n=128 (ความจุ) · GPU 0 / GPU 1 ใช้เฉลี่ย 90.7% / 89.5% (09:44–09:48Z) ทั้งคู่เต็ม · คอขวดยังเป็นความเร็วต่อสตรีม (speed p5 19.7 tok/s ที่ n=128 → 8.8 ที่ n=256) ไม่ใช่ TTFT (847 ms ที่ n=256 ยังผ่าน) · c3 ÷ c2 = 2.0 เท่ากับจำนวน GPU ที่เพิ่ม แสดงว่า NGINX `least_conn` แบ่งงานได้เท่ากัน (ชุดวัดผลลับ: :8001 94 · :8002 106 คำตอบ)

## 4. Failover (`failover_timeline.json` · `summary.json`)

| เรื่อง | ค่า |
|---|---|
| ผู้ใช้ | N_f = ⌊128 × 0.5⌋ = **64** · 90 วินาที |
| เวลา | t0 09:49:22.060Z · หยุด GPU 1 (:8002) 09:49:52Z (วินาทีที่ 30 · คำสั่ง kill ทำงานเสร็จที่ t+30.8 s) · เปิดกลับ 09:50:52Z |
| error | [0,30) **0** / 2294 · [30,40) **23** / 536 (ทั้งหมดเป็น `stream_broken` = สตรีมที่กำลังตอบอยู่บน :8002 ตอนหยุด) · [40,90) **0** / 2557 · `pass` = true |
| NGINX | `nginx_error.log` 09:49:52: `upstream prematurely closed connection` และ `connect() failed` ของ `127.0.0.1:8002` |
| GPU | heartbeat: หน่วยความจำ GPU 1 ลดจาก 23,104 MB (09:49:51Z) เหลือ 1 MB (09:49:56Z) · GPU 0 คงที่ 22,950 MB |
| เว็บ | `gpu-failover.gif`: GPU 1 เป็น `down` ที่ t+32.3 s · GPU 0 รับงานต่อ (ตัวนับ 127 → 161 หลังหยุด) |

23 error ในช่วง [30,40) เกิดเพราะ vLLM ส่งคำตอบแบบสตรีม: คำขอที่ NGINX ส่งไป :8002 และเริ่มสตรีมแล้วไม่สามารถย้ายไป :8001 กลางทางได้ (NGINX ลองซ้ำได้เฉพาะก่อนเริ่มส่งคำตอบ) หลังจาก NGINX ตัด :8002 ออก (`max_fails=1`) คำขอใหม่ทั้งหมดไป :8001 จึงไม่มี error อีก
