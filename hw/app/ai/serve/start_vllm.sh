#!/usr/bin/env bash
# StormEye vLLM replicas (track B): 1 replica per GPU. GPU 0 group -> 127.0.0.1:8001, GPU 1 group -> 127.0.0.1:8002.
# Each replica serves two model names from one copy of the weights:
#   base      = Qwen/Qwen3-VL-2B-Instruct without adapter   (Baseline, eval_hidden/eval_val "baseline")
#   stormeye  = the same base + LoRA adapter (--lora-modules) (trained model: Dispatcher, eval "trained", loadgen)
#
# usage: start_vllm.sh start c1|c2|c3        c1: GPU0 only, --max-num-seqs 1 (no batching)
#                                            c2: GPU0 only, continuous batching (--max-num-seqs $MAX_NUM_SEQS)
#                                            c3: GPU0 :8001 + GPU1 :8002, continuous batching (system config)
#        start_vllm.sh start-port 8001|8002 [max_num_seqs]   one replica (e.g. bring GPU 1 back after failover)
#        start_vllm.sh stop [8001|8002]      stop one group (default: both); TERM then KILL the whole process group
#        start_vllm.sh kill 8002             failover: SIGKILL the GPU 1 group immediately
#        start_vllm.sh status
#        start_vllm.sh print c1|c2|c3        print the exact commands only (no GPU needed)
# env:   ADAPTER (default ~/hw/results/train/weights/adapter) · BASE_MODEL · VLLM_BIN · MAX_NUM_SEQS (256)
#        GPU_UTIL (0.90) · MAX_MODEL_LEN (4096) · READY_TIMEOUT (600 s) · HF_HUB_OFFLINE (1: weights cached in setup)
set -euo pipefail

ADAPTER="${ADAPTER:-$HOME/hw/results/train/weights/adapter}"
BASE_MODEL="${BASE_MODEL:-Qwen/Qwen3-VL-2B-Instruct}"
VLLM_BIN="${VLLM_BIN:-vllm}"
MAX_NUM_SEQS="${MAX_NUM_SEQS:-256}"
GPU_UTIL="${GPU_UTIL:-0.90}"
MAX_MODEL_LEN="${MAX_MODEL_LEN:-4096}"
READY_TIMEOUT="${READY_TIMEOUT:-600}"
RUN_DIR="${RUN_DIR:-$HOME/hw/run}"
LOG_DIR="${LOG_DIR:-$HOME/hw/logs}"
export HF_HUB_OFFLINE="${HF_HUB_OFFLINE:-1}"

gpu_of() { case "$1" in 8001) echo 0 ;; 8002) echo 1 ;; *) echo "unknown port $1 (use 8001 or 8002)" >&2; exit 2 ;; esac; }

lora_rank() {  # max-lora-rank must be >= the adapter rank (vLLM accepts 1,8,16,32,64,...)
  python3 - "$ADAPTER/adapter_config.json" <<'PY' 2>/dev/null || echo 16
import json, sys
r = int(json.load(open(sys.argv[1]))["r"])
print(next(v for v in (8, 16, 32, 64, 128, 256) if v >= r))
PY
}

replica_cmd() {  # port max_num_seqs -> the vllm command line, one argument per line
  local port="$1" seqs="$2"
  printf '%s\n' "$VLLM_BIN" serve "$BASE_MODEL" \
    --host 127.0.0.1 --port "$port" \
    --served-model-name base \
    --enable-lora --max-loras 1 --max-lora-rank "$(lora_rank)" --lora-modules "stormeye=$ADAPTER" \
    --max-num-seqs "$seqs" --gpu-memory-utilization "$GPU_UTIL" \
    --max-model-len "$MAX_MODEL_LEN" --limit-mm-per-prompt '{"image":1,"video":0}'
}

start_replica() {  # port max_num_seqs
  local port="$1" seqs="$2" gpu; gpu="$(gpu_of "$port")"
  [[ -d "$ADAPTER" ]] || { echo "LoRA adapter directory not found: $ADAPTER (set ADAPTER)" >&2; exit 1; }
  if curl -sf -o /dev/null "http://127.0.0.1:$port/health"; then echo "port $port already serving"; return 0; fi
  mkdir -p "$RUN_DIR" "$LOG_DIR"
  mapfile -t cmd < <(replica_cmd "$port" "$seqs")
  echo "[$(date -u +%FT%TZ)] GPU $gpu :$port max-num-seqs $seqs" | tee -a "$LOG_DIR/vllm_$port.log"
  # setsid: the replica gets its own process group, so `stop` also kills the EngineCore child that holds the GPU.
  CUDA_VISIBLE_DEVICES="$gpu" setsid nohup "${cmd[@]}" >> "$LOG_DIR/vllm_$port.log" 2>&1 < /dev/null &
  echo $! > "$RUN_DIR/vllm_$port.pid"
  echo "$seqs" > "$RUN_DIR/vllm_$port.seqs"
}

