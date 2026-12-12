#!/usr/bin/env bash
set -euo pipefail

# Start the two StormEye replicas. Set ADAPTER to the local LoRA adapter path.
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ADAPTER="${ADAPTER:-${SCRIPT_DIR}/adapter}"
VLLM_BIN="${VLLM_BIN:-vllm}"
mkdir -p "${HOME}/hw/results/serving"

if [[ ! -d "$ADAPTER" ]]; then
  echo "LoRA adapter directory not found: $ADAPTER (set ADAPTER to its path)" >&2
  exit 1
fi

start_replica() {
  local gpu="$1" port="$2"
  CUDA_VISIBLE_DEVICES="$gpu" "$VLLM_BIN" serve "${BASE_MODEL:-Qwen/Qwen3-VL-2B-Instruct}" \
    --host 0.0.0.0 --port "$port" \
    --enable-lora --lora-modules "stormeye=$ADAPTER" \
    --served-model-name base --max-num-seqs 256 \
    --gpu-memory-utilization 0.90 --max-logprobs 1
}

start_replica 0 8001 &
pid0=$!
start_replica 1 8002 &
pid1=$!
trap 'kill "$pid0" "$pid1" 2>/dev/null || true' EXIT INT TERM
wait -n "$pid0" "$pid1"
