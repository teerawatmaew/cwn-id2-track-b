#!/usr/bin/env python3
"""Score the 500-image validation split through vLLM behind NGINX, for the baseline and the trained adapter.

    AI_API_KEY=... python3 ai/train/eval_val.py --base-url http://127.0.0.1:8080 \
        --data-dir ~/hw/data --train-config ~/hw/results/train/train-config.json \
        --output ~/hw/results/train/val_predictions.jsonl            # these are also the defaults

One request per image per model (no rotation/flip/averaging): system prompt from prompt.md, image upscaled to
image_size from train-config.json, temperature 0, max_tokens 128, logprobs + top_logprobs 1. Each line follows
the predictions.jsonl schema plus `truth`. Metrics (damaged = positive; answer null counts as wrong):
recall = TP/(TP+FN) · precision = TP/(TP+FP) · f1 = 2TP/(2TP+FP+FN), rounded to 3 decimals.

    python3 ai/train/eval_val.py --self-test              # TP4 FN1 FP2 TN3 -> 0.800 / 0.667 / 0.727
    python3 ai/train/eval_val.py --metrics-only FILE      # recompute metrics from an existing jsonl
"""

from __future__ import annotations

import argparse
import base64
import json
import math
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from decimal import ROUND_HALF_UP, Decimal
from fractions import Fraction
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

LABELS = ("damaged", "undamaged")
MODELS = {"baseline": "base", "trained": "stormeye"}  # predictions `model` value -> vLLM served model name
LABEL_RE = re.compile(r'"label"\s*:\s*"([^"]+)"')


# ---------------------------------------------------------------- metrics


def round3(value: Fraction) -> float:
    """Exact half-up rounding to 3 decimals (no binary float surprises)."""
    return float((Decimal(value.numerator) / Decimal(value.denominator)).quantize(Decimal("0.001"), rounding=ROUND_HALF_UP))


def confusion(rows: list[dict]) -> dict[str, int]:
    counts = {"tp": 0, "fn": 0, "fp": 0, "tn": 0}
    for row in rows:
        truth = row["truth"]["label"]
        pred = (row.get("answer") or {}).get("label")
        if truth == "damaged":
            counts["tp" if pred == "damaged" else "fn"] += 1
        else:
            counts["fp" if pred != "undamaged" else "tn"] += 1  # null answer = wrong = FP
    return counts


def metrics_from_counts(tp: int, fn: int, fp: int, tn: int = 0) -> dict:
    def ratio(num: int, den: int) -> float:
        return round3(Fraction(num, den)) if den else 0.0

    return {"n": tp + fn + fp + tn, "tp": tp, "fn": fn, "fp": fp, "tn": tn,
            "recall_damaged": ratio(tp, tp + fn),
            "precision_damaged": ratio(tp, tp + fp),
            "f1_damaged": ratio(2 * tp, 2 * tp + fp + fn)}


def metrics_by_model(rows: list[dict]) -> dict[str, dict]:
    out = {}
    for model in sorted({r["model"] for r in rows}):
        out[model] = metrics_from_counts(**confusion([r for r in rows if r["model"] == model]))
    return out


def self_test() -> int:
    rows = ([{"model": "trained", "truth": {"label": "damaged"}, "answer": {"label": "damaged"}}] * 4
            + [{"model": "trained", "truth": {"label": "damaged"}, "answer": {"label": "undamaged"}}] * 1
            + [{"model": "trained", "truth": {"label": "undamaged"}, "answer": {"label": "damaged"}}] * 2
            + [{"model": "trained", "truth": {"label": "undamaged"}, "answer": {"label": "undamaged"}}] * 3)
    m = metrics_by_model(rows)["trained"]
    print(json.dumps(m))
    assert (m["tp"], m["fn"], m["fp"], m["tn"]) == (4, 1, 2, 3), m
    assert f"{m['recall_damaged']:.3f}" == "0.800", m
    assert f"{m['precision_damaged']:.3f}" == "0.667", m
    assert f"{m['f1_damaged']:.3f}" == "0.727", m
    # null answers are wrong in both directions
    nulls = [{"model": "x", "truth": {"label": "damaged"}, "answer": None},
             {"model": "x", "truth": {"label": "undamaged"}, "answer": None}]
    assert confusion(nulls) == {"tp": 0, "fn": 1, "fp": 1, "tn": 0}
    # parsing: logprobs of the label value tokens only
    content = '{"label": "damaged", "summary_th": "พบอาคารเสียหาย"}'
    lp = [{"token": '{"', "logprob": -0.0001}, {"token": "label", "logprob": -0.0002},
          {"token": '": "', "logprob": -0.0001}, {"token": "dam", "logprob": -0.0410},
          {"token": "aged", "logprob": -0.0003}, {"token": '",', "logprob": -0.0001},
          {"token": content[content.index(' "summary_th'):], "logprob": -0.5}]
    raw, answer, err = parse_completion(content, lp, 20)
    assert err is None and answer == {"label": "damaged", "p_pct": 95, "summary_len": 14}, (answer, err)
    assert [t["token"] for t in raw["logprobs"]] == ["dam", "aged"], raw
    _, bad, err = parse_completion('{"label": "maybe", "summary_th": "x"}', [], 5)
    assert bad is None and err
    print("self-test OK: recall 0.800 · precision 0.667 · f1 0.727")
    return 0


