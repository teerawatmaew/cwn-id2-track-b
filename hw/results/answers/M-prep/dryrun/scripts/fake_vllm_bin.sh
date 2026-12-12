#!/usr/bin/env bash
# Stand-in for the `vllm` binary used by start_vllm.sh (VLLM_BIN): records the exact argv, then runs fake_vllm.py.
printf '%q ' "$@" >> /work/vllm_argv.log; echo " CUDA_VISIBLE_DEVICES=$CUDA_VISIBLE_DEVICES HF_HUB_OFFLINE=$HF_HUB_OFFLINE" >> /work/vllm_argv.log
port=""; seqs=256; prev=""
for x in "$@"; do case "$prev" in --port) port=$x ;; --max-num-seqs) seqs=$x ;; esac; prev=$x; done
exec python /work/scripts/fake_vllm.py --port "$port" --max-num-seqs "$seqs"
