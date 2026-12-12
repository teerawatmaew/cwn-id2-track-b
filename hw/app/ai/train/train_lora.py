#!/usr/bin/env python3
"""Train the StormEye LoRA adapter on Qwen/Qwen3-VL-2B-Instruct within the 60-minute `train` phase.

Real run (rented node, 1 or 2 GPUs; DDP via torchrun):
    torchrun --nproc_per_node 2 ai/train/train_lora.py --data-dir ~/hw/data --output ~/hw/results/train

Dry run (CPU, no model weights; checks data pipeline, target JSON and the time guard):
    NONCE=... python3 ai/train/train_lora.py --dry-run --limit 8
CPU smoke test of the real loop (real model, 2 optimizer steps, tiny subset; never for the real run):
    NONCE=... python3 ai/train/train_lora.py --device cpu --max-steps 2 --limit 4 --val-limit 2 \
        --per-device-batch-size 1 --grad-accum 1 --val-batch-size 1 --num-workers 0 --output /tmp/smoke

Outputs in --output: train-log.csv (every optimizer step) · val-log.csv (every epoch) · train-config.json ·
curves.png · model-card.json · weights/adapter/ + weights/adapter.tar.gz (selected by validation only).
Training targets are JSON {"label", "summary_th"} in that field order. No augmentation: one image, one
sample; images are never rotated or flipped.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import math
import os
import random
import shutil
import sys
import tarfile
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

try:
    from common import APP_ROOT, DATA_ROOT, NONCE, ORDER, RESULTS_ROOT, SEED, SUMMARY_TEMPLATES, summary_for
except RuntimeError as nonce_error:  # common.py rejects nonces that are not 12 characters long
    if "--dry-run" not in sys.argv or not os.environ.get("NONCE", "").strip():
        raise
    # Dry-run only: keep the same SEED/ORDER formulas for test nonces such as "dryrun0000000000".
    NONCE = os.environ["NONCE"].strip()
    SEED = int(hashlib.sha256(NONCE.encode("utf-8")).hexdigest()[:8], 16)
    APP_ROOT = Path(__file__).resolve().parents[2]
    import importlib.util

    _src = (Path(__file__).resolve().parent / "common.py").read_text(encoding="utf-8")
    _src = _src.replace("NONCE = get_nonce()", f"NONCE = {NONCE!r}")
    _spec = importlib.util.spec_from_loader("common", loader=None)
    _common = importlib.util.module_from_spec(_spec)
    _common.__file__ = str(Path(__file__).resolve().parent / "common.py")
    exec(compile(_src, "common.py", "exec"), _common.__dict__)
    sys.modules["common"] = _common
    ORDER, SUMMARY_TEMPLATES, summary_for = _common.ORDER, _common.SUMMARY_TEMPLATES, _common.summary_for
    DATA_ROOT, RESULTS_ROOT = _common.DATA_ROOT, _common.RESULTS_ROOT
    print(f"[dry-run] NONCE {NONCE!r} is not 12 chars; SEED computed with the common.py formula", file=sys.stderr)

BASE_MODEL = "Qwen/Qwen3-VL-2B-Instruct"
LABELS = ("damaged", "undamaged")
MAX_TOKENS = 128  # generation limit used by the baseline, the trained model and serving
# Same user text as the Dispatcher / eval_val.py request (DESIGN.md 5.1).
USER_TEXT = 'ประเมินภาพนี้ ตอบ JSON {"label": "damaged|undamaged", "summary_th": "..."}'
LABEL_PREFIX = '{"label": "'

DEFAULT_CONFIG = {
    "lora_rank": 16,
    "lora_alpha": 32,
    "lora_dropout": 0.05,
    "epochs": 2,
    "batch_size": 16,  # global optimizer batch = per_device_batch_size × gpus × grad_accum
    # 4 × 2 GPUs × 2 = 16. Per-device 8 without gradient checkpointing needs ~22-24 GB (seq ≈ 550 tokens incl.
    # 196 image tokens + Thai system prompt; logits over a 152k vocab) and can OOM on 24 GB cards.
    "per_device_batch_size": 4,
    "grad_accum": 2,
    "learning_rate": 1e-4,
    "warmup_ratio": 0.03,
    "image_size": 448,  # 128×128 source images upscaled (bicubic) before training and serving
}
TIME_LIMIT_MAX_MIN = 58.0  # the phase limit is 60 min; never allow a budget beyond this


# ----------------------------------------------------------------------------------------------------------
# Shared helpers (also imported by eval_val.py so training and serving use one image/prompt format)
# ----------------------------------------------------------------------------------------------------------


def utc_now() -> str:
    now = datetime.now(timezone.utc)
    return now.strftime("%Y-%m-%dT%H:%M:%S.") + f"{now.microsecond // 1000:03d}Z"


def student_tag() -> str:
    tag = os.environ.get("STUDENT_TAG", "").strip()
    return tag or f"hw-2b-{NONCE[:6]}"


def load_image(path: Path, image_size: int):
    """Open one image as RGB and upscale it to image_size × image_size. No rotation, flip or crop."""
    from PIL import Image

    with Image.open(path) as img:
        img = img.convert("RGB")
        if img.size != (image_size, image_size):
            img = img.resize((image_size, image_size), Image.BICUBIC)
        return img


def image_png_bytes(path: Path, image_size: int) -> bytes:
    buf = io.BytesIO()
    load_image(path, image_size).save(buf, format="PNG")
    return buf.getvalue()


def image_data_url(path: Path, image_size: int) -> str:
    """The image exactly as every caller sends it: RGB, bicubic to image_size², lossless PNG, base64."""
    import base64

    return "data:image/png;base64," + base64.b64encode(image_png_bytes(path, image_size)).decode("ascii")


def request_messages(system_prompt: str, data_url: str) -> list[dict]:
    """OpenAI chat messages used by eval_val.py, eval_hidden.py, loadgen.py and the web Dispatcher
    (web/dispatcher/index.ts requestBody): system prompt, then [image, USER_TEXT] — same order as training."""
    return [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": [{"type": "image_url", "image_url": {"url": data_url}},
                                     {"type": "text", "text": USER_TEXT}]},
    ]


def read_system_prompt(data_dir: Path) -> str:
    for candidate in (data_dir / "prompt.md", Path(__file__).with_name("prompt.md")):
        if candidate.is_file():
            return candidate.read_text(encoding="utf-8").strip()
    raise FileNotFoundError("prompt.md not found")


def target_json(label: str, summary_th: str) -> str:
    """Training target: one JSON object with fields in the order label, summary_th."""
    if label not in LABELS:
        raise ValueError(f"bad label {label!r}")
    return json.dumps({"label": label, "summary_th": summary_th.strip()}, ensure_ascii=False)


def check_target(text: str, label: str) -> None:
    obj = json.loads(text)
    if list(obj) != ["label", "summary_th"] or obj["label"] != label:
        raise ValueError(f"target JSON has wrong fields/order: {text}")
    if not isinstance(obj["summary_th"], str) or not obj["summary_th"]:
        raise ValueError(f"empty summary_th: {text}")
    if any(ch.isdigit() for ch in obj["summary_th"]):
        raise ValueError(f"summary_th must not contain confidence numbers: {text}")
    if not text.startswith(LABEL_PREFIX + label):
        raise ValueError(f"target must start with the label value: {text}")


def chat_messages(system_prompt: str, with_image_placeholder: bool = True) -> list[dict]:
    image_part = {"type": "image"} if with_image_placeholder else None
    return [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": [image_part, {"type": "text", "text": USER_TEXT}]},
    ]


def load_split(data_dir: Path) -> dict:
    split = json.loads((data_dir / "split.json").read_text(encoding="utf-8"))
    for name in ("train", "val"):
        for item in split[name]:
            item["image_path"] = str((data_dir / item["image"]).resolve())
            if item["label"] not in LABELS:
                raise ValueError(f"bad label in split.json: {item}")
    return split


def make_synthetic_split(data_dir: Path, n: int, seed: int) -> None:
    """Dry-run helper: create n tiny 128×128 PNGs and a split.json shaped like prepare_data.py output."""
    from PIL import Image

    rng = random.Random(seed)
    images = data_dir / "images"
    images.mkdir(parents=True, exist_ok=True)
    items = []
    for idx in range(n):
        label = LABELS[idx % 2]
        base = (120, 95, 70) if label == "damaged" else (70, 120, 75)
        img = Image.new("RGB", (128, 128), base)
        px = img.load()
        for _ in range(600):
            x, y = rng.randrange(128), rng.randrange(128)
            px[x, y] = tuple(min(255, max(0, c + rng.randint(-40, 40))) for c in base)
        rel = f"images/dry-{idx:02d}-{label}.png"
        img.save(data_dir / rel, format="PNG")
        sha = hashlib.sha256((data_dir / rel).read_bytes()).hexdigest()
        items.append({"id": str(idx), "source_index": idx, "label": label, "label_id": LABELS.index(label),
                      "image": rel, "sha256": sha, "summary_th": summary_for(label, idx)})
    n_val = max(2, n // 4)
    payload = {"dataset": "synthetic-dry-run", "nonce": NONCE, "seed": seed,
               "train": items[:-n_val], "val": items[-n_val:]}
    (data_dir / "split.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def limit_items(items: list[dict], limit: int | None) -> list[dict]:
    """Keep a label-balanced prefix (used by --limit for smoke tests)."""
    if not limit or limit >= len(items):
        return list(items)
    per = {label: [it for it in items if it["label"] == label] for label in LABELS}
    out: list[dict] = []
    i = 0
    while len(out) < limit:
        for label in LABELS:
            if i < len(per[label]) and len(out) < limit:
                out.append(per[label][i])
        i += 1
    return out


def prf(tp: int, fp: int, fn: int) -> dict[str, float]:
    recall = tp / (tp + fn) if tp + fn else 0.0
    precision = tp / (tp + fp) if tp + fp else 0.0
    f1 = 2 * tp / (2 * tp + fp + fn) if 2 * tp + fp + fn else 0.0
    return {"recall_damaged": recall, "precision_damaged": precision, "f1_damaged": f1}


# ----------------------------------------------------------------------------------------------------------
# Time guard: soft stop (budget) + hard watchdog, both strictly below 60 minutes
# ----------------------------------------------------------------------------------------------------------


class TimeGuard:
    """Decides when to stop training so that the whole `train` phase ends before 60 minutes.

    * Soft stop: before each optimizer step, stop if elapsed + 2×(mean step time) + reserve > budget,
      where reserve covers one validation pass plus saving the adapter.
    * Hard stop: a daemon watchdog terminates the process at hard_limit (< 60 min) no matter what.
    `clock` is injectable so --dry-run can simulate a long run with a virtual clock.
    """

    def __init__(self, budget_min: float, hard_limit_min: float, clock=time.monotonic, save_reserve_s: float = 90.0):
        budget_min = min(budget_min, TIME_LIMIT_MAX_MIN)
        hard_limit_min = min(hard_limit_min, TIME_LIMIT_MAX_MIN + 1.0)
        if budget_min >= hard_limit_min:
            budget_min = hard_limit_min - 1.0
        self.budget_s = budget_min * 60.0
        self.hard_s = hard_limit_min * 60.0
        self.clock = clock
        self.t0 = clock()
        self.step_times: list[float] = []
        self.val_seconds = 0.0
        self.save_reserve_s = save_reserve_s
        self.stop_reason: str | None = None

    def elapsed(self) -> float:
        return self.clock() - self.t0

    def record_step(self, seconds: float) -> None:
        self.step_times.append(seconds)
        del self.step_times[:-50]

    def reserve(self) -> float:
        return self.val_seconds + self.save_reserve_s

    def should_stop(self) -> bool:
        mean_step = sum(self.step_times) / len(self.step_times) if self.step_times else 0.0
        if self.elapsed() + 2.0 * mean_step + self.reserve() > self.budget_s:
            self.stop_reason = (f"time guard: elapsed {self.elapsed() / 60:.2f} min + step {mean_step:.1f}s "
                                f"+ reserve {self.reserve():.0f}s > budget {self.budget_s / 60:.1f} min")
            return True
        return False

    def can_validate(self) -> bool:
        return self.elapsed() + self.reserve() <= self.budget_s

    def start_watchdog(self, on_fire) -> None:
        """Real-time watchdog. Fires once at hard_limit from process start; on_fire must not return."""
        remaining = self.hard_s - (time.monotonic() - PROCESS_T0)

        def fire():
            on_fire(f"hard time limit {self.hard_s / 60:.1f} min reached; aborting")

        timer = threading.Timer(max(0.0, remaining), fire)
        timer.daemon = True
        timer.start()


PROCESS_T0 = time.monotonic()


class VirtualClock:
    def __init__(self) -> None:
        self.now = 0.0

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


# ----------------------------------------------------------------------------------------------------------
# Logs, config, curves
# ----------------------------------------------------------------------------------------------------------

TRAIN_LOG_HEADER = ["tag", "ts_utc", "step", "epoch", "train_loss", "lr", "gpu_mem_mb"]
VAL_LOG_HEADER = ["tag", "ts_utc", "epoch", "step", "val_loss", "val_metric"]


class CsvLog:
    def __init__(self, path: Path, header: list[str]) -> None:
        self.path = path
        self.header = header
        with path.open("w", newline="", encoding="utf-8") as fh:
            csv.writer(fh).writerow(header)

    def write(self, row: dict) -> None:
        with self.path.open("a", newline="", encoding="utf-8") as fh:
            csv.writer(fh).writerow([row[key] for key in self.header])
            fh.flush()
            os.fsync(fh.fileno())


def read_csv(path: Path) -> list[dict]:
    with path.open(encoding="utf-8") as fh:
        return list(csv.DictReader(fh))


def plot_curves(out_dir: Path) -> Path:
    """curves.png: train/val loss (left) and validation f1_damaged (right). Two panels, never two y-axes."""
    train_rows = read_csv(out_dir / "train-log.csv")
    val_rows = read_csv(out_dir / "val-log.csv")
    tx = [float(r["epoch"]) for r in train_rows]
    ty = [float(r["train_loss"]) for r in train_rows]
    vx = [float(r["epoch"]) for r in val_rows]
    vl = [float(r["val_loss"]) for r in val_rows]
    vm = [float(r["val_metric"]) for r in val_rows]
    path = out_dir / "curves.png"
    blue, orange, ink, muted, grid = "#2a78d6", "#eb6834", "#0b0b0b", "#52514e", "#e6e5e0"
    try:
        import matplotlib

        matplotlib.use("Agg")
        import matplotlib.pyplot as plt

        fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12, 4.5), dpi=120)
        ax1.plot(tx, ty, color=blue, linewidth=2, label="train loss")
        ax1.plot(vx, vl, color=orange, linewidth=2, marker="o", markersize=6, label="val loss")
        ax1.set_title(f"Loss · {student_tag()}", color=ink)
        ax1.set_xlabel("epoch", color=muted)
        ax1.legend(frameon=False)
        ax2.plot(vx, vm, color=blue, linewidth=2, marker="o", markersize=6)
        ax2.set_title("Validation f1_damaged", color=ink)
        ax2.set_xlabel("epoch", color=muted)
        ax2.set_ylim(0, 1)
        for ax in (ax1, ax2):
            ax.grid(color=grid, linewidth=0.8)
            for side in ("top", "right"):
                ax.spines[side].set_visible(False)
        for x, y in zip(vx, vm):
            ax2.annotate(f"{y:.3f}", (x, y), textcoords="offset points", xytext=(0, 8), ha="center", color=ink)
        fig.tight_layout()
        fig.savefig(path)
        plt.close(fig)
        return path
    except ImportError:
        pass
    # Fallback without matplotlib (e.g. CPU dry-run): simple PIL line charts with the same layout.
    from PIL import Image, ImageDraw

    W, H, pad = 1200, 450, 50
    img = Image.new("RGB", (W, H), "#fcfcfb")
    draw = ImageDraw.Draw(img)

    def panel(x0, title, series, y_range=None):
        x1, y0, y1 = x0 + W // 2 - 2 * pad, pad + 20, H - pad
        draw.text((x0, pad - 10), title, fill=ink)
        draw.line([(x0, y1), (x1, y1)], fill=muted)
        pts = [p for s in series for p in s[1]]
        if not pts:
            return
        xs = [p[0] for p in pts] or [0.0]
        ys = [p[1] for p in pts] or [0.0]
        xmin, xmax = min(xs), max(xs) if max(xs) > min(xs) else min(xs) + 1
        ymin, ymax = y_range or (min(ys), max(ys) if max(ys) > min(ys) else min(ys) + 1)
        for frac in (0.0, 0.5, 1.0):
            yy = y1 - frac * (y1 - y0)
            draw.line([(x0, yy), (x1, yy)], fill=grid)
            draw.text((x0 - 40, yy - 6), f"{ymin + frac * (ymax - ymin):.2f}", fill=muted)
        for ly, (name, data, color) in enumerate(series):
            scaled = [(x0 + (x - xmin) / (xmax - xmin) * (x1 - x0), y1 - (y - ymin) / (ymax - ymin) * (y1 - y0))
                      for x, y in data]
            if len(scaled) > 1:
                draw.line(scaled, fill=color, width=2)
            for sx, sy in scaled if len(data) <= 20 else []:
                draw.ellipse([sx - 4, sy - 4, sx + 4, sy + 4], fill=color)
            draw.text((x1 - 110, y0 + 14 * ly), f"- {name}", fill=color)

    panel(pad, f"Loss by epoch · {student_tag()}",
          [("train loss", list(zip(tx, ty)), blue), ("val loss", list(zip(vx, vl)), orange)])
    panel(W // 2 + pad, "Validation f1_damaged by epoch", [("f1_damaged", list(zip(vx, vm)), blue)], (0.0, 1.0))
    img.save(path)
    return path


def sha256_path(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def pack_adapter(adapter_dir: Path, weights_dir: Path) -> Path:
    tar_path = weights_dir / "adapter.tar.gz"
    with tarfile.open(tar_path, "w:gz") as tar:
        tar.add(adapter_dir, arcname="adapter")
    return tar_path


def write_model_card(out_dir: Path, train_seconds: float, best_epoch, files: list[Path]) -> None:
    card = {
        "tag": student_tag(),
        "base_model": BASE_MODEL,
        "train_seconds": round(train_seconds, 1),
        "best_epoch": best_epoch,
        "files": [{"name": f.name, "sha256": sha256_path(f), "bytes": f.stat().st_size} for f in files],
    }
    (out_dir / "model-card.json").write_text(json.dumps(card, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def build_config(args, world_size: int) -> dict:
    cfg = dict(DEFAULT_CONFIG)
    if args.config:
        cfg.update(json.loads(Path(args.config).read_text(encoding="utf-8")))
    for key in ("lora_rank", "epochs", "per_device_batch_size", "grad_accum", "learning_rate", "image_size"):
        value = getattr(args, key)
        if value is not None:
            cfg[key] = value
    cfg["batch_size"] = cfg["per_device_batch_size"] * world_size * cfg["grad_accum"]
    return cfg


def config_record(cfg: dict, args, world_size: int, n_train: int, n_val: int) -> dict:
    return {
        "tag": student_tag(),
        "base_model": BASE_MODEL,
        "method": "lora",
        "seed": SEED,
        "epochs": cfg["epochs"],
        "batch_size": cfg["batch_size"],
        "per_device_batch_size": cfg["per_device_batch_size"],
        "grad_accum": cfg["grad_accum"],
        "learning_rate": cfg["learning_rate"],
        "warmup_ratio": cfg["warmup_ratio"],
        "lr_schedule": "linear warmup + cosine decay",
        "image_size": cfg["image_size"],
        "lora_rank": cfg["lora_rank"],
        "lora_alpha": cfg["lora_alpha"],
        "lora_dropout": cfg["lora_dropout"],
        "lora_target": "language model q/k/v/o/gate/up/down_proj (vision tower frozen)",
        "gpus": world_size,
        "max_tokens": MAX_TOKENS,
        "target_format": '{"label": "damaged|undamaged", "summary_th": "..."}',
        "user_text": USER_TEXT,
        "augmentation": "none (no rotation/flip; 1 image = 1 call)",
        "n_train": n_train,
        "n_val": n_val,
        "time_budget_min": args.time_budget_min,
        "hard_limit_min": args.hard_limit_min,
        "selected_checkpoint": None,
        "dry_run": bool(args.dry_run),
    }


def write_json(path: Path, obj: dict) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)


# ----------------------------------------------------------------------------------------------------------
# Dry run: whole pipeline except the model
# ----------------------------------------------------------------------------------------------------------


def dry_run(args) -> int:
    out_dir = args.output.resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    data_dir = args.data_dir.resolve() if args.data_dir else out_dir / "data"
    if not (data_dir / "split.json").is_file():
        print(f"[dry-run] no split.json in {data_dir}; creating {args.limit or 8} synthetic images")
        make_synthetic_split(data_dir, args.limit or 8, SEED)
    split = load_split(data_dir)
    cfg = build_config(args, world_size=1)
    cfg["per_device_batch_size"] = min(cfg["per_device_batch_size"], 2)
    cfg["batch_size"] = cfg["per_device_batch_size"] * cfg["grad_accum"]
    limit = args.limit or 8
    n_val = max(2, limit // 4)
    train_items = limit_items(split["train"], limit - n_val)
    val_items = limit_items(split["val"], n_val)
    random.seed(SEED)

    system_prompt = read_system_prompt(data_dir)
    print(f"[dry-run] NONCE={NONCE} SEED={SEED} tag={student_tag()} train={len(train_items)} val={len(val_items)}")
    print(f"[dry-run] system prompt: {len(system_prompt)} chars · user text: {USER_TEXT}")

    tokenizer = None
    if args.tokenizer:
        from transformers import AutoTokenizer

        tokenizer = AutoTokenizer.from_pretrained(args.tokenizer)

    # Data pipeline + target JSON checks on every sample.
    for item in train_items + val_items:
        img = load_image(Path(item["image_path"]), cfg["image_size"])
        assert img.size == (cfg["image_size"], cfg["image_size"]) and img.mode == "RGB", img
        text = target_json(item["label"], item["summary_th"])
        check_target(text, item["label"])
        assert item["summary_th"].strip() in SUMMARY_TEMPLATES[item["label"]], item
        if tokenizer is not None:
            n_tok = len(tokenizer.encode(text + "<|im_end|>", add_special_tokens=False))
            assert n_tok <= MAX_TOKENS, (n_tok, text)
    sample = train_items[0]
    print(f"[dry-run] sample target: {target_json(sample['label'], sample['summary_th'])}")
    if tokenizer is None:
        longest = max(len(target_json(i["label"], i["summary_th"]).encode()) for i in train_items + val_items)
        print(f"[dry-run] longest target {longest} UTF-8 bytes (token count checked in real runs, limit {MAX_TOKENS})")

    # Training loop with a fake loss and a virtual clock, so the time guard is exercised.
    clock = VirtualClock()
    guard = TimeGuard(args.time_budget_min, args.hard_limit_min, clock=clock)
    guard.val_seconds = args.val_reserve_seconds
    train_log = CsvLog(out_dir / "train-log.csv", TRAIN_LOG_HEADER)
    val_log = CsvLog(out_dir / "val-log.csv", VAL_LOG_HEADER)
    epochs = args.epochs if args.epochs is not None else 100  # many epochs so the guard has to cut in
    cfg["epochs"] = epochs
    config = config_record(cfg, args, 1, len(train_items), len(val_items))
    write_json(out_dir / "train-config.json", config)
    steps_per_epoch = math.ceil(len(train_items) / cfg["batch_size"])
    total_steps = steps_per_epoch * epochs
    step, stopped, best = 0, False, None
    rng = random.Random(SEED)
    for epoch in range(epochs):
        order = list(range(len(train_items)))
        rng.shuffle(order)
        epoch_start_step = step
        for b in range(steps_per_epoch):
            if guard.should_stop():
                stopped = True
                break
            batch = [train_items[i] for i in order[b * cfg["batch_size"]:(b + 1) * cfg["batch_size"]]]
            _ = [target_json(it["label"], it["summary_th"]) for it in batch]
            clock.advance(args.dry_run_step_seconds)
            guard.record_step(args.dry_run_step_seconds)
            step += 1
            lr = lr_at(step, total_steps, cfg["learning_rate"], cfg["warmup_ratio"])
            train_log.write({"tag": student_tag(), "ts_utc": utc_now(), "step": step,
                             "epoch": f"{step / steps_per_epoch:.4f}", "train_loss": f"{2.0 / math.sqrt(step):.5f}",
                             "lr": f"{lr:.3e}", "gpu_mem_mb": 0})
        if stopped and step == epoch_start_step:  # nothing new to validate
            break
        if stopped and not guard.can_validate():
            break
        t_val = clock()
        clock.advance(args.dry_run_step_seconds)  # pretend validation costs one step
        guard.val_seconds = clock() - t_val
        tp = sum(1 for it in val_items if it["label"] == "damaged")
        metric = prf(tp, 0, 0)["f1_damaged"] * min(1.0, step / total_steps + 0.5)
        val_log.write({"tag": student_tag(), "ts_utc": utc_now(), "epoch": f"{step / steps_per_epoch:.4f}",
                       "step": step, "val_loss": f"{1.5 / math.sqrt(step):.5f}", "val_metric": f"{metric:.4f}"})
        if best is None or metric > best[1]:
            best = (epoch + 1, metric, step)
        if stopped:
            break

    elapsed_min = guard.elapsed() / 60
    print(f"[dry-run] steps={step} virtual elapsed={elapsed_min:.1f} min stopped_by_guard={stopped}")
    if guard.stop_reason:
        print(f"[dry-run] {guard.stop_reason}")
    assert elapsed_min < 60.0, "time guard failed: virtual run reached 60 minutes"
    if epochs * steps_per_epoch * args.dry_run_step_seconds > args.time_budget_min * 60:
        assert stopped, "time guard should have stopped a run longer than the budget"

    # Fake adapter so the packaging / model-card path is exercised too.
    weights = out_dir / "weights"
    adapter = weights / "adapter"
    adapter.mkdir(parents=True, exist_ok=True)
    write_json(adapter / "adapter_config.json", {"dry_run": True, "r": cfg["lora_rank"], "base_model_name_or_path": BASE_MODEL})
    tar_path = pack_adapter(adapter, weights)
    config.update({"selected_checkpoint": f"epoch-{best[0]} (step {best[2]})" if best else None,
                   "stopped_by_time_guard": stopped, "train_seconds_virtual": round(guard.elapsed(), 1)})
    write_json(out_dir / "train-config.json", config)
    curves = plot_curves(out_dir)
    write_model_card(out_dir, guard.elapsed(), best[0] if best else None, [tar_path])
    print(f"[dry-run] wrote {out_dir}/train-log.csv val-log.csv train-config.json {curves.name} model-card.json weights/")
    print("[dry-run] OK")
    return 0


def lr_at(step: int, total_steps: int, peak: float, warmup_ratio: float) -> float:
    warmup = max(1, int(total_steps * warmup_ratio))
    if step <= warmup:
        return peak * step / warmup
    progress = min(1.0, (step - warmup) / max(1, total_steps - warmup))
    return peak * 0.5 * (1.0 + math.cos(math.pi * progress))


# ----------------------------------------------------------------------------------------------------------
# Real training (GPU; torch/transformers/peft imported lazily)
# ----------------------------------------------------------------------------------------------------------


def train(args) -> int:
    import numpy as np
    import torch
    import torch.distributed as dist
    from peft import LoraConfig, get_peft_model
    from torch.nn.parallel import DistributedDataParallel as DDP
    from transformers import AutoModelForImageTextToText, AutoProcessor, set_seed

    world_size = int(os.environ.get("WORLD_SIZE", "1"))
    rank = int(os.environ.get("RANK", "0"))
    local_rank = int(os.environ.get("LOCAL_RANK", "0"))
    distributed = world_size > 1
    on_cuda = args.device == "cuda"
    if distributed:
        dist.init_process_group("nccl" if on_cuda else "gloo")
    if on_cuda:
        torch.cuda.set_device(local_rank)
        device = torch.device("cuda", local_rank)
    else:  # CPU smoke test only (--device cpu --max-steps 2); never used for the real run
        device = torch.device("cpu")
    amp_device = "cuda" if on_cuda else "cpu"
    is_main = rank == 0

    def log(msg: str) -> None:
        if is_main:
            print(f"[{utc_now()}] {msg}", flush=True)

    guard = TimeGuard(args.time_budget_min, args.hard_limit_min)
    guard.val_seconds = args.val_reserve_seconds  # replaced by the measured duration after the first validation

    def abort(reason: str) -> None:
        print(f"[rank {rank}] {reason}", file=sys.stderr, flush=True)
        os._exit(3)

    guard.start_watchdog(abort)

    random.seed(SEED)
    np.random.seed(SEED % (2**32))
    torch.manual_seed(SEED)
    if on_cuda:
        torch.cuda.manual_seed_all(SEED)
    set_seed(SEED)

    out_dir = args.output.resolve()
    data_dir = (args.data_dir or out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    split = load_split(data_dir)
    train_items = limit_items(split["train"], args.limit)
    val_items = limit_items(split["val"], args.val_limit)
    cfg = build_config(args, world_size)
    system_prompt = read_system_prompt(data_dir)
    for item in train_items + val_items:
        check_target(target_json(item["label"], item["summary_th"]), item["label"])

    processor = AutoProcessor.from_pretrained(args.model)
    tokenizer = processor.tokenizer
    tokenizer.padding_side = "right"
    prompt_text = processor.apply_chat_template(chat_messages(system_prompt), tokenize=False, add_generation_prompt=True)
    end_text = "<|im_end|>"
    asst_ids = tokenizer.encode("<|im_start|>assistant\n", add_special_tokens=False)
    for item in train_items:
        n_tok = len(tokenizer.encode(target_json(item["label"], item["summary_th"]) + end_text, add_special_tokens=False))
        if n_tok > MAX_TOKENS:
            raise RuntimeError(f"target longer than max_tokens={MAX_TOKENS}: {n_tok}")
    # Token ids that decide the label: first position where '..."damaged' and '..."undamaged' differ.
    d_ids = tokenizer.encode(LABEL_PREFIX + "damaged", add_special_tokens=False)
    u_ids = tokenizer.encode(LABEL_PREFIX + "undamaged", add_special_tokens=False)
    k = next(i for i, (a, b) in enumerate(zip(d_ids, u_ids)) if a != b)
    prefix_ids, d_tok, u_tok = d_ids[:k], d_ids[k], u_ids[k]

    def collate(items: list[dict]):
        texts = [prompt_text + target_json(it["label"], it["summary_th"]) + end_text for it in items]
        images = [load_image(Path(it["image_path"]), cfg["image_size"]) for it in items]
        batch = processor(text=texts, images=images, padding=True, return_tensors="pt")
        labels = batch["input_ids"].clone()
        labels[batch["attention_mask"] == 0] = -100
        label_pos = []
        for row, ids in enumerate(batch["input_ids"].tolist()):
            start = None
            for j in range(len(ids) - len(asst_ids), -1, -1):
                if ids[j:j + len(asst_ids)] == asst_ids:
                    start = j + len(asst_ids)
                    break
            if start is None:
                raise RuntimeError("assistant header not found in tokenized sample")
            labels[row, :start] = -100  # loss only on the assistant JSON + <|im_end|>
            ok = ids[start:start + k] == prefix_ids
            label_pos.append(start + k - 1 if ok else -1)  # logits here predict the label's first token
        batch["labels"] = labels
        batch["label_pos"] = torch.tensor(label_pos)
        batch["truth"] = torch.tensor([1 if it["label"] == "damaged" else 0 for it in items])
        return batch

    log(f"loading {args.model} on {world_size} GPU(s); SEED={SEED}; train={len(train_items)} val={len(val_items)}")
    model = AutoModelForImageTextToText.from_pretrained(args.model, torch_dtype=torch.bfloat16,
                                                        attn_implementation=args.attn_implementation)
    lora_cfg = LoraConfig(
        r=cfg["lora_rank"], lora_alpha=cfg["lora_alpha"], lora_dropout=cfg["lora_dropout"], bias="none",
        # These names exist only in the language model (the vision tower uses qkv/proj/linear_fc*), and a plain
        # list keeps the adapter loadable by vLLM --enable-lora.
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
        task_type="CAUSAL_LM",
    )
    model = get_peft_model(model, lora_cfg)
    for p in model.parameters():
        if p.requires_grad:
            p.data = p.data.float()
    if args.gradient_checkpointing:
        model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant": False})
        model.enable_input_require_grads()
    model.to(device)
    if is_main:
        model.print_trainable_parameters()
    core = model
    if distributed:
        model = DDP(model, device_ids=[local_rank])

    from torch.utils.data import DataLoader
    from torch.utils.data.distributed import DistributedSampler

    sampler = DistributedSampler(train_items, num_replicas=world_size, rank=rank, shuffle=True, seed=SEED, drop_last=True)
    gen = torch.Generator()
    gen.manual_seed(SEED)
    loader = DataLoader(train_items, batch_size=cfg["per_device_batch_size"], sampler=sampler, collate_fn=collate,
                        num_workers=args.num_workers, drop_last=True, generator=gen, persistent_workers=args.num_workers > 0)
    val_shard = val_items[rank::world_size]
    val_loader = DataLoader(val_shard, batch_size=args.val_batch_size, shuffle=False, collate_fn=collate,
                            num_workers=args.num_workers)

    steps_per_epoch = len(loader) // cfg["grad_accum"]
    total_steps = max(1, steps_per_epoch * cfg["epochs"])
    params = [p for p in core.parameters() if p.requires_grad]
    optimizer = torch.optim.AdamW(params, lr=cfg["learning_rate"], weight_decay=0.0)
    scheduler = torch.optim.lr_scheduler.LambdaLR(
        optimizer, lambda s: lr_at(s + 1, total_steps, 1.0, cfg["warmup_ratio"]))

    config = config_record(cfg, args, world_size, len(train_items), len(val_items))
    if is_main:
        write_json(out_dir / "train-config.json", config)
        train_log = CsvLog(out_dir / "train-log.csv", TRAIN_LOG_HEADER)
        val_log = CsvLog(out_dir / "val-log.csv", VAL_LOG_HEADER)
    weights = out_dir / "weights"

    def model_inputs(batch):
        return {k_: v.to(device) for k_, v in batch.items() if k_ not in ("label_pos", "truth")}

    def all_reduce(values: list[float]) -> list[float]:
        t = torch.tensor(values, dtype=torch.float64, device=device)
        if distributed:
            dist.all_reduce(t)
        return t.tolist()

    def rank0_decides(value: bool) -> bool:
        flag = torch.tensor([1 if value else 0], device=device)
        if distributed:
            dist.broadcast(flag, src=0)  # rank 0 decides so all ranks take the same branch (no NCCL hang)
        return bool(flag.item())

    def stop_now() -> bool:
        if args.max_steps is not None and step >= args.max_steps:
            guard.stop_reason = guard.stop_reason or f"--max-steps {args.max_steps} reached (smoke test)"
            return rank0_decides(True)
        return rank0_decides(guard.should_stop())

    @torch.no_grad()
    def validate() -> tuple[float, float]:
        core.eval()
        loss_sum = tok_sum = tp = fp = fn = 0.0
        for batch in val_loader:
            inputs = model_inputs(batch)
            with torch.autocast(amp_device, dtype=torch.bfloat16):
                out = core(**inputs)
            logits = out.logits  # bf16; only the target rows are upcast to keep memory small
            shift_labels = inputs["labels"][:, 1:]
            mask = shift_labels != -100
            loss = torch.nn.functional.cross_entropy(logits[:, :-1][mask].float(), shift_labels[mask], reduction="sum")
            loss_sum += loss.item()
            tok_sum += mask.sum().item()
            for row, pos in enumerate(batch["label_pos"].tolist()):
                truth = int(batch["truth"][row])
                if pos < 0:
                    pred = None
                else:
                    pred = int(logits[row, pos, d_tok] > logits[row, pos, u_tok])
                if pred is None:  # label prefix not where expected: count as a wrong answer
                    pred = 1 - truth
                tp += pred == 1 and truth == 1
                fp += pred == 1 and truth == 0
                fn += pred == 0 and truth == 1
        loss_sum, tok_sum, tp, fp, fn = all_reduce([loss_sum, tok_sum, tp, fp, fn])
        core.train()
        return loss_sum / max(1.0, tok_sum), prf(int(tp), int(fp), int(fn))["f1_damaged"]

    step, stopped, best = 0, False, None
    core.train()
    log(f"start training: {total_steps} planned steps, budget {guard.budget_s / 60:.1f} min")
    for epoch in range(cfg["epochs"]):
        sampler.set_epoch(epoch)
        epoch_start_step = step
        optimizer.zero_grad(set_to_none=True)
        accum_loss, micro = 0.0, 0
        t_step = time.monotonic()
        for batch in loader:
            if micro == 0 and stop_now():
                stopped = True
                break
            inputs = model_inputs(batch)
            sync = (micro + 1) % cfg["grad_accum"] == 0
            ctx = model.no_sync() if distributed and not sync else _nullcontext()
            with ctx, torch.autocast(amp_device, dtype=torch.bfloat16):
                loss = model(**inputs).loss / cfg["grad_accum"]
                loss.backward()
            accum_loss += loss.item()
            micro += 1
            if not sync:
                continue
            torch.nn.utils.clip_grad_norm_(params, 1.0)
            optimizer.step()
            scheduler.step()
            optimizer.zero_grad(set_to_none=True)
            step += 1
            mean_loss = all_reduce([accum_loss])[0] / world_size
            guard.record_step(time.monotonic() - t_step)
            if is_main:
                train_log.write({"tag": student_tag(), "ts_utc": utc_now(), "step": step,
                                 "epoch": f"{step / steps_per_epoch:.4f}", "train_loss": f"{mean_loss:.5f}",
                                 "lr": f"{scheduler.get_last_lr()[0]:.3e}",
                                 "gpu_mem_mb": int(torch.cuda.max_memory_allocated(device) / 2**20) if on_cuda else 0})
            accum_loss, micro = 0.0, 0
            t_step = time.monotonic()

        if stopped and step == epoch_start_step:  # stopped before any step of this epoch: nothing new
            log(guard.stop_reason or "stopped by time guard")
            break
        if step == 0 or not rank0_decides(guard.can_validate()):
            log("skipping validation: not enough time left")
            break
        t_val = time.monotonic()
        val_loss, val_f1 = validate()
        guard.val_seconds = time.monotonic() - t_val
        ckpt = weights / f"epoch-{epoch + 1}"
        if is_main:
            val_log.write({"tag": student_tag(), "ts_utc": utc_now(), "epoch": f"{step / steps_per_epoch:.4f}",
                           "step": step, "val_loss": f"{val_loss:.5f}", "val_metric": f"{val_f1:.4f}"})
            core.save_pretrained(ckpt)
            log(f"epoch {epoch + 1}: step {step} val_loss {val_loss:.4f} val f1_damaged {val_f1:.4f} -> {ckpt.name}")
        # Selection uses validation only: highest f1_damaged, ties broken by lower val_loss.
        if best is None or (val_f1, -val_loss) > (best["f1"], -best["loss"]):
            best = {"epoch": epoch + 1, "step": step, "f1": val_f1, "loss": val_loss, "dir": ckpt}
        if distributed:
            dist.barrier()
        if stopped:
            log(guard.stop_reason or "stopped by time guard")
            break

    if is_main:
        files = []
        if best is not None:
            adapter = weights / "adapter"
            if adapter.exists():
                shutil.rmtree(adapter)
            shutil.copytree(best["dir"], adapter)
            files.append(pack_adapter(adapter, weights))
            config["selected_checkpoint"] = f"{best['dir'].name} (step {best['step']}, val f1_damaged {best['f1']:.4f})"
        config.update({"stopped_by_time_guard": stopped, "steps_done": step,
                       "train_seconds": round(guard.elapsed(), 1)})
        write_json(out_dir / "train-config.json", config)
        plot_curves(out_dir)
        write_model_card(out_dir, guard.elapsed(), best["epoch"] if best else None, files)
        log(f"done in {guard.elapsed() / 60:.1f} min; selected {config['selected_checkpoint']}")
    if distributed:
        dist.barrier()
        dist.destroy_process_group()
    return 0


class _nullcontext:
    def __enter__(self):
        return None

    def __exit__(self, *exc):
        return False


def parse_args(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--data-dir", type=Path, default=None,
                   help="folder with split.json, images/, prompt.md (prepare_data.py --data-dir; default ~/hw/data)")
    p.add_argument("--output", type=Path, default=None,
                   help="results folder (default ~/hw/results/train; --dry-run: ~/hw/results/train-dryrun)")
    p.add_argument("--model", default=BASE_MODEL)
    p.add_argument("--config", default=None, help="JSON file overriding DEFAULT_CONFIG")
    p.add_argument("--lora-rank", dest="lora_rank", type=int, default=None)
    p.add_argument("--epochs", type=int, default=None)
    p.add_argument("--per-device-batch-size", dest="per_device_batch_size", type=int, default=None)
    p.add_argument("--grad-accum", dest="grad_accum", type=int, default=None)
    p.add_argument("--learning-rate", dest="learning_rate", type=float, default=None)
    p.add_argument("--image-size", dest="image_size", type=int, default=None)
    p.add_argument("--val-batch-size", type=int, default=8)
    p.add_argument("--val-reserve-seconds", type=float, default=180.0,
                   help="time kept for one validation pass until the first one is measured")
    p.add_argument("--limit", type=int, default=None, help="use a label-balanced subset of the train split")
    p.add_argument("--val-limit", type=int, default=None)
    p.add_argument("--num-workers", type=int, default=4)
    p.add_argument("--attn-implementation", default="sdpa")
    p.add_argument("--gradient-checkpointing", action="store_true")
    p.add_argument("--time-budget-min", type=float, default=52.0,
                   help=f"soft budget for the whole run incl. loading/val/save (capped at {TIME_LIMIT_MAX_MIN})")
    p.add_argument("--hard-limit-min", type=float, default=58.0, help="watchdog kills the run at this point (< 60)")
    p.add_argument("--dry-run", action="store_true", help="CPU smoke test without model weights")
    p.add_argument("--device", choices=("cuda", "cpu"), default="cuda", help="cpu = smoke test of the real loop only")
    p.add_argument("--max-steps", type=int, default=None, help="smoke test: stop after N optimizer steps (default: no cap)")
    p.add_argument("--dry-run-step-seconds", type=float, default=300.0, help="virtual seconds per step in --dry-run")
    p.add_argument("--tokenizer", default=None, help="dry-run: optional local tokenizer path to count target tokens")
    args = p.parse_args(argv)
    if args.output is None:
        args.output = RESULTS_ROOT / ("train-dryrun" if args.dry_run else "train")
    if args.data_dir is None and not args.dry_run:
        args.data_dir = DATA_ROOT
    args.time_budget_min = min(args.time_budget_min, TIME_LIMIT_MAX_MIN)
    args.hard_limit_min = min(args.hard_limit_min, TIME_LIMIT_MAX_MIN + 1.0)
    return args


def main(argv=None) -> int:
    args = parse_args(argv)
    return dry_run(args) if args.dry_run else train(args)


if __name__ == "__main__":
    sys.exit(main())
