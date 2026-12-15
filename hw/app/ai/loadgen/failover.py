#!/usr/bin/env python3
"""Failover test on config c3 (README "Failover"): N_f closed-loop users for 90 s, no warm-up; second 0 = the
moment the users start; at second 30 the whole GPU 1 group (vLLM on :8002) is stopped and stays down until 90 s.

    NONCE=... STUDENT_TAG=hw-2b-<nonce6> AI_API_KEY=... python3 ai/loadgen/failover.py --capacity <c3 capacity> \
        --manifest ~/hidden_eval/manifest.csv --images ~/hidden_eval \
        --stop-command "bash ai/serve/start_vllm.sh kill 8002" \
        --start-command "bash ai/serve/start_vllm.sh start-port 8002"

The load runs in this process (loadgen.Runner/run_level), so t0_utc is exactly the failover level_start in
loadgen_raw.jsonl (config "failover") and the stop is scheduled from that same clock.
failover_timeline.json: tag · t0_utc · stop_utc · restart_utc · stopped_upstreams · n_users.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import subprocess
import sys
import threading
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from loadgen import RESULTS_ROOT, Runner, iso, next_run, order_ids, read_nonce, run_level  # noqa: E402


def write_json(path: Path, obj: dict) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(obj, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--images", type=Path, required=True)
    parser.add_argument("--raw", type=Path, default=RESULTS_ROOT / "serving" / "loadgen_raw.jsonl")
    parser.add_argument("--timeline", type=Path, default=RESULTS_ROOT / "serving" / "failover_timeline.json")
    parser.add_argument("--capacity", type=int, required=True, help="measured c3 capacity (summary.json c3.capacity)")
    parser.add_argument("--api", default="http://127.0.0.1:8080")
    parser.add_argument("--api-key", default=os.getenv("AI_API_KEY", "hw-mock-key"))
    parser.add_argument("--model", default="stormeye")
    parser.add_argument("--stop-command", required=True, help="shell command that stops the GPU 1 group (port 8002)")
    parser.add_argument("--start-command", help="optional shell command run after the 90 s to start GPU 1 again")
    parser.add_argument("--stopped-upstream", default="127.0.0.1:8002")
    parser.add_argument("--duration", type=float, default=90.0, help="(dry run only) total seconds, default 90")
    parser.add_argument("--stop-at", type=float, default=30.0, help="(dry run only) stop second, default 30")
    parser.add_argument("--max-tokens", type=int, default=128)
    parser.add_argument("--timeout", type=float, default=60)
    parser.add_argument("--image-size", type=int, default=None)
    parser.add_argument("--train-config", type=Path, default=RESULTS_ROOT / "train" / "train-config.json")
    args = parser.parse_args()
    args.output = args.raw

    n_users = max(1, args.capacity // 2)  # N_f = max(1, floor(capacity of c3 × 0.5))
    with args.manifest.open(newline="", encoding="utf-8") as stream:
        ids = order_ids([row["id"] for row in csv.DictReader(stream)], read_nonce())
    runner = Runner(args, ids, args.images)  # images are encoded before second 0
    run = next_run(args.raw, "failover", n_users)
    timeline = {"tag": runner.tag, "t0_utc": None, "stop_utc": None, "restart_utc": None,
                "stopped_upstreams": [], "n_users": n_users}
    args.timeline.parent.mkdir(parents=True, exist_ok=True)
    stop_errors: list[str] = []

    def stopper(level_start: float) -> None:
        time.sleep(max(0.0, level_start + args.stop_at - time.time()))
        timeline["stop_utc"] = iso(time.time())
        completed = subprocess.run(args.stop_command, shell=True, check=False)
        if completed.returncode:
            stop_errors.append(f"stop command exited {completed.returncode}")
        timeline["stopped_upstreams"] = [args.stopped_upstream]
        write_json(args.timeline, timeline)
        print(f"[failover] stopped {args.stopped_upstream} at {timeline['stop_utc']} "
              f"(t+{time.time() - level_start:.1f} s)", flush=True)

    def on_start(level_start: float) -> None:
        timeline["t0_utc"] = iso(level_start)
        write_json(args.timeline, timeline)
        print(f"[failover] t0 {timeline['t0_utc']} · {n_users} users · run {run}", flush=True)
        threading.Thread(target=stopper, args=(level_start,), daemon=True).start()

    try:
        level_start, rows = run_level(runner, "failover", n_users, run, 0.0, args.duration, on_start=on_start)
    finally:
        runner.close()
    if args.start_command:
        timeline["restart_utc"] = iso(time.time())
        subprocess.run(args.start_command, shell=True, check=False)
    write_json(args.timeline, timeline)

    from summarize import summarize_failover, timestamp

    result = summarize_failover(rows, level_start, timestamp(timeline["stop_utc"]) if timeline["stop_utc"] else None)
    print(json.dumps({"n_users": n_users, **result}, indent=2))
    if stop_errors:
        raise SystemExit("; ".join(stop_errors))


if __name__ == "__main__":
    main()
