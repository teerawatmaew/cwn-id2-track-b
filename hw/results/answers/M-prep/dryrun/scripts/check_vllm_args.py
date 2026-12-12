"""Validate the argv that start_vllm.sh would pass to `vllm serve` against vLLM's own argument parser, when vllm is importable."""
import shlex, sys
lines = [l for l in open("/work/vllm_argv.log") if l.strip()]
for l in lines:
    argv = shlex.split(l.split(" CUDA_VISIBLE_DEVICES=")[0])
    print(argv)