wait_ready() {  # ports...
  local port t0=$SECONDS
  for port in "$@"; do
    until curl -sf -o /dev/null "http://127.0.0.1:$port/health"; do
      local pid; pid="$(cat "$RUN_DIR/vllm_$port.pid" 2>/dev/null || echo 0)"
      if ! kill -0 "$pid" 2>/dev/null; then echo "replica :$port died, see $LOG_DIR/vllm_$port.log" >&2; tail -20 "$LOG_DIR/vllm_$port.log" >&2; exit 1; fi
      (( SECONDS - t0 > READY_TIMEOUT )) && { echo "replica :$port not ready after ${READY_TIMEOUT}s" >&2; exit 1; }
      sleep 2
    done
    echo "ready :$port after $(( SECONDS - t0 )) s · models: $(curl -s "http://127.0.0.1:$port/v1/models" | python3 -c 'import json,sys; print(",".join(m["id"] for m in json.load(sys.stdin)["data"]))')"
  done
}

stop_port() {  # port [now]: "now" = SIGKILL the whole group at once (failover: the replica dies at second 30)
  local port="$1" pid pidfile="$RUN_DIR/vllm_$1.pid"
  [[ -f "$pidfile" ]] || { echo "no pid file for :$port"; return 0; }
  pid="$(cat "$pidfile")"
  if [[ "${2:-}" != now ]]; then
    kill -TERM -- "-$pid" 2>/dev/null || true
    for _ in 1 2 3 4 5 6 7 8 9 10; do kill -0 -- "-$pid" 2>/dev/null || break; sleep 0.5; done
  fi
  kill -KILL -- "-$pid" 2>/dev/null || true
  for _ in 1 2 3 4 5 6 7 8 9 10; do kill -0 -- "-$pid" 2>/dev/null || break; sleep 0.2; done
  rm -f "$pidfile"
  echo "[$(date -u +%FT%T.%3NZ)] stopped :$port (process group $pid)" | tee -a "$LOG_DIR/vllm_$port.log"
}

mode_ports() {  # mode -> "port seqs" lines
  case "$1" in
    c1) echo "8001 1" ;;
    c2) echo "8001 $MAX_NUM_SEQS" ;;
    c3) echo "8001 $MAX_NUM_SEQS"; echo "8002 $MAX_NUM_SEQS" ;;
    *) echo "unknown mode $1 (c1|c2|c3)" >&2; exit 2 ;;
  esac
}

case "${1:-}" in
  start)
    mode="${2:?mode c1|c2|c3}"
    # a different config must start from clean GPUs (c1 -> c2 changes --max-num-seqs on the same port)
    for p in 8001 8002; do
      want="$(mode_ports "$mode" | awk -v p="$p" '$1==p{print $2}')"
      have="$(cat "$RUN_DIR/vllm_$p.seqs" 2>/dev/null || true)"
      if [[ -f "$RUN_DIR/vllm_$p.pid" && "$want" != "$have" ]]; then stop_port "$p"; fi
    done
    ports=()
    while read -r p s; do start_replica "$p" "$s"; ports+=("$p"); done < <(mode_ports "$mode")
    echo "$mode" > "$RUN_DIR/mode"
    wait_ready "${ports[@]}" ;;
  start-port)
    port="${2:?port}"; start_replica "$port" "${3:-$MAX_NUM_SEQS}"; wait_ready "$port" ;;
  stop)
    if [[ -n "${2:-}" ]]; then stop_port "$2"; else stop_port 8001; stop_port 8002; fi ;;
  kill)  # failover: SIGKILL the whole GPU group now (API server + EngineCore), GPU memory is freed at once
    stop_port "${2:?port}" now ;;
  status)
    for p in 8001 8002; do
      if curl -sf -o /dev/null "http://127.0.0.1:$p/health"; then echo ":$p up (max-num-seqs $(cat "$RUN_DIR/vllm_$p.seqs" 2>/dev/null))"; else echo ":$p down"; fi
    done ;;
  print)
    while read -r p s; do
      mapfile -t cmd < <(replica_cmd "$p" "$s")
      printf 'CUDA_VISIBLE_DEVICES=%s' "$(gpu_of "$p")"; printf ' %q' "${cmd[@]}"; echo
    done < <(mode_ports "${2:?mode c1|c2|c3}") ;;
  *) sed -n "2,17p" "$0"; exit 2 ;;
esac
