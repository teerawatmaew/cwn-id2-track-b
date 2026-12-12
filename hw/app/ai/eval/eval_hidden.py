#!/usr/bin/env python3
"""Evaluate base and StormEye against the hidden manifest through NGINX."""

from __future__ import annotations

import argparse
import base64
import csv
import hashlib
import json
import math
import os
import re
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

APP_ROOT = Path(__file__).resolve().parents[2]
PROMPT_PATH = APP_ROOT / "ai" / "train" / "prompt.md"
NONCE_PATH = APP_ROOT / "hw" / "nonce.txt"


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def get_nonce() -> str:
    nonce = os.environ.get("NONCE", "").strip()
    if not nonce and NONCE_PATH.is_file():
        nonce = NONCE_PATH.read_text(encoding="utf-8").strip()
    if not nonce:
        raise RuntimeError("Set NONCE or provide hw/nonce.txt")
    return nonce


def order_ids(ids: list[str], nonce: str) -> list[str]:
    return sorted(ids, key=lambda item_id: hashlib.sha256(f"{nonce}:{item_id}".encode()).hexdigest())


def parse_answer(content: str, token_logprobs: list[dict[str, Any]]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Apply DESIGN.md 5.3: validate JSON, find label tokens, and derive p_pct."""
    value = json.loads(content)
    if not isinstance(value, dict) or value.get("label") not in {"damaged", "undamaged"}:
        raise ValueError("answer must be a JSON object with label damaged or undamaged")
    summary = value.get("summary_th")
    if not isinstance(summary, str):
        raise ValueError("summary_th must be a string")
    match = re.search(r'"label"\s*:\s*"([^"]+)"', content)
    if not match:
        raise ValueError("label span not found in response text")
    label_tokens: list[dict[str, Any]] = []
    offset = 0
    for entry in token_logprobs:
        token = str(entry.get("token", ""))
        end = offset + len(token)
        if end > match.start() and offset < match.end():
            label_tokens.append({"token": token, "logprob": float(entry["logprob"])})
        offset = end
    # The bundled mock emits the label token alone (without surrounding JSON tokens).
    if not label_tokens and len(token_logprobs) == 1 and token_logprobs[0].get("token") == value["label"]:
        label_tokens = [{"token": value["label"], "logprob": float(token_logprobs[0]["logprob"])}]
    if not label_tokens:
        raise ValueError("no logprob tokens overlap the label")
    confidence = math.floor(math.exp(sum(entry["logprob"] for entry in label_tokens)) * 100)
    confidence = max(0, min(100, confidence))
    p_pct = confidence if value["label"] == "damaged" else 100 - confidence
    answer = {"label": value["label"], "p_pct": p_pct, "summary_len": len(summary.strip())}
    return answer, label_tokens


def image_data(path: Path, size: int | None) -> str:
    try:
        from PIL import Image
    except ImportError:
        if size:
            raise RuntimeError("Pillow is required when --image-size is set")
        payload = path.read_bytes()
        mime = "image/png" if path.suffix.lower() == ".png" else "image/jpeg"
    else:
        import io

        with Image.open(path) as image:
            image = image.convert("RGB")
            if size:
                image = image.resize((size, size))
            buffer = io.BytesIO()
            image.save(buffer, format="JPEG", quality=95)
            payload, mime = buffer.getvalue(), "image/jpeg"
    return f"data:{mime};base64,{base64.b64encode(payload).decode('ascii')}"


def request_one(item: dict[str, str], image_root: Path, api: str, key: str, model: str,
                prompt: str, image_size: int | None, timeout: float, tag: str,
                run_name: str) -> dict[str, Any]:
    image_path = image_root / item["id"]
    if not image_path.is_file():
        matches = list(image_root.glob(item["id"] + ".*"))
        if len(matches) == 1:
            image_path = matches[0]
    t_send = utc_now()
    started = time.monotonic()
    status, request_id, upstream = 0, None, None
    raw: dict[str, Any] = {"text": None, "logprobs": [], "completion_tokens": 0}
    answer, error = None, None
    try:
        body = {
            "model": model,
            "messages": [{"role": "system", "content": prompt}, {"role": "user", "content": [
                {"type": "text", "text": "ประเมินภาพและตอบตามรูปแบบ JSON ที่กำหนด"},
                {"type": "image_url", "image_url": {"url": image_data(image_path, image_size)}},
            ]}],
            "temperature": 0,
            "max_tokens": 128,
            "logprobs": True,
            "top_logprobs": 1,
        }
        req = urllib.request.Request(api.rstrip("/") + "/v1/chat/completions",
            data=json.dumps(body, ensure_ascii=False).encode(), method="POST",
            headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json", "X-Item-Filename": image_path.name})
        with urllib.request.urlopen(req, timeout=timeout) as response:
            status = response.status
            request_id = response.headers.get("X-Request-Id")
            upstream = response.headers.get("X-Upstream")
            payload = json.loads(response.read())
        if status != 200:
            raise RuntimeError(f"HTTP {status}")
        choice = payload["choices"][0]
        content = choice["message"]["content"]
        logprobs = choice.get("logprobs", {}).get("content") or []
        completion_tokens = int(payload.get("usage", {}).get("completion_tokens", 0))
        raw = {"text": content, "logprobs": logprobs, "completion_tokens": completion_tokens}
        answer, label_tokens = parse_answer(content, logprobs)
        raw["logprobs"] = label_tokens
    except urllib.error.HTTPError as exc:
        status = exc.code
        request_id = exc.headers.get("X-Request-Id") if exc.headers else None
        upstream = exc.headers.get("X-Upstream") if exc.headers else None
        error = f"HTTP {exc.code}"
    except Exception as exc:  # retain failed items as required by the hidden-eval protocol
        error = str(exc) or type(exc).__name__
    return {"tag": tag, "id": item["id"], "model": run_name, "request_id": request_id,
            "x_upstream": upstream, "t_send": t_send, "t_recv": utc_now(), "status": status,
            "raw": raw, "answer": answer, "error": error}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True, help="hidden_eval/manifest.csv")
    parser.add_argument("--images", type=Path, required=True, help="directory containing hidden image files")
    parser.add_argument("--output-dir", type=Path, default=APP_ROOT / "results" / "quality")
    parser.add_argument("--api", default="http://127.0.0.1:8080")
    parser.add_argument("--api-key", default=os.getenv("AI_API_KEY", "hw-mock-key"))
    parser.add_argument("--image-size", type=int, default=None)
    parser.add_argument("--train-config", type=Path, default=APP_ROOT / "results" / "train" / "train-config.json")
    parser.add_argument("--timeout", type=float, default=60)
    args = parser.parse_args()
    if args.image_size is None and args.train_config.is_file():
        config = json.loads(args.train_config.read_text(encoding="utf-8"))
        configured_size = config.get("image_size")
        if configured_size:
            args.image_size = int(configured_size)
    nonce = get_nonce()
    tag = os.getenv("STUDENT_TAG", "").strip()
    if not tag:
        raise RuntimeError("Set STUDENT_TAG (for example hw-2b-<nonce6>)")
    with args.manifest.open(newline="", encoding="utf-8") as stream:
        manifest = {row["id"]: row for row in csv.DictReader(stream)}
    ordered = [manifest[item_id] for item_id in order_ids(list(manifest), nonce)]
    prompt = PROMPT_PATH.read_text(encoding="utf-8").strip()
    args.output_dir.mkdir(parents=True, exist_ok=True)
    for api_model, output_name, model_name in (("base", "baseline_predictions.jsonl", "baseline"),
                                                ("stormeye", "predictions.jsonl", "trained")):
        results: dict[str, dict[str, Any]] = {}
        with ThreadPoolExecutor(max_workers=4) as pool:
            futures = [pool.submit(request_one, item, args.images, args.api, args.api_key, api_model,
                                   prompt, args.image_size, args.timeout, tag, model_name) for item in ordered]
            for future in as_completed(futures):
                row = future.result()
                results[row["id"]] = row
        output = args.output_dir / output_name
        with output.open("w", encoding="utf-8") as stream:
            for item in ordered:
                row = results[item["id"]]
                stream.write(json.dumps(row, ensure_ascii=False) + "\n")
        print(f"{output}: {len(results)} predictions ({sum(r['error'] is not None for r in results.values())} errors)")


if __name__ == "__main__":
    main()
