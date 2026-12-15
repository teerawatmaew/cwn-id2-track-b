# คู่มือรันวันเช่าเครื่อง · แทร็ก B ข้อ 6 StormEye (ร่าง · ซ้อมบน CPU แล้ว)

ของวัน T0 ได้ครบแล้ว (15 ธ.ค. 2569): nonce `hnatbhhwby9n` · ชุดแจก `05_Final_Homework/t0_kit/` ใน repository ของวิชา (`recorder.py` 1.0-rc1 · `hidden_eval_p06_stormeye.zip` 200 ภาพ) · `hw_checker precheck` ยกเลิกแล้ว ใช้รายการ "ตรวจตัวเองก่อนส่ง" แทน
ทุกคำสั่งในหน้านี้ซ้อมด้วย nonce ปลอม `dryrun000000` แล้ว ยกเว้น vLLM จริงและการเทรน 2 GPU ซึ่งต้องใช้ GPU · ผลซ้อมอยู่ที่ [dryrun/](dryrun/)

## 0 · ก่อนเช่า (เครื่องเรา)

| ลำดับ | ทำอะไร | ตรวจว่า |
|---|---|---|
| 0.1 | สร้าง branch `evidence-live` แบบ orphan มีไฟล์ `evidence/live/TAG` = `hw-2b-<nonce6>` แล้ว push 1 ครั้ง | เห็น branch บน GitHub |
| 0.2 | สร้าง fine-grained token `hw-evidence-2b` (7 วัน · repository นี้เท่านั้น · Contents: Read and write) เก็บใน `.env` นอก repo ชื่อ `GH_EVIDENCE_TOKEN` | ไม่อยู่ใน `git status` |
| 0.3 | คัดลอก `t0_kit/recorder.py` และ `t0_kit/hidden_eval/hidden_eval_p06_stormeye.zip` · ตรวจ `sha256sum` กับ `t0_kit/SHA256SUMS.txt` | recorder `954d3c36…f4d3a` · zip `bf57aa61…e578` (ตรวจบนเครื่องเราแล้ว 15 ธ.ค. ตรงทั้งคู่ · zip มี 200 ภาพ `<id>.jpg` + `manifest.csv` sha ตรง 200/200) |
| 0.4 | ล็อกอิน Vast.ai ด้วยตัวเองใน Playwright แล้วเก็บ storage state นอก repo | ไม่อยู่ใน repo |
| 0.5 | ตั้ง `.env` ของเว็บ: `STUDENT_TAG=hw-2b-<nonce6>` · `AI_API_KEY=<ค่าลับใหม่>` · `GIT_COMMIT=$(git rev-parse --short HEAD)` | `build-stamp` แสดงป้ายใหม่และ commit 7 หลัก (ไม่ใช่ `dev`) |
| 0.6 | เลือกเครื่อง: 1 เครื่อง GPU รุ่นเดียวกัน 2 ใบ VRAM ≥ 24 GB · disk ≥ 60 GB (venv 2 ชุด + โมเดล) · เปิดพอร์ต 8080 · label = `hw-2b-hnatbh` · image `pytorch/pytorch:<รุ่น>-cuda12.x-cudnn9-runtime` (ไม่ใช้ `vastai/pytorch` เพราะ CUDA Error 804 บน GeForce) · ราคา `dph_total` ยังไม่รวมค่า disk | ต้องให้ผู้ใช้อนุมัติก่อนเช่า |

## 1 · เปิดเครื่องและ recorder (`setup` · ~15-20 นาที)

