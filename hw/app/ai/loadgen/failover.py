#!/usr/bin/env python3
"""Run a 90-second failover load, stopping GPU 1 at second 30."""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import signal
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

APP_ROOT = Path(__file__).resolve().parents[2]
NONCE_PATH = APP_ROOT / "hw" / "nonce.txt"
LEVELS = (1, 2, 4, 8, 16, 32, 64, 128, 256, 512)


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def nonce() -> str:
    value = os.getenv("NONCE", "").strip()
    if not value and NONCE_PATH.is_file():
        value = NONCE_PATH.read_text(encoding="utf-8").strip()
    if not value:
        raise RuntimeError("Set NONCE or provide hw/nonce.txt")
    return value


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--images", type=Path, required=True)
    parser.add_argument("--raw", type=Path, default=APP_ROOT / "results" / "serving" / "loadgen_raw.jsonl")
    parser.add_argument("--timeline", type=Path, default=APP_ROOT / "results" / "serving" / "failover_timeline.json")
    parser.add_argument("--capacity", type=int, required=True, help="measured c3 capacity")
    parser.add_argument("--api", default="http://127.0.0.1:8080")
    parser.add_argument("--api-key", default=os.getenv("AI_API_KEY", "hw-mock-key"))
    parser.add_argument("--stop-command", required=True, help="shell command to stop GPU 1 vLLM (port 8002)")
    parser.add_argument("--start-command", help="optional shell command to start GPU 1 again after 90 seconds")
    parser.add_argument("--timeout", type=float, default=60)
    args = parser.parse_args()
    n_users = max(1, args.capacity // 2)
    stopped: list[str] = []
    t0_wall, t0_mono = time.time(), time.monotonic()
    timeline = {"tag": os.getenv("STUDENT_TAG", ""), "t0_utc": now_iso(),
                "stop_utc": None, "restart_utc": None, "stopped_upstreams": stopped,
                "n_users": n_users}
    args.timeline.parent.mkdir(parents=True, exist_ok=True)
    # Start the specified CLI and inject a supervisor interrupt at t=30 +/- 2 sec.
    command = [sys.executable, str(Path(__file__).with_name("loadgen.py")),
        "--manifest", str(args.manifest), "--images", str(args.images), "--output", str(args.raw),
        "--api", args.api, "--api-key", args.api_key, "--config", "failover",
        "--levels", str(n_users), "--warmup", "0", "--duration", "90", "--timeout", str(args.timeout)]
    process = subprocess.Popen(command)
    try:
        delay = max(0.0, 30.0 - (time.monotonic() - t0_mono))
        time.sleep(delay)
        completed = subprocess.run(args.stop_command, shell=True, check=False)
        if completed.returncode:
            raise RuntimeError(f"GPU 1 stop command exited {completed.returncode}")
        timeline["stop_utc"] = now_iso()
        # The assignment's GPU 1 endpoint is the 8002 replica.
        stopped.append("127.0.0.1:8002")
        args.timeline.write_text(json.dumps(timeline, indent=2) + "\n", encoding="utf-8")
        remaining = max(0.0, 90.0 - (time.monotonic() - t0_mono))
        time.sleep(remaining)
    finally:
        if process.poll() is None:
            try:
                # loadgen starts its own 90-second window just after the supervisor;
                # let that measured window finish before using the interrupt fallback.
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.send_signal(signal.SIGINT)
                try:
                    process.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()
        if args.start_command:
            subprocess.run(args.start_command, shell=True, check=False)
        timeline["restart_utc"] = now_iso()
        args.timeline.write_text(json.dumps(timeline, indent=2) + "\n", encoding="utf-8")
    if process.returncode not in (0, -signal.SIGINT):
        raise SystemExit(process.returncode)


if __name__ == "__main__":
    main()
