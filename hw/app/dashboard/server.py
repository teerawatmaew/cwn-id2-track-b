#!/usr/bin/env python3
"""Live, read-only StormEye training dashboard. Run with `python3 dashboard/server.py`."""
from __future__ import annotations

import csv
import json
import os
import re
import subprocess
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(os.environ.get("TRAIN_OUTPUT_DIR", ROOT / "results" / "train")).expanduser()
PORT = int(os.environ.get("DASHBOARD_PORT", "8765"))
HOST = os.environ.get("DASHBOARD_HOST", "0.0.0.0")
HTML = Path(__file__).with_name("index.html")
TAG_RE = re.compile(r"^hw-2b-[A-Za-z0-9_-]{6,}$")


def read_rows(filename: str, fields: tuple[str, ...]) -> list[dict]:
    path = OUT / filename
    try:
        with path.open(newline="", encoding="utf-8") as stream:
            rows = []
            for row in csv.DictReader(stream):
                clean = {key: row.get(key, "") for key in fields}
                rows.append(clean)
            return rows[-300:]
    except (OSError, csv.Error):
        return []


def gpu_status() -> list[dict]:
    query = "index,name,utilization.gpu,memory.used,memory.total"
    try:
        result = subprocess.run(
            ["nvidia-smi", f"--query-gpu={query}", "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=2, check=True,
        )
        devices = []
        for line in result.stdout.splitlines():
            parts = [part.strip() for part in line.split(",")]
            if len(parts) != 5:
                continue
            try:
                devices.append({"index": int(parts[0]), "name": parts[1][:48],
                                "util": int(parts[2]), "used": int(parts[3]),
                                "total": int(parts[4])})
            except ValueError:
                continue
        return devices[:2]
    except (OSError, subprocess.SubprocessError):
        return []


def dashboard_data() -> dict:
    train = read_rows("train-log.csv", ("tag", "ts_utc", "step", "epoch", "train_loss", "gpu_mem_mb"))
    val = read_rows("val-log.csv", ("tag", "ts_utc", "step", "epoch", "val_loss", "val_metric"))
    tag = os.environ.get("STUDENT_TAG", "").strip()
    if not TAG_RE.fullmatch(tag):
        tag = next((r.get("tag", "") for r in reversed(train + val)
                    if TAG_RE.fullmatch(r.get("tag", ""))), "unavailable")
    phase = os.environ.get("PHASE", "train").strip().lower()
    if phase not in {"setup", "train", "eval", "serve", "load", "failover", "teardown"}:
        phase = "train"
    return {"tag": tag, "phase": phase, "train": train, "validation": val,
            "gpus": gpu_status(), "updated": datetime.now(timezone.utc).isoformat(timespec="seconds")}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        route = urlparse(self.path).path
        if route == "/api/status":
            payload = json.dumps(dashboard_data(), ensure_ascii=False).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
        elif route in ("/", "/index.html"):
            try:
                payload = HTML.read_bytes()
            except OSError:
                self.send_error(500, "Dashboard index.html missing")
                return
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
        else:
            self.send_error(404)

    def log_message(self, _format, *_args):
        # Requests may contain user-provided query values; do not copy them to the log.
        return


if __name__ == "__main__":
    print(f"StormEye dashboard: http://{HOST}:{PORT} (logs: {OUT})", flush=True)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