```bash
# เก็บ vast_instance_start.json (ลบ extra_env · jupyter_token · onstart · ssh_key ก่อน)
export GH_EVIDENCE_TOKEN=github_pat_...      # พิมพ์ใน shell เท่านั้น
git clone --branch evidence-live --single-branch \
  https://x-access-token:${GH_EVIDENCE_TOKEN}@github.com/teerawatmaew/cwn-id2-track-b.git ~/evidence
mkdir -p ~/hw/results/quality && echo setup > ~/hw/PHASE
nohup python3 recorder.py --nonce "$NONCE" --examinee 2b \
  --repo ~/evidence --watch ~/hw/results --phase-file ~/hw/PHASE > ~/recorder.log 2>&1 &
echo $! > ~/recorder.pid; sleep 5; head -1 ~/recorder.log   # ถ้าขึ้น instance_id=None ให้ kill แล้วเปิดใหม่พร้อม --instance-id <id>
cp vast_instance_start.json ~/evidence/evidence/live/

git clone https://github.com/teerawatmaew/cwn-id2-track-b.git ~/repo   # หรือ scp โฟลเดอร์ hw/app
export HW=~/repo/hw NONCE=hnatbhhwby9n STUDENT_TAG=hw-2b-${NONCE:0:6} AI_API_KEY=<ค่าเดียวกับ .env ของเว็บ>
echo $NONCE > ~/hw/nonce.txt
apt-get update && apt-get install -y nginx      # NGINX 1.18 ขึ้นไปใช้ได้ (แก้ 15 ธ.ค.)
python3 -m venv ~/venv-train && ~/venv-train/bin/pip install -r $HW/app/ai/train/requirements.txt
python3 -m venv ~/venv-vllm  && ~/venv-vllm/bin/pip install vllm        # แยก venv
export P=~/venv-train/bin/python VLLM_BIN=~/venv-vllm/bin/vllm
$P -c "import torch;print(torch.cuda.is_available(), torch.cuda.device_count())"   # ต้องได้ True 2 ก่อนเข้าช่วง train
( umask 077; mkdir -p ~/hw/private; declare -p HW NONCE STUDENT_TAG AI_API_KEY P VLLM_BIN | sed 's/^declare -x/export/;s/^declare --/export/' > ~/hw/private/env.sh )  # ให้ ssh จากเครื่องเรา (ฉาก failover) ใช้ค่าเดียวกัน
$P -c "from huggingface_hub import snapshot_download as s; s('Qwen/Qwen3-VL-2B-Instruct')"   # โหลดก่อน ไม่กินเวลาเทรน
cd $HW/app/ai/train && $P prepare_data.py              # train 4000 · val 500 · ไม่แตะลำดับที่ห้าม
# scp hidden_eval_p06_stormeye.zip ขึ้นเครื่อง แล้วแตกที่ ~/ → ~/hidden_eval/ (ภาพ <id>.jpg 200 ไฟล์ + manifest.csv · นอก results/)
cd ~ && sha256sum hidden_eval_p06_stormeye.zip && unzip -q hidden_eval_p06_stormeye.zip && ls hidden_eval | wc -l && cd -   # bf57aa61… · 201
cp ~/hidden_eval/manifest.csv ~/hw/results/quality/
STUDENT_TAG=$STUDENT_TAG NONCE=$NONCE nohup $P $HW/app/dashboard/server.py > ~/hw-dashboard.log 2>&1 &
```

ไฟล์ที่ได้: `results/train/split.json` · `prompt.md` · `DATA-CARD.md` (ภาพอยู่ที่ `~/hw/data` ไม่อยู่ใน results)

เครื่องเรา: `ssh -L 8765:127.0.0.1:8765 ...` แล้วเปิด `hw/app/dashboard/capture.js` ด้วย `VAST_STATE` · `SCP_TARGET` · `SCP_PORT` · ดูภาพแรกด้วยตาว่าเบลออีเมล ยอดเงิน และ API key แล้ว

## 2 · เทรน LoRA (`train` · ≤ 60 นาที · หยุดเองที่ 52 นาที ตัดแข็งที่ 58 · คาด 10-25 นาที)

