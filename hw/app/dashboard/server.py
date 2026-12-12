#!/usr/bin/env python3
"""Live StormEye dashboard data server. Runs ON THE RENTED MACHINE (read-only); open it on our machine through an
SSH tunnel, e.g. `ssh -p <port> -N -L 8765:127.0.0.1:8765 root@<host>` then http://127.0.0.1:8765/.

    STUDENT_TAG=hw-2b-<nonce6> NONCE=<nonce> python3 app/dashboard/server.py

Panels (README ขั้นที่ 4): 1 Vast.ai Instances screenshot (injected by capture.js on our machine; the Vast.ai
storage state never leaves our machine) · 2 nvidia-smi of both GPUs (polled every 2 s) · 3 train loss, val loss
and validation f1_damaged from train-log.csv / val-log.csv · 4 eval progress from val_predictions.jsonl,
baseline_predictions.jsonl, predictions.jsonl (answered / total, errors, answers per upstream).
Corner: UTC clock, nonce, short sha of the latest commit in ~/evidence, current phase from ~/hw/PHASE.
"""
from __future__ import annotations

import csv
import json
import os
import re
import shutil
import subprocess
from collections import Counter
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

HOME = Path.home()
RESULTS = Path(os.environ.get("HW_RESULTS", HOME / "hw" / "results")).expanduser()
OUT = Path(os.environ.get("TRAIN_OUTPUT_DIR", RESULTS / "train")).expanduser()
PHASE_FILE = Path(os.environ.get("PHASE_FILE", HOME / "hw" / "PHASE")).expanduser()
EVIDENCE = Path(os.environ.get("EVIDENCE_DIR", HOME / "evidence")).expanduser()
PORT = int(os.environ.get("DASHBOARD_PORT", "8765"))
HOST = os.environ.get("DASHBOARD_HOST", "127.0.0.1")  # reach it through the SSH tunnel, not the internet
HTML = Path(__file__).with_name("index.html")
TAG_RE = re.compile(r"^hw-2b-[a-z0-9]{6}$")
PHASES = {"setup", "train", "eval", "serve", "load", "failover", "teardown"}
NVIDIA_SMI = "/usr/bin/nvidia-smi" if Path("/usr/bin/nvidia-smi").exists() else (shutil.which("nvidia-smi") or "nvidia-smi")


def read_rows(filename: str, fields: tuple[str, ...]) -> list[dict]:
    try:
        with (OUT / filename).open(newline="", encoding="utf-8") as stream:
            rows = [{key: row.get(key, "") for key in fields} for row in csv.DictReader(stream)]
    except (OSError, csv.Error):
        return []
    if len(rows) > 600:  # keep the chart light: every k-th row plus the last one
        k = len(rows) // 600 + 1
        rows = rows[::k] + ([rows[-1]] if (len(rows) - 1) % k else [])
    return rows


def gpu_status() -> list[dict]:
    query = "index,name,utilization.gpu,memory.used,memory.total"
    try:
        result = subprocess.run([NVIDIA_SMI, f"--query-gpu={query}", "--format=csv,noheader,nounits"],
                                capture_output=True, text=True, timeout=3, check=True)
    except (OSError, subprocess.SubprocessError):
        return []
    devices = []
    for line in result.stdout.splitlines():
        parts = [part.strip() for part in line.split(",")]
        try:
            devices.append({"index": int(parts[0]), "name": parts[1][:48], "util": int(parts[2]),
                            "used": int(parts[3]), "total": int(parts[4])})
        except (ValueError, IndexError):
            continue
    return devices[:2]


def manifest_total() -> int | None:
    for path in (RESULTS / "quality" / "manifest.csv", Path(os.environ.get("HIDDEN_MANIFEST", "/nonexistent"))):
        try:
            with path.open(newline="", encoding="utf-8") as fh:
                return sum(1 for _ in csv.DictReader(fh))
        except OSError:
            continue
    return None


def eval_progress() -> list[dict]:
    hidden_total = manifest_total()
    out = []
    for name, path, total in (("validation", OUT / "val_predictions.jsonl", None),
                              ("baseline", RESULTS / "quality" / "baseline_predictions.jsonl", hidden_total),
                              ("trained", RESULTS / "quality" / "predictions.jsonl", hidden_total)):
        if not path.is_file():
            continue
        models: dict[str, dict] = {}
        with path.open(encoding="utf-8", errors="replace") as fh:
            for line in fh:
                try:
                    row = json.loads(line)
                except json.JSONDecodeError:
                    continue
                m = models.setdefault(row.get("model", "?"), {"answered": 0, "errors": 0, "upstreams": Counter()})
                m["answered"] += 1
                m["errors"] += row.get("error") is not None
                m["upstreams"][row.get("x_upstream") or "none"] += 1
        for model, m in models.items():
            out.append({"file": path.name, "set": name, "model": model, "answered": m["answered"],
                        "total": total if total is not None else (500 if name == "validation" else None),
                        "errors": m["errors"], "upstreams": dict(sorted(m["upstreams"].items()))})
    return out


def evidence_sha() -> str:
    try:
        return subprocess.run(["git", "-C", str(EVIDENCE), "rev-parse", "--short", "HEAD"], capture_output=True,
                              text=True, timeout=3, check=True).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return "n/a"


def dashboard_data() -> dict:
    train = read_rows("train-log.csv", ("tag", "ts_utc", "step", "epoch", "train_loss", "lr", "gpu_mem_mb"))
    val = read_rows("val-log.csv", ("tag", "ts_utc", "epoch", "step", "val_loss", "val_metric"))
    tag = os.environ.get("STUDENT_TAG", "").strip()
    if not TAG_RE.fullmatch(tag):
        tag = next((r.get("tag", "") for r in reversed(train + val) if TAG_RE.fullmatch(r.get("tag", ""))), "unavailable")
    try:
        phase = PHASE_FILE.read_text(encoding="utf-8").strip().lower()
    except OSError:
        phase = "unknown"
    return {"tag": tag, "nonce": os.environ.get("NONCE", "").strip() or "unset",
            "phase": phase if phase in PHASES else "unknown", "evidence_sha": evidence_sha(),
            "train": train, "validation": val, "gpus": gpu_status(), "eval": eval_progress(),
            "utc": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")}


class Handler(BaseHTTPRequestHandler):
    def send(self, status: int, ctype: str, payload: bytes) -> None:
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        route = urlparse(self.path).path
        if route == "/api/status":
            self.send(200, "application/json; charset=utf-8", json.dumps(dashboard_data(), ensure_ascii=False).encode())
        elif route in ("/", "/index.html"):
            try:
                self.send(200, "text/html; charset=utf-8", HTML.read_bytes())
            except OSError:
                self.send_error(500, "Dashboard index.html missing")
        else:
            self.send_error(404)

    def log_message(self, _format, *_args):
        return


if __name__ == "__main__":
    print(f"StormEye dashboard: http://{HOST}:{PORT} (results: {RESULTS}, phase file: {PHASE_FILE})", flush=True)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
