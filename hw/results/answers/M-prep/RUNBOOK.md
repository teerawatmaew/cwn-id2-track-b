# คู่มือรันวันเช่าเครื่อง · แทร็ก B ข้อ 6 StormEye (ร่าง · ซ้อมบน CPU แล้ว)

ใช้หลังได้ของวัน T0 ครบ: nonce · `hidden_eval/` + `manifest.csv` · `recorder.py` + sha256 · ชื่อ repository ตรวจ
ทุกคำสั่งในหน้านี้ซ้อมด้วย nonce ปลอม `dryrun000000` แล้ว ยกเว้น vLLM จริงและการเทรน 2 GPU ซึ่งต้องใช้ GPU · ผลซ้อมอยู่ที่ [dryrun/](dryrun/)

## 0 · ก่อนเช่า (เครื่องเรา)

| ลำดับ | ทำอะไร | ตรวจว่า |
|---|---|---|
| 0.1 | สร้าง branch `evidence-live` แบบ orphan มีไฟล์ `evidence/live/TAG` = `hw-2b-<nonce6>` แล้ว push 1 ครั้ง | เห็น branch บน GitHub |
| 0.2 | สร้าง fine-grained token `hw-evidence-2b` (7 วัน · repository นี้เท่านั้น · Contents: Read and write) เก็บใน `.env` นอก repo ชื่อ `GH_EVIDENCE_TOKEN` | ไม่อยู่ใน `git status` |
| 0.3 | ดาวน์โหลด `recorder.py` แล้ว `sha256sum recorder.py` ตรงกับที่ผู้สอนประกาศ | ค่าตรง |
| 0.4 | ล็อกอิน Vast.ai ด้วยตัวเองใน Playwright แล้วเก็บ storage state นอก repo | ไม่อยู่ใน repo |
| 0.5 | ตั้ง `.env` ของเว็บ: `STUDENT_TAG=hw-2b-<nonce6>` · `AI_API_KEY=<ค่าลับใหม่>` | `build-stamp` แสดงป้ายใหม่ |
| 0.6 | เลือกเครื่อง: 1 เครื่อง GPU รุ่นเดียวกัน 2 ใบ VRAM ≥ 24 GB · disk ≥ 60 GB (venv 2 ชุด + โมเดล) · เปิดพอร์ต 8080 · label = `hw-2b-<nonce6>` | ต้องให้ผู้ใช้อนุมัติก่อนเช่า |

## 1 · เปิดเครื่องและ recorder (`setup` · ~15-20 นาที)

```bash
# เก็บ vast_instance_start.json (ลบ extra_env · jupyter_token · onstart · ssh_key ก่อน)
export GH_EVIDENCE_TOKEN=github_pat_...      # พิมพ์ใน shell เท่านั้น
git clone --branch evidence-live --single-branch \
  https://x-access-token:${GH_EVIDENCE_TOKEN}@github.com/teerawatmaew/cwn-id2-track-b.git ~/evidence
mkdir -p ~/hw/results/quality && echo setup > ~/hw/PHASE
nohup python3 recorder.py --nonce "$NONCE" --examinee 2b \
  --repo ~/evidence --watch ~/hw/results --phase-file ~/hw/PHASE > ~/recorder.log 2>&1 &
cp vast_instance_start.json ~/evidence/evidence/live/

git clone https://github.com/teerawatmaew/cwn-id2-track-b.git ~/repo   # หรือ scp โฟลเดอร์ hw/app
export HW=~/repo/hw NONCE=<nonce> STUDENT_TAG=hw-2b-${NONCE:0:6} AI_API_KEY=<ค่าเดียวกับ .env ของเว็บ>
echo $NONCE > ~/hw/nonce.txt
# NGINX 1.27 จาก nginx.org (apt ของ Debian ให้ 1.26)
python3 -m venv ~/venv-train && ~/venv-train/bin/pip install -r $HW/app/ai/train/requirements.txt
python3 -m venv ~/venv-vllm  && ~/venv-vllm/bin/pip install vllm        # แยก venv
export P=~/venv-train/bin/python VLLM_BIN=~/venv-vllm/bin/vllm
$P -c "from huggingface_hub import snapshot_download as s; s('Qwen/Qwen3-VL-2B-Instruct')"   # โหลดก่อน ไม่กินเวลาเทรน
cd $HW/app/ai/train && $P prepare_data.py              # train 4000 · val 500 · ไม่แตะลำดับที่ห้าม
# scp hidden_eval/ (ภาพ + manifest.csv) ไปไว้ที่ ~/hidden_eval/  (นอก results/)
cp ~/hidden_eval/manifest.csv ~/hw/results/quality/
STUDENT_TAG=$STUDENT_TAG NONCE=$NONCE nohup $P $HW/app/dashboard/server.py > ~/hw-dashboard.log 2>&1 &
```

ไฟล์ที่ได้: `results/train/split.json` · `prompt.md` · `DATA-CARD.md` (ภาพอยู่ที่ `~/hw/data` ไม่อยู่ใน results)

เครื่องเรา: `ssh -L 8765:127.0.0.1:8765 ...` แล้วเปิด `hw/app/dashboard/capture.js` ด้วย `VAST_STATE` · `SCP_TARGET` · `SCP_PORT` · ดูภาพแรกด้วยตาว่าเบลออีเมล ยอดเงิน และ API key แล้ว