# ---------------------------------------------------------------- response parsing (DESIGN.md 5.3)


def parse_completion(content: str, token_logprobs: list[dict], completion_tokens) -> tuple[dict, dict | None, str | None]:
    raw = {"text": content, "logprobs": [], "completion_tokens": completion_tokens}
    try:
        obj = json.loads(content)
    except (json.JSONDecodeError, TypeError) as exc:
        return raw, None, f"invalid JSON: {exc}"
    if not isinstance(obj, dict) or obj.get("label") not in LABELS or not isinstance(obj.get("summary_th"), str):
        return raw, None, "answer must be an object with label in {damaged, undamaged} and string summary_th"
    match = LABEL_RE.search(content)
    if not match:
        return raw, None, "label not found in response text"
    lo, hi = match.span(1)
    # Offsets only need to be exact up to the end of the label value (later Thai tokens may be byte pieces).
    joined, spans = "", []
    for tok in token_logprobs or []:
        if len(joined) >= hi:
            break
        start = len(joined)
        joined += tok["token"]
        spans.append((start, len(joined), tok))
    if len(joined) < hi or joined[:hi] != content[:hi]:
        return raw, None, "logprobs do not align with the response text"
    picked = [{"token": t["token"], "logprob": t["logprob"]} for s, e, t in spans if s < hi and e > lo]
    if not picked:
        return raw, None, "no logprobs for the label value"
    raw["logprobs"] = picked
    conf_pct = max(0, min(100, math.floor(math.exp(sum(t["logprob"] for t in picked)) * 100)))
    p_pct = conf_pct if obj["label"] == "damaged" else 100 - conf_pct
    return raw, {"label": obj["label"], "p_pct": p_pct, "summary_len": len(obj["summary_th"].strip())}, None


# ---------------------------------------------------------------- requests


def iso_ms(ts: float) -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(ts)) + f".{int(ts * 1000) % 1000:03d}Z"


def call_one(args, tag: str, system_prompt: str, image_size: int, item: dict, model: str) -> dict:
    from train_lora import MAX_TOKENS, image_data_url, request_messages

    data_url = image_data_url(Path(item["image_path"]), image_size)
    body = {
        "model": MODELS[model], "temperature": 0, "max_tokens": MAX_TOKENS, "logprobs": True, "top_logprobs": 1,
        "stream": False,
        "messages": request_messages(system_prompt, data_url),
    }
    req = urllib.request.Request(args.base_url.rstrip("/") + "/v1/chat/completions", data=json.dumps(body).encode(),
                                 method="POST", headers={"Content-Type": "application/json",
                                                         "Authorization": f"Bearer {args.api_key}"})
    row = {"tag": tag, "id": item["id"], "model": model, "request_id": None, "x_upstream": None}
    t_send = time.time()
    status, payload, error = 0, None, None
    try:
        with urllib.request.urlopen(req, timeout=args.timeout) as resp:
            status = resp.status
            row["request_id"] = resp.headers.get("X-Request-Id")
            row["x_upstream"] = resp.headers.get("X-Upstream")
            payload = json.loads(resp.read().decode("utf-8"))
        if time.time() - t_send > args.timeout:  # whole reply later than 60 s counts as a timeout
            status, payload, error = 0, None, f"timeout: reply after {time.time() - t_send:.1f} s"
    except urllib.error.HTTPError as exc:
        status = exc.code
        row["request_id"] = exc.headers.get("X-Request-Id")
        row["x_upstream"] = exc.headers.get("X-Upstream")
        error = f"HTTP {exc.code}: {exc.read()[:200].decode('utf-8', 'replace')}"
    except Exception as exc:  # connection refused / timeout -> status 0
        error = f"{type(exc).__name__}: {exc}"
    t_recv = time.time()
    raw, answer = {"text": "", "logprobs": [], "completion_tokens": 0}, None
    if payload is not None:
        try:
            choice = payload["choices"][0]
            content = choice["message"]["content"]
            lp = (choice.get("logprobs") or {}).get("content") or []
            raw, answer, error = parse_completion(content, lp, (payload.get("usage") or {}).get("completion_tokens"))
        except (KeyError, IndexError, TypeError) as exc:
            error = f"unexpected response shape: {exc}"
    row.update({"t_send": iso_ms(t_send), "t_recv": iso_ms(t_recv), "status": status, "raw": raw, "answer": answer,
                "truth": {"label": item["label"], "p_pct": 100 if item["label"] == "damaged" else 0,
                          "summary_len": len(item["summary_th"].strip())},
                "error": error})
    return row


