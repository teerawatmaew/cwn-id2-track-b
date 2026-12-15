#!/usr/bin/env bash
# Rehearsal of RUNBOOK step 6 (our-machine side). SSH replaced by docker exec into the throwaway serving container.
set -euo pipefail
docker exec mc-gpu-b bash -c '. /root/env.sh && export P=/root/venv-train/bin/python && ( umask 077; declare -p HW NONCE STUDENT_TAG AI_API_KEY P VLLM_BIN | sed "s/^declare -x/export/;s/^declare --/export/" > ~/hw/private/env.sh )'
SSH="docker exec mc-gpu-b bash -c"
cd /tmp/gpub-scenes/hw/test/e2e
export BASE_URL=http://127.0.0.1:23430 OUT_DIR=/tmp/gpub-scenes/rehearsal PREFIX=rehearsal- META_DIR=/tmp/gpub-scenes/meta2
IMAGES_DIR=/tmp/gpub-scenes/hidden_eval FAILOVER_CMD="$SSH 'source ~/hw/private/env.sh && cd \$HW/app/ai && ~/venv-train/bin/python loadgen/failover.py \
  --capacity 8 --manifest ~/hidden_eval/manifest.csv --images ~/hidden_eval \
  --stop-command \"bash serve/start_vllm.sh kill 8002\" --start-command \"bash serve/start_vllm.sh start-port 8002\"'" \
  node gpu-scenes/scenes.mjs failover