## 2 · เทรน LoRA (`train` · ≤ 60 นาที · หยุดเองที่ 52 นาที ตัดแข็งที่ 58 · คาด 10-25 นาที)

```bash
echo train > ~/hw/PHASE
cd $HW/app/ai/train && HF_HUB_OFFLINE=1 ~/venv-train/bin/torchrun --nproc_per_node 2 train_lora.py
```

ไฟล์ที่ได้: `train-log.csv` · `val-log.csv` · `train-config.json` · `curves.png` · `model-card.json` · `weights/adapter/` + `weights/adapter.tar.gz`

## 3 · วัด validation และชุดวัดผลลับ (`eval` · ~10 นาที · ตัวจับภาพเปลี่ยนเป็นช่วง eval)

```bash
echo eval > ~/hw/PHASE
cd $HW/app/ai
bash serve/start_vllm.sh start c3 && bash serve/nginx_ctl.sh use c3     # model "base" และ "stormeye"
$P train/eval_val.py
$P eval/eval_hidden.py --manifest ~/hidden_eval/manifest.csv --images ~/hidden_eval
```

ไฟล์ที่ได้: `train/val_predictions.jsonl` · `quality/baseline_predictions.jsonl` · `quality/predictions.jsonl` · และ config NGINX 3 ไฟล์กับล็อก NGINX เริ่มเขียนตั้งแต่ตอนนี้ (ห้ามตัดหรือหมุนไฟล์)

## 4 · ต่อเว็บ (`serve` · C1)

```bash
echo serve > ~/hw/PHASE
```

เครื่องเรา: `.env` ของเว็บ `AI_MODE=gpu` · `AI_BASE_URL=http://<ip>:<พอร์ตที่ Vast map ให้ 8080>` · `AI_API_KEY` ค่าเดียวกัน → ส่ง 10 รายการแรกของ `ORDER` → อัด `evidence/gif/gpu-e2e.gif` → เขียน `results/deploy/E2E.md`

## 5 · วัดความจุ 3 แบบ (`load` · ~35-45 นาที รวมเวลาเปิด vLLM ใหม่)

```bash
echo load > ~/hw/PHASE
for c in c1 c2 c3; do
  bash serve/start_vllm.sh start $c && bash serve/nginx_ctl.sh use $c && \
  $P loadgen/loadgen.py --config $c --manifest ~/hidden_eval/manifest.csv --images ~/hidden_eval
done
$P loadgen/summarize.py --raw ~/hw/results/serving/loadgen_raw.jsonl --output ~/hw/results/serving/summary.json
```

ระหว่าง c3 ส่งงานผ่านเว็บแล้วอัด `gpu-load.gif` · c3 ที่ 512 ผู้ใช้อาจไม่ผ่าน SLO ซึ่งเป็นเรื่องปกติ

## 6 · Failover (`failover` · ~3 นาที)

```bash
echo failover > ~/hw/PHASE
bash serve/start_vllm.sh start c3 && bash serve/nginx_ctl.sh use c3
$P loadgen/failover.py --capacity <c3.capacity จาก summary.json> --manifest ~/hidden_eval/manifest.csv --images ~/hidden_eval \
  --stop-command "bash serve/start_vllm.sh kill 8002" --start-command "bash serve/start_vllm.sh start-port 8002"
$P loadgen/summarize.py --raw ~/hw/results/serving/loadgen_raw.jsonl --output ~/hw/results/serving/summary.json \
  --failover-timeline ~/hw/results/serving/failover_timeline.json
```

อัด `gpu-failover.gif` ช่วงวินาทีที่ 25-45

## 7 · ก่อนปิดเครื่อง

- เขียน `results/train/COMPARE.md` และ `results/serving/SERVING.md` **บนเครื่องที่เช่า** ให้ sha256 อยู่ใน heartbeat
- รวม timelapse เป็น `train.mp4` / `eval.mp4` วางที่ `~/evidence/evidence/live/timelapse/`
- `bash serve/start_vllm.sh stop; bash serve/nginx_ctl.sh stop`

## 8 · ปิดงาน (`teardown`) ตามสเปกขั้นที่ 7

`echo teardown > ~/hw/PHASE` → `vast_instance_end.json` → คัดลอก `~/hw/results/` กลับโดยไม่แก้ → รอ push รอบสุดท้าย → ลบเครื่อง → `instances_empty.txt` → วิดีโอย้อนตรวจภายใน 60 นาที → บิล CSV หลัง 1-24 ชั่วโมง → push ไฟล์ปิดงาน → ลบ token → `results/cost.md` → tag `hw-final` + Release `adapter.tar.gz`

## ความเสี่ยงที่ยังทดสอบไม่ได้

- vLLM จริง: เปิดเครื่อง · LoRA กับ Qwen3-VL · หน่วยความจำที่ 0.90 บนการ์ด 24 GB (ตรวจ flag กับซอร์ส vLLM 0.35 แล้ว)
- token จริงของ vLLM ที่ประกอบเป็นค่า `label` ถ้าไม่ตรง สคริปต์จะแจ้ง "logprobs do not align"
- เทรน 2 GPU (DDP/NCCL) และหน่วยความจำที่ batch 4 · เวลาเทรนจริง
- หน้า Vast.ai จริงกับการเบลอ · พอร์ตที่ Vast map ให้ 8080
