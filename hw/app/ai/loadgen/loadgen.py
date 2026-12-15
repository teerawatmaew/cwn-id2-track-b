#!/usr/bin/env python3
"""Closed-loop streaming load generator for the Track B serving protocol (README "การวัด Serving").

    NONCE=... STUDENT_TAG=hw-2b-<nonce6> AI_API_KEY=... python3 ai/loadgen/loadgen.py --config c1 \
        --manifest ~/hidden_eval/manifest.csv --images ~/hidden_eval

* Always through NGINX (http://127.0.0.1:8080). Levels 1,2,4,...,512; each level = warm-up 10 s + measured 60 s;
  stop after 2 consecutive levels that fail the SLO (ttft p95 <= 2000 ms, speed p5 >= 15 tok/s, error < 1 %).
* N users, closed loop, zero think time: user u sends request j (from 0) with ORDER[(u + j) % len(ORDER)] and
  sends the next one as soon as the previous one ends. New requests start only before level_start + 70 s
  (wall clock); requests still running then are allowed to finish.
* Request = the real system prompt + [image, USER_TEXT] exactly like the Dispatcher / eval scripts, model
  "stormeye", stream true, temperature 0, max_tokens 128, stream_options.include_usage. Images are encoded
  once (RGB, bicubic to image_size from train-config.json, PNG) before the first level.
* Every request (warm-up and errors included) is appended to loadgen_raw.jsonl at once. t_first = first SSE
  chunk whose delta.content is non-empty (spec, 15 Dec 2569: the opening chunk with empty content does not count),
  completion_tokens from the usage chunk. Error = HTTP != 200, connect failure,
  > 60 s to the last chunk, stream ended before [DONE] (stream_broken), or completion_tokens < 2.
* `run` is numbered automatically per (config, n): 1 + the highest run already in the raw file.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import sys
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

APP_ROOT = Path(__file__).resolve().parents[2]
NONCE_PATH = APP_ROOT.parent / "nonce.txt"
PROMPT_PATH = APP_ROOT / "ai" / "train" / "prompt.md"
RESULTS_ROOT = Path(os.environ.get("HW_RESULTS", "~/hw/results")).expanduser()
LEVELS = (1, 2, 4, 8, 16, 32, 64, 128, 256, 512)
sys.path.insert(0, str(APP_ROOT / "ai" / "train"))
sys.path.insert(0, str(Path(__file__).resolve().parent))


def iso(ts: float) -> str:
    """UTC ISO 8601 with milliseconds (truncated), e.g. 2026-12-20T08:15:30.123Z."""
    return datetime.fromtimestamp(ts, timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def read_nonce() -> str:
    value = os.getenv("NONCE", "").strip()
    if not value and NONCE_PATH.is_file():
        value = NONCE_PATH.read_text(encoding="utf-8").strip()
    if not value:
        raise RuntimeError("Set NONCE or provide hw/nonce.txt")
    return value


def order_ids(ids: list[str], nonce: str) -> list[str]:
    return sorted(ids, key=lambda item_id: hashlib.sha256(f"{nonce}:{item_id}".encode()).hexdigest())


def image_size_from(args: argparse.Namespace) -> int:
    if args.image_size:
        return int(args.image_size)
    config = json.loads(Path(args.train_config).expanduser().read_text(encoding="utf-8"))
    return int(config["image_size"])


class Runner:
    def __init__(self, args: argparse.Namespace, ids: list[str], images: Path):
        from train_lora import MAX_TOKENS, image_data_url, request_messages

        self.args, self.ids, self.images = args, ids, images
        self.tag = os.getenv("STUDENT_TAG", "").strip()
        if not self.tag:
            raise RuntimeError("Set STUDENT_TAG (for example hw-2b-<nonce6>)")
        if args.max_tokens != MAX_TOKENS:
            print(f"warning: --max-tokens {args.max_tokens} differs from the problem's {MAX_TOKENS}", file=sys.stderr)
        prompt = PROMPT_PATH.read_text(encoding="utf-8").strip()
        size = image_size_from(args)
        self.url = args.api.rstrip("/") + "/v1/chat/completions"
        self.headers = {"Authorization": f"Bearer {args.api_key}", "Content-Type": "application/json"}
        # Encode every image once, so the measurement is not limited by PIL/base64 work in the client.
        self.bodies: dict[str, bytes] = {}
        self.missing: dict[str, str] = {}
        for item_id in dict.fromkeys(ids):
            try:
                path = self.item_path(item_id)
                body = {"model": args.model, "messages": request_messages(prompt, image_data_url(path, size)),
                        "temperature": 0, "max_tokens": args.max_tokens, "stream": True,
                        "stream_options": {"include_usage": True}}
                self.bodies[item_id] = json.dumps(body, ensure_ascii=False).encode("utf-8")
            except Exception as exc:  # recorded as an error on every request for this id
                self.missing[item_id] = f"{type(exc).__name__}: {exc}"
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

    def request(self, config: str, n: int, run: int, user: int, seq: int, level_start: float) -> dict[str, Any]:
        item_id = self.ids[(user + seq) % len(self.ids)]
        result: dict[str, Any] = {"tag": self.tag, "config": config, "n": n, "run": run, "user": user,
                                  "item_id": item_id, "level_start": iso(level_start), "request_id": None,
                                  "x_upstream": None, "status": 0, "t_start": None, "t_first": None, "t_end": None,
                                  "completion_tokens": None, "stream_broken": False, "error": None}
        timeout = self.args.timeout
        t_start = time.time()
        result["t_start"] = iso(t_start)
        got_done = False
        started = False  # any body byte arrived: a break after this is stream_broken
        try:
            if item_id in self.missing:
                raise RuntimeError(self.missing[item_id])
            req = urllib.request.Request(self.url, data=self.bodies[item_id], method="POST", headers=self.headers)
            with urllib.request.urlopen(req, timeout=timeout) as response:
                result["status"] = response.status
                result["request_id"] = response.headers.get("X-Request-Id")
                result["x_upstream"] = response.headers.get("X-Upstream")
                while True:
                    line = response.readline()
                    if not line:
                        break
                    started = True
                    if time.time() - t_start > timeout:
                        raise TimeoutError(f"no last chunk within {timeout:.0f} s")
                    if not line.startswith(b"data:"):
                        continue
                    data = line[5:].strip()
                    if data == b"[DONE]":
                        got_done = True
                        break
                    if result["t_first"] is None and b'"content"' in data:
                        try:
                            choices = json.loads(data).get("choices") or []
                        except ValueError:
                            choices = []
                        if any(((c or {}).get("delta") or {}).get("content") for c in choices):
                            result["t_first"] = iso(time.time())  # first chunk carrying answer text
                    if b'"usage"' in data and b'"completion_tokens"' in data:
                        usage = (json.loads(data).get("usage") or {})
                        if usage.get("completion_tokens") is not None:
                            result["completion_tokens"] = int(usage["completion_tokens"])
                    elif data.startswith(b'{"error"') or (b'"error"' in data and b'"choices"' not in data):
                        result["error"] = "error event in stream: " + data[:200].decode("utf-8", "replace")
            if result["error"] is None:
                if result["status"] != 200:
                    result["error"] = f"HTTP {result['status']}"
                elif not got_done:
                    result["stream_broken"] = started
                    result["error"] = "stream ended before [DONE]"
                elif (result["completion_tokens"] or 0) < 2:
                    result["error"] = f"completion_tokens < 2 ({result['completion_tokens']})"
        except urllib.error.HTTPError as exc:
            result["status"] = exc.code
            result["request_id"] = exc.headers.get("X-Request-Id") if exc.headers else None
            result["x_upstream"] = exc.headers.get("X-Upstream") if exc.headers else None
            result["error"] = f"HTTP {exc.code}"
        except Exception as exc:  # connect refused, socket timeout, broken chunked stream, ...
            timed_out = isinstance(exc, TimeoutError) or "timed out" in str(exc)
            result["error"] = ("timeout: " if timed_out else "") + (f"{type(exc).__name__}: {exc}")
            if started and not got_done and not timed_out:
                result["stream_broken"] = True  # the stream had started and broke before [DONE]
        result["t_end"] = iso(time.time())
        with self.lock:
            self.out.write(json.dumps(result, ensure_ascii=False) + "\n")
            self.out.flush()
        return result

    def close(self) -> None:
        self.out.close()


def next_run(path: Path, config: str, n: int) -> int:
    """1 + highest run already recorded for this (config, n); the checker uses run 1."""
    highest = 0
    if path.is_file():
        with path.open(encoding="utf-8") as fh:
            for line in fh:
                if f'"config": "{config}"' not in line:
                    continue
                try:
                    row = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if row.get("config") == config and int(row.get("n", -1)) == n:
                    highest = max(highest, int(row.get("run") or 0))
    return highest + 1


def run_level(runner: Runner, config: str, n: int, run: int, warmup: float, duration: float,
              on_start: Callable[[float], None] | None = None) -> tuple[float, list[dict[str, Any]]]:
    """n closed-loop users; returns (level_start epoch seconds, rows of this level)."""
    rows: list[dict[str, Any]] = []
    rows_lock = threading.Lock()
    level_start = time.time()
    stop_at = level_start + warmup + duration

    def user_loop(user: int) -> None:
        seq = 0
        while time.time() < stop_at:
            row = runner.request(config, n, run, user, seq, level_start)
            with rows_lock:
                rows.append(row)
            seq += 1

    threads = [threading.Thread(target=user_loop, args=(u,), daemon=True, name=f"user-{u}") for u in range(n)]
    for thread in threads:
        thread.start()
    if on_start is not None:
        on_start(level_start)
    for thread in threads:
        thread.join()
    return level_start, rows


def main() -> None:
    from summarize import summarize_level

    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--images", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=RESULTS_ROOT / "serving" / "loadgen_raw.jsonl")
    parser.add_argument("--api", default="http://127.0.0.1:8080")
    parser.add_argument("--api-key", default=os.getenv("AI_API_KEY", "hw-mock-key"))
    parser.add_argument("--model", default="stormeye", help="served model name (the trained adapter)")
    parser.add_argument("--config", choices=("c1", "c2", "c3"), default="c3")
    parser.add_argument("--levels", default=",".join(map(str, LEVELS)))
    parser.add_argument("--warmup", type=float, default=10)
    parser.add_argument("--duration", type=float, default=60)
    parser.add_argument("--max-tokens", type=int, default=128)
    parser.add_argument("--timeout", type=float, default=60)
    parser.add_argument("--image-size", type=int, default=None, help="default: image_size of train-config.json")
    parser.add_argument("--train-config", type=Path, default=RESULTS_ROOT / "train" / "train-config.json")
    parser.add_argument("--run", type=int, default=None, help="default: automatic (1 + highest run in the raw file)")
    parser.add_argument("--ttft-slo-ms", type=float, default=2000)
    parser.add_argument("--speed-slo-tps", type=float, default=15)
    args = parser.parse_args()
    with args.manifest.open(newline="", encoding="utf-8") as stream:
        ids = order_ids([row["id"] for row in csv.DictReader(stream)], read_nonce())
    runner = Runner(args, ids, args.images)
    if runner.missing:
        print(f"warning: {len(runner.missing)} ids have no image: {list(runner.missing)[:5]}", file=sys.stderr)
    try:
        failures_in_a_row = 0
        for n in (int(part) for part in args.levels.split(",") if part.strip()):
            run = args.run or next_run(args.output, args.config, n)
            level_start, rows = run_level(runner, args.config, n, run, args.warmup, args.duration)
            level = summarize_level(rows, args.warmup, args.duration, args.ttft_slo_ms, args.speed_slo_tps,
                                    level_start=level_start)
            level.update({"config": args.config, "level_start": iso(level_start), "all_requests": len(rows)})
            print(json.dumps(level), flush=True)
            failures_in_a_row = 0 if level["pass"] else failures_in_a_row + 1
            if failures_in_a_row >= 2:
                print("Stopping after two consecutive failed SLO levels", file=sys.stderr)
                break
    finally:
        runner.close()


if __name__ == "__main__":
    main()
