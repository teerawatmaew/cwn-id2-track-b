#!/usr/bin/env python3
"""Closed-loop streaming load generator for the Track B serving protocol."""

from __future__ import annotations

import argparse
import base64
import csv
import datetime
import hashlib
import json
import os
import statistics
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

APP_ROOT = Path(__file__).resolve().parents[2]
NONCE_PATH = APP_ROOT / "hw" / "nonce.txt"
PROMPT_PATH = APP_ROOT / "ai" / "train" / "prompt.md"
LEVELS = (1, 2, 4, 8, 16, 32, 64, 128, 256, 512)


def iso(ts: float) -> str:
    return datetime.fromtimestamp(ts, timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def epoch(value: str) -> float:
    return datetime.datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()


def read_nonce() -> str:
    value = os.getenv("NONCE", "").strip()
    if not value and NONCE_PATH.is_file():
        value = NONCE_PATH.read_text(encoding="utf-8").strip()
    if not value:
        raise RuntimeError("Set NONCE or provide hw/nonce.txt")
    return value


def order_ids(ids: list[str], nonce: str) -> list[str]:
    return sorted(ids, key=lambda item_id: hashlib.sha256(f"{nonce}:{item_id}".encode()).hexdigest())


def encode_image(path: Path) -> str:
    try:
        from PIL import Image
        import io
        with Image.open(path) as image:
            image = image.convert("RGB")
            buffer = io.BytesIO()
            image.save(buffer, format="JPEG", quality=95)
            data = buffer.getvalue()
        mime = "image/jpeg"
    except ImportError:
        data = path.read_bytes()
        mime = "image/png" if path.suffix.lower() == ".png" else "image/jpeg"
    return f"data:{mime};base64,{base64.b64encode(data).decode('ascii')}"


class Runner:
    def __init__(self, args: argparse.Namespace, ids: list[str], images: Path):
        self.args, self.ids, self.images = args, ids, images
        self.prompt = PROMPT_PATH.read_text(encoding="utf-8").strip()
        self.tag = os.getenv("STUDENT_TAG", "")
        if not self.tag:
            raise RuntimeError("Set STUDENT_TAG (for example hw-2b-<nonce6>)")
        self.lock = threading.Lock()
        args.output.parent.mkdir(parents=True, exist_ok=True)
        self.out = args.output.open("a", encoding="utf-8")

    def item_path(self, item_id: str) -> Path:
        exact = self.images / item_id
        if exact.is_file():
            return exact
        matches = list(self.images.glob(item_id + ".*"))
        if len(matches) == 1:
            return matches[0]
        raise FileNotFoundError(f"Could not resolve image for id {item_id}")

    def request(self, config: str, n: int, run: int, user: int, seq: int,
                level_start: float, phase_start: float | None = None,
                phase_end: float | None = None) -> None:
        item_id = self.ids[(user + seq) % len(self.ids)]
        start_wall, start = time.time(), time.monotonic()
        result: dict[str, Any] = {"tag": self.tag, "request_id": None, "x_upstream": None,
            "status": 0, "error": None, "config": config, "n": n, "run": run,
            "user": user, "item_id": item_id, "level_start": iso(level_start),
            "t_start": iso(start_wall), "t_first": None, "t_end": None,
            "completion_tokens": 0, "stream_broken": False}
        try:
            path = self.item_path(item_id)
            body = {"model": "stormeye", "messages": [
                {"role": "system", "content": self.prompt},
                {"role": "user", "content": [{"type": "text", "text": "ประเมินภาพและตอบ JSON หนึ่งก้อน"},
                    {"type": "image_url", "image_url": {"url": encode_image(path)}}]},
            ], "temperature": 0, "max_tokens": self.args.max_tokens, "stream": True,
                "stream_options": {"include_usage": True}}
            req = urllib.request.Request(self.args.api.rstrip("/") + "/v1/chat/completions",
                data=json.dumps(body, ensure_ascii=False).encode(), method="POST",
                headers={"Authorization": f"Bearer {self.args.api_key}", "Content-Type": "application/json",
                         "X-Item-Filename": path.name})
            got_done = False
            with urllib.request.urlopen(req, timeout=self.args.timeout) as response:
                result["status"] = response.status
                result["request_id"] = response.headers.get("X-Request-Id")
                result["x_upstream"] = response.headers.get("X-Upstream")
                while True:
                    line = response.readline()
                    if not line:
                        break
                    if result["t_first"] is None:
                        result["t_first"] = iso(time.time())
                    line = line.decode("utf-8", errors="replace").strip()
                    if not line.startswith("data:"):
                        continue
                    data = line[5:].strip()
                    if data == "[DONE]":
                        got_done = True
                        break
                    try:
                        chunk = json.loads(data)
                    except json.JSONDecodeError:
                        continue
                    if chunk.get("usage"):
                        result["completion_tokens"] = int(chunk["usage"].get("completion_tokens", 0))
            if result["status"] != 200:
                result["error"] = f"HTTP {result['status']}"
            elif not got_done:
                result["stream_broken"] = True
                result["error"] = "stream ended before [DONE]"
            elif result["completion_tokens"] < 2:
                result["error"] = "completion_tokens < 2"
        except urllib.error.HTTPError as exc:
            result["status"] = exc.code
            result["request_id"] = exc.headers.get("X-Request-Id") if exc.headers else None
            result["x_upstream"] = exc.headers.get("X-Upstream") if exc.headers else None
            result["error"] = f"HTTP {exc.code}"
        except Exception as exc:
            result["error"] = str(exc) or type(exc).__name__
            if result["t_first"] is not None:
                result["stream_broken"] = True
        result["t_end"] = iso(time.time())
        if result["error"] is None:
            first = datetime.fromisoformat(result["t_first"].replace("Z", "+00:00")).timestamp()
            result["ttft_ms"] = (first - start_wall) * 1000
            elapsed = max(time.time() - first, 0.001)
            result["speed_tps"] = (result["completion_tokens"] - 1) / elapsed
        else:
            result["ttft_ms"] = None
            result["speed_tps"] = None
        with self.lock:
            self.out.write(json.dumps(result, ensure_ascii=False) + "\n")
            self.out.flush()

    def close(self) -> None:
        self.out.close()


def percentile(values: list[float], q: float) -> float | None:
    if not values:
        return None
    values.sort()
    import math
    return values[math.ceil(q * len(values)) - 1]


def run_level(runner: Runner, config: str, n: int, run: int, warmup: float,
              duration: float, phase: str = "load") -> dict[str, Any]:
    level_start = time.time()
    phase_begin = time.monotonic()
    phase_end = phase_begin + warmup + duration
    lock = threading.Lock()
    seqs = [0] * n
    while time.monotonic() < phase_end:
        with ThreadPoolExecutor(max_workers=n) as pool:
            futures = []
            for user in range(n):
                seq = seqs[user]
                seqs[user] += 1
                futures.append(pool.submit(runner.request, config, n, run, user, seq, level_start))
            for future in futures:
                future.result()
    # Summary is computed by re-reading raw records using exact level_start and measured window.
    return {"n": n, "run": run, "level_start": iso(level_start), "phase": phase,
            "window_start": iso(level_start + warmup), "window_end": iso(level_start + warmup + duration)}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--images", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=APP_ROOT / "results" / "serving" / "loadgen_raw.jsonl")
    parser.add_argument("--api", default="http://127.0.0.1:8080")
    parser.add_argument("--api-key", default=os.getenv("AI_API_KEY", "hw-mock-key"))
    parser.add_argument("--config", choices=("c1", "c2", "c3", "failover"), default="c3")
    parser.add_argument("--levels", default=",".join(map(str, LEVELS)))
    parser.add_argument("--warmup", type=float, default=10)
    parser.add_argument("--duration", type=float, default=60)
    parser.add_argument("--max-tokens", type=int, default=128)
    parser.add_argument("--timeout", type=float, default=60)
    parser.add_argument("--run", type=int, default=1)
    parser.add_argument("--ttft-slo-ms", type=float, default=2000)
    parser.add_argument("--speed-slo-tps", type=float, default=15)
    args = parser.parse_args()
    with args.manifest.open(newline="", encoding="utf-8") as stream:
        ids = order_ids([row["id"] for row in csv.DictReader(stream)], read_nonce())
    runner = Runner(args, ids, args.images)
    try:
        prior_failures = 0
        for n in (int(part) for part in args.levels.split(",") if part.strip()):
            level = run_level(runner, args.config, n, args.run, args.warmup, args.duration)
            # Evaluate exactly the requests whose t_start falls inside this stage's measured window.
            raw_lines = args.output.read_text(encoding="utf-8").splitlines()
            stage = [json.loads(line) for line in raw_lines if line.strip()]
            stage = [row for row in stage if row["config"] == args.config and row["n"] == n
                     and row["run"] == args.run and row["level_start"] == level["level_start"]
                     and level["window_start"] <= row["t_start"] < level["window_end"]]
            ok = [row for row in stage if row["error"] is None]
            error_rate = (len(stage) - len(ok)) / len(stage) * 100 if stage else 100
            ttft = sorted(row["ttft_ms"] for row in ok if row["ttft_ms"] is not None)
            speed = sorted(row["speed_tps"] for row in ok if row["speed_tps"] is not None)
            p95 = ttft[__import__("math").ceil(.95 * len(ttft)) - 1] if ttft else None
            p5 = speed[__import__("math").ceil(.05 * len(speed)) - 1] if speed else None
            passed = bool(stage) and error_rate < 1 and p95 is not None and p95 <= args.ttft_slo_ms \
                and p5 is not None and p5 >= args.speed_slo_tps
            level.update({"requests": len(stage), "error_rate_pct": error_rate,
                          "ttft_p95_ms": p95, "speed_p5_tps": p5, "pass": passed})
            print(json.dumps(level))
            prior_failures = 0 if passed else prior_failures + 1
            if prior_failures >= 2:
                print("Stopping after two consecutive failed SLO levels", file=sys.stderr)
                break
    finally:
        runner.close()


if __name__ == "__main__":
    main()
