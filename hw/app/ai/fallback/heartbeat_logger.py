#!/usr/bin/env python3
"""Fallback evidence logger, used ONLY if the instructor's recorder.py is not distributed.

This is NOT the instructor's recorder.py. It writes the same line format as the recorder output
seen in the course examples (example/*/evidence/live/heartbeat.jsonl) so the evidence stays
readable, and it marks itself with recorder_version = "fallback-own-<version>" and its own sha256.
The use of this file must be disclosed in DELIVERY.md.

What it does (same contract as the spec, section "ระบบหลักฐาน"):
  * one line every 60 s, every 5 s while phase is eval / load / failover
  * each line: UTC time, nonce, tag, instance id + label, every GPU (uuid, name, util, memory, power,
    temperature) read with /usr/bin/nvidia-smi (full path; sha256 of the binary and of
    /proc/driver/nvidia/gpus/*/information), phase, sha256 of files under --watch and under
    <repo>/evidence/live that were created or changed since the previous line, prev_hash
  * a "phase" line as soon as the phase file changes
  * git commit + push of evidence/live every 10 minutes (failed pushes are retried next round)
  * on SIGTERM / SIGINT: a "stop" line and a final push

usage (on the rented machine, first job after cloning the evidence-live branch):
  nohup python3 heartbeat_logger.py --nonce "$NONCE" --examinee 2a --repo ~/evidence \
      --watch ~/hw/results --phase-file ~/hw/PHASE > ~/recorder.log 2>&1 &
"""
from __future__ import annotations

import argparse
import datetime as dt
import glob
import hashlib
import json
import os
import signal
import socket
import subprocess
import sys
import time
from pathlib import Path

VERSION = "fallback-own-1.0"
FAST_PHASES = {"eval", "load", "failover"}
ZERO_HASH = "0" * 64


def utc_now() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def sha256_file(path: Path) -> str | None:
    h = hashlib.sha256()
    try:
        with path.open("rb") as fh:
            for chunk in iter(lambda: fh.read(1 << 20), b""):
                h.update(chunk)
    except OSError:
        return None
    return h.hexdigest()


def read_gpus(nvidia_smi: str) -> tuple[str, list[dict]]:
    if not Path(nvidia_smi).exists():
        return "none", []
    fields = "index,uuid,name,utilization.gpu,memory.used,memory.total,power.draw,temperature.gpu"
    try:
        out = subprocess.run([nvidia_smi, f"--query-gpu={fields}", "--format=csv,noheader,nounits"],
                             capture_output=True, text=True, timeout=20, check=True).stdout
    except (subprocess.SubprocessError, OSError) as exc:
        return f"error: {exc.__class__.__name__}", []

    def num(value: str, kind=float):
        try:
            return kind(float(value))
        except ValueError:
            return None

    gpus = []
    for line in out.strip().splitlines():
        p = [x.strip() for x in line.split(",")]
        if len(p) < 8:
            continue
        gpus.append({"index": num(p[0], int), "uuid": p[1], "name": p[2], "util_pct": num(p[3], int),
                     "mem_used_mb": num(p[4], int), "mem_total_mb": num(p[5], int),
                     "power_w": num(p[6]), "temp_c": num(p[7], int)})
    return "nvidia-smi", gpus