```bash
echo train > ~/hw/PHASE
nvidia-smi --query-gpu=index,memory.used --format=csv   # GPU ต้องว่าง (ไม่มี VLLM::EngineCore ค้าง)
cd $HW/app/ai/train && ~/venv-train/bin/torchrun --nproc_per_node 2 train_lora.py   # ไม่ตั้ง HF_HUB_OFFLINE=1 ตามคำแนะนำผู้สอน (transformers 5) · train_lora.py ใช้ warmup ของตัวเอง ไม่ผ่าน TrainingArguments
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

เครื่องเรา (ซ้อมบน CPU แล้ว ผลที่ [../C-prep/rehearsal-b/](../C-prep/rehearsal-b/)):

```bash
# .env ของเว็บ: AI_MODE=gpu · AI_BASE_URL=http://<ip>:<พอร์ตที่ Vast map ให้ 8080> · AI_API_KEY ค่าเดียวกัน · VAST_INSTANCE_ID=<id> · GIT_COMMIT=<short>
cd hw/app && docker compose up -d --build db web && cd ../test/e2e      # โหมด GPU ไม่ต้องใช้ nginx/mock-ai ของเครื่องเรา
export BASE_URL=http://127.0.0.1:3430 SSH="ssh -p <port> root@<ip>"
NONCE=hnatbhhwby9n python3 ../../app/ai/deploy/c1_items.py --manifest <hidden_eval>/manifest.csv --images <hidden_eval> --out /tmp/c1-items
ITEMS_DIR=/tmp/c1-items node gpu-scenes/scenes.mjs e2e                  # -> hw/evidence/gif/gpu-e2e.gif · พิมพ์ batch id
python3 ../../app/ai/deploy/e2e_report.py --base-url $BASE_URL --batch <batch id> \
  --nginx-log-cmd "$SSH cat /root/hw/results/serving/nginx_access.log" --output /tmp/E2E.md   # exit 0 = ผ่านทุกข้อ
scp -P <port> /tmp/E2E.md root@<ip>:/root/hw/results/deploy/E2E.md     # mkdir -p ~/hw/results/deploy ก่อน
```

สคริปต์ฉากตรวจเอง (exit 1 ถ้าขาด): 10 รายการได้สถานะ · `request_id` 32 hex · มีทั้ง :8001 และ :8002 · `/telemetry` 2 แถว `up` · `build-stamp` ครบ

## 5 · วัดความจุ 3 แบบ (`load` · ~35-45 นาที รวมเวลาเปิด vLLM ใหม่)

```bash
echo load > ~/hw/PHASE
for c in c1 c2 c3; do
  bash serve/start_vllm.sh start $c && bash serve/nginx_ctl.sh use $c && \
  $P loadgen/loadgen.py --config $c --manifest ~/hidden_eval/manifest.csv --images ~/hidden_eval
done
$P loadgen/summarize.py --raw ~/hw/results/serving/loadgen_raw.jsonl --output ~/hw/results/serving/summary.json
```

ระหว่าง c3 (หลัง loadgen c3 เริ่มยิงแล้ว ระดับไหนก็ได้) ที่เครื่องเรา: `IMAGES_DIR=<hidden_eval> node gpu-scenes/scenes.mjs load` → `gpu-load.gif` · สคริปต์ส่งงานผ่านเว็บเองระหว่างอัด เพราะ `/telemetry` ไม่นับคำขอของ loadgen · c3 ที่ 512 ผู้ใช้อาจไม่ผ่าน SLO ซึ่งเป็นเรื่องปกติ

## 6 · Failover (`failover` · ~3 นาที)

```bash
echo failover > ~/hw/PHASE
bash serve/start_vllm.sh start c3 && bash serve/nginx_ctl.sh use c3
# เครื่องเรา: ฉากเรียก failover.py ทาง ssh เอง อัด /telemetry วินาทีที่ 25-45 และส่งงานผ่านเว็บตั้งแต่วินาทีที่ 0
IMAGES_DIR=<hidden_eval> FAILOVER_CMD="$SSH 'source ~/hw/private/env.sh && cd \$HW/app/ai && ~/venv-train/bin/python loadgen/failover.py \
  --capacity <c3.capacity> --manifest ~/hidden_eval/manifest.csv --images ~/hidden_eval \
  --stop-command \"bash serve/start_vllm.sh kill 8002\" --start-command \"bash serve/start_vllm.sh start-port 8002\"'" \
  node gpu-scenes/scenes.mjs failover                                   # -> gpu-failover.gif · รอ failover.py จบเอง