def run(args) -> int:
    from train_lora import load_split, read_system_prompt, student_tag

    data_dir = args.data_dir.resolve()
    split = load_split(data_dir)
    items = split["val"][: args.limit] if args.limit else split["val"]
    cfg_path = args.train_config or data_dir / "train-config.json"
    image_size = args.image_size or json.loads(Path(cfg_path).read_text(encoding="utf-8"))["image_size"]
    system_prompt = read_system_prompt(data_dir)
    tag = student_tag()
    models = [m.strip() for m in args.models.split(",") if m.strip()]
    for model in models:
        if model not in MODELS:
            raise SystemExit(f"unknown model {model!r}; use {','.join(MODELS)}")
    if not args.api_key:
        raise SystemExit("set AI_API_KEY (or --api-key)")

    out_path = args.output.resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    lock = threading.Lock()
    rows: list[dict] = []
    with out_path.open("w", encoding="utf-8") as fh:
        for model in models:  # baseline first, then trained; each image is sent once per model
            done = 0

            def task(item, model=model):
                nonlocal done
                row = call_one(args, tag, system_prompt, image_size, item, model)
                with lock:
                    fh.write(json.dumps(row, ensure_ascii=False) + "\n")
                    fh.flush()
                    rows.append(row)
                    done += 1
                    if done % 50 == 0 or done == len(items):
                        print(f"[{model}] {done}/{len(items)} errors={sum(1 for r in rows if r['model'] == model and r['error'])}",
                              flush=True)

            with ThreadPoolExecutor(max_workers=args.concurrency) as pool:
                list(pool.map(task, items))
    report(rows, args.metrics_out or out_path.with_name("val_metrics.json"))
    return 0


def report(rows: list[dict], metrics_path: Path | None) -> dict:
    result = metrics_by_model(rows)
    for model, m in result.items():
        print(f"{model:9s} n={m['n']} TP={m['tp']} FN={m['fn']} FP={m['fp']} TN={m['tn']} "
              f"recall_damaged={m['recall_damaged']:.3f} precision_damaged={m['precision_damaged']:.3f} "
              f"f1_damaged={m['f1_damaged']:.3f}")
    if "baseline" in result and "trained" in result:
        print(f"delta f1_damaged (trained - baseline) = {result['trained']['f1_damaged'] - result['baseline']['f1_damaged']:+.3f}")
    if metrics_path:
        Path(metrics_path).write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    return result


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--self-test", action="store_true")
    p.add_argument("--metrics-only", type=Path, default=None, metavar="JSONL")
    p.add_argument("--base-url", default=os.environ.get("AI_BASE_URL", "http://127.0.0.1:8080"))
    p.add_argument("--api-key", default=os.environ.get("AI_API_KEY", ""))
    p.add_argument("--data-dir", type=Path, default=None, help="folder with split.json, images/, prompt.md")
    p.add_argument("--train-config", type=Path, default=None, help="train-config.json (default: <data-dir>/train-config.json)")
    p.add_argument("--image-size", type=int, default=None, help="override image_size (must match training)")
    p.add_argument("--models", default="baseline,trained")
    p.add_argument("--output", type=Path, default=None, help="default <data-dir>/val_predictions.jsonl")
    p.add_argument("--metrics-out", type=Path, default=None)
    p.add_argument("--concurrency", type=int, default=16)
    p.add_argument("--timeout", type=float, default=60.0)
    p.add_argument("--limit", type=int, default=None)
    args = p.parse_args(argv)
    if args.self_test:
        return self_test()
    if args.metrics_only:
        rows = [json.loads(line) for line in args.metrics_only.read_text(encoding="utf-8").splitlines() if line.strip()]
        report(rows, args.metrics_out)
        return 0
    from common import DATA_ROOT, RESULTS_ROOT

    args.data_dir = args.data_dir or DATA_ROOT
    args.train_config = args.train_config or RESULTS_ROOT / "train" / "train-config.json"
    args.output = args.output or RESULTS_ROOT / "train" / "val_predictions.jsonl"
    return run(args)


if __name__ == "__main__":
    sys.exit(main())