class Logger:
    def __init__(self, args: argparse.Namespace) -> None:
        self.args = args
        self.repo = args.repo.expanduser().resolve()
        self.watch = args.watch.expanduser().resolve()
        self.live = self.repo / "evidence" / "live"
        self.live.mkdir(parents=True, exist_ok=True)
        self.hb = self.live / "heartbeat.jsonl"
        self.tag = args.tag or f"hw-{args.examinee}-{args.nonce[:6]}"
        self.seq = 0
        self.prev = ZERO_HASH
        self.known: dict[str, str] = {}
        self.last_push: str | None = None
        self.last_push_mono = time.monotonic()
        self.phase = self.read_phase()
        self.self_sha = sha256_file(Path(__file__).resolve())
        self.smi_sha = sha256_file(Path(args.nvidia_smi))
        self.proc_sha = {p: sha256_file(Path(p)) for p in sorted(glob.glob("/proc/driver/nvidia/gpus/*/information"))}
        if self.hb.exists():  # resume the chain after a restart instead of starting a new one
            lines = self.hb.read_text(encoding="utf-8").splitlines()
            if lines:
                self.prev = hashlib.sha256(lines[-1].encode("utf-8")).hexdigest()
                self.seq = json.loads(lines[-1]).get("seq", len(lines) - 1) + 1

    def read_phase(self) -> str:
        try:
            return self.args.phase_file.expanduser().read_text(encoding="utf-8").strip() or "setup"
        except OSError:
            return "setup"

    def scan(self) -> tuple[dict[str, str], list[str]]:
        current: dict[str, str] = {}
        roots = [(self.watch, self.watch.parent), (self.live, self.repo)]
        for root, base in roots:
            if not root.exists():
                continue
            for path in root.rglob("*"):
                if not path.is_file() or path == self.hb or ".git" in path.parts:
                    continue
                key = path.relative_to(base).as_posix()
                stat = path.stat()
                cached = self.known.get(key)
                sig = f"{stat.st_size}:{stat.st_mtime_ns}"
                if cached and cached.startswith(sig + "|"):
                    current[key] = cached
                    continue
                digest = sha256_file(path)
                if digest:
                    current[key] = f"{sig}|{digest}"
        changed = {k: v.split("|", 1)[1] for k, v in current.items()
                   if self.known.get(k, "").split("|", 1)[-1] != v.split("|", 1)[1]}
        removed = sorted(set(self.known) - set(current))
        self.known = current
        return changed, removed

    def write(self, event: str) -> None:
        files, removed = self.scan()
        source, gpus = read_gpus(self.args.nvidia_smi)
        line = {
            "event": event, "examinee": self.args.examinee, "files": files, "files_removed": removed,
            "gpu_proc_info_sha256": self.proc_sha, "gpu_source": source, "gpus": gpus,
            "hostname": socket.gethostname(), "instance_id": self.args.instance_id,
            "instance_label": self.args.instance_label or self.tag, "last_push": self.last_push,
            "nonce": self.args.nonce, "nvidia_smi_sha256": self.smi_sha, "phase": self.phase,
            "prev_hash": self.prev, "recorder_sha256": self.self_sha, "recorder_version": VERSION,
            "seq": self.seq, "tag": self.tag, "ts_utc": utc_now(),
        }
        text = json.dumps(line, ensure_ascii=False, sort_keys=True)
        with self.hb.open("a", encoding="utf-8") as fh:
            fh.write(text + "\n")
            fh.flush()
            os.fsync(fh.fileno())
        self.prev = hashlib.sha256(text.encode("utf-8")).hexdigest()
        self.seq += 1

    def push(self) -> None:
        git = ["git", "-C", str(self.repo)]
        try:
            subprocess.run(git + ["add", "evidence/live"], check=True, capture_output=True, timeout=120)
            msg = f"heartbeat seq {self.seq - 1} {utc_now()}"
            subprocess.run(git + ["commit", "-q", "-m", msg], capture_output=True, timeout=120)
            subprocess.run(git + ["push", "-q", "origin", "HEAD:evidence-live"], check=True,
                           capture_output=True, timeout=300)
            self.last_push = utc_now()
            print(f"{self.last_push} pushed", flush=True)
        except (subprocess.SubprocessError, OSError) as exc:
            print(f"{utc_now()} push failed, will retry next round: {exc}", file=sys.stderr, flush=True)
        self.last_push_mono = time.monotonic()

    def run(self) -> None:
        stop = {"flag": False}

        def handler(signum, _frame):
            stop["flag"] = True

        signal.signal(signal.SIGTERM, handler)
        signal.signal(signal.SIGINT, handler)
        self.write("start")
        self.push()
        next_beat = time.monotonic()
        while not stop["flag"]:
            time.sleep(1)
            phase = self.read_phase()
            if phase != self.phase:
                self.phase = phase
                self.write("phase")
                next_beat = time.monotonic() + self.interval()
            elif time.monotonic() >= next_beat:
                self.write("beat")
                next_beat = time.monotonic() + self.interval()
            if time.monotonic() - self.last_push_mono >= self.args.push_every:
                self.push()
        self.write("stop")
        self.push()

    def interval(self) -> float:
        return self.args.fast_interval if self.phase in FAST_PHASES else self.args.interval


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--nonce", required=True)
    ap.add_argument("--examinee", required=True, help="e.g. 2a or 2b")
    ap.add_argument("--repo", type=Path, required=True, help="clone of the evidence-live branch")
    ap.add_argument("--watch", type=Path, required=True, help="~/hw/results")
    ap.add_argument("--phase-file", type=Path, required=True, help="~/hw/PHASE")
    ap.add_argument("--tag", default=None, help="default hw-<examinee>-<nonce6>")
    ap.add_argument("--instance-id", default=os.getenv("CONTAINER_ID", os.getenv("VAST_CONTAINERLABEL", "")))
    ap.add_argument("--instance-label", default=None, help="default = tag")
    ap.add_argument("--nvidia-smi", default="/usr/bin/nvidia-smi")
    ap.add_argument("--interval", type=float, default=60.0)
    ap.add_argument("--fast-interval", type=float, default=5.0)
    ap.add_argument("--push-every", type=float, default=600.0)
    args = ap.parse_args()
    if len(args.nonce) != 12:
        ap.error("nonce must be 12 characters")
    Logger(args).run()


if __name__ == "__main__":
    main()