# (หรือรัน failover.py บนเครื่องที่เช่าตามเดิม แล้วที่เครื่องเรา TIMELINE_CMD="$SSH cat /root/hw/results/serving/failover_timeline.json" node gpu-scenes/scenes.mjs failover ก่อนเริ่ม)
$P loadgen/summarize.py --raw ~/hw/results/serving/loadgen_raw.jsonl --output ~/hw/results/serving/summary.json \
  --failover-timeline ~/hw/results/serving/failover_timeline.json
```


## 7 · ก่อนปิดเครื่อง

- เขียน `results/train/COMPARE.md` และ `results/serving/SERVING.md` **บนเครื่องที่เช่า** ให้ sha256 อยู่ใน heartbeat
- รวม timelapse เป็น `train.mp4` / `eval.mp4` วางที่ `~/evidence/evidence/live/timelapse/`
- `bash serve/start_vllm.sh stop; bash serve/nginx_ctl.sh stop` แล้ว `nvidia-smi` ตรวจว่าไม่มี `VLLM::EngineCore` ค้าง
- `loadgen_raw.jsonl` · `nginx_access.log` · `nginx_error.log` ที่เกิน 50 MB ให้ `gzip -k` ก่อน commit (sha256 ใน heartbeat ยังเป็นของไฟล์ดิบ)
- `COMPARE.md` ระบุ `id` ของชุดวัดผลลับที่ดูด้วยตาแล้วโมเดลตอบผิด ไม่เกิน 10 และอย่างน้อย 3 (เกณฑ์ M4b ใหม่: ≥ 80% ต้องผิดจริง ให้เลือกเฉพาะที่มั่นใจ)

## 8 · ปิดงาน (`teardown`) ตามสเปกขั้นที่ 7

`echo teardown > ~/hw/PHASE` → `vast_instance_end.json` → คัดลอก `~/hw/results/` กลับโดยไม่แก้ → ปิด recorder ด้วย `kill $(cat ~/recorder.pid)` (ห้าม `kill -9`) แล้วรอ `~/recorder.log` ขึ้น `exit on signal ... final_push=ok` → ลบเครื่อง → `instances_empty.txt` → วิดีโอย้อนตรวจภายใน 60 นาที → บิล CSV หลัง 1-24 ชั่วโมง → push ไฟล์ปิดงาน → ลบ token → `results/cost.md` → tag `hw-final` + Release `adapter.tar.gz`

## ความเสี่ยงที่ยังทดสอบไม่ได้

- vLLM จริง: เปิดเครื่อง · LoRA กับ Qwen3-VL · หน่วยความจำที่ 0.90 บนการ์ด 24 GB (ตรวจ flag กับซอร์ส vLLM 0.35 แล้ว)
- token จริงของ vLLM ที่ประกอบเป็นค่า `label` ถ้าไม่ตรง สคริปต์จะแจ้ง "logprobs do not align"
- เทรน 2 GPU (DDP/NCCL) และหน่วยความจำที่ batch 4 · เวลาเทรนจริง
- พอร์ตที่ Vast map ให้ 8080 · หน้า Vast ตอนมีเครื่องรันอยู่ (ทดสอบการเบลอกับหน้าจริงแล้ว 15 ธ.ค. เฉพาะตอนไม่มีเครื่อง · [ภาพทดสอบ](../C-prep/capture-test/dashboard-with-vast-blurred.jpg))
- ฉาก `gpu-failover.gif`: หน้า `/telemetry` นับเฉพาะคำขอของเว็บ GPU 1 จะเป็น `down` ได้ต้องมีงานของเว็บค้างที่ :8002 ตอนวินาทีที่ 30 (สคริปต์ส่งงานต่อเนื่องให้ · ซ้อม 2 รอบ `down` ที่ t+30.6 และ t+30.5 วินาที) ถ้าสคริปต์แจ้ง "GPU1 never shown down" ให้เพิ่ม `FEED_MAX_PENDING`
