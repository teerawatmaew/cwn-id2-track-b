#!/usr/bin/env python3
"""Fallback stand-in for the hidden evaluation set (Track B · StormEye), used ONLY if the
instructor's hidden_eval/ is not distributed. Its use must be disclosed in DELIVERY.md.

The dataset has a single `train` split. Problem 6 forbids positions 1-400 and 2,651+ of each label
for training, checkpoint selection and prompt tuning, so the stand-in is drawn from positions 1-400:
100 per label (200 total), sampled with random.Random(20261211) like the instructor's worked example
(example/B_beandoctor: random.Random(20261211).sample(...)).

Writes, OUTSIDE the repository:
  <out>/<id>.jpg              original image bytes, id = 8 hex chars (random, seeded)
  <out>/manifest.csv          id,sha256 (the only file that goes into results/quality/)
  <out>/../proxy_truth.jsonl  {"id","label_position","answer":{"label"}} for our own scoring

usage:  python3 make_proxy_hidden.py --out ~/hidden_eval
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import random
from pathlib import Path

SEED = 20261211
PER_LABEL = 100
POOL = range(1, 401)  # one-based per-label positions excluded from train/val
LABELS = {0: "damaged", 1: "undamaged"}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--per-label", type=int, default=PER_LABEL)
    args = ap.parse_args()
    from datasets import Image as HFImage, load_dataset  # type: ignore
    from PIL import Image as PILImage

    rows = load_dataset("jonathan-roberts1/Satellite-Images-of-Hurricane-Damage", split="train")
    rows = rows.cast_column("image", HFImage(decode=False))
    pos = {0: 0, 1: 0}
    pool: dict[int, list[tuple[int, int]]] = {0: [], 1: []}
    for index, label in enumerate(rows["label"]):
        pos[label] += 1
        if pos[label] in POOL:
            pool[label].append((index, pos[label]))
    rng = random.Random(SEED)
    chosen = []
    for label in (0, 1):
        chosen += [(label, *x) for x in rng.sample(pool[label], args.per_label)]
    rng.shuffle(chosen)
    ids: list[str] = []
    while len(ids) < len(chosen):
        cand = f"{rng.getrandbits(32):08x}"
        if cand not in ids:
            ids.append(cand)

    out = args.out.expanduser()
    out.mkdir(parents=True, exist_ok=True)
    manifest, truth = [], []
    for item_id, (label, index, position) in zip(ids, chosen):
        img = rows[index]["image"]
        data = img.get("bytes") or Path(img["path"]).read_bytes()
        with PILImage.open(io.BytesIO(data)) as probe:
            suffix = ".png" if (probe.format or "").upper() == "PNG" else ".jpg"
        (out / f"{item_id}{suffix}").write_bytes(data)
        manifest.append((item_id, hashlib.sha256(data).hexdigest()))
        truth.append({"id": item_id, "row_index": index, "label_position": position,
                      "answer": {"label": LABELS[label]}})
    with (out / "manifest.csv").open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh, lineterminator="\n")
        w.writerow(["id", "sha256"])
        w.writerows(manifest)
    with (out.parent / "proxy_truth.jsonl").open("w", encoding="utf-8") as fh:
        for t in truth:
            fh.write(json.dumps(t) + "\n")
    print(f"wrote {len(manifest)} images + manifest.csv to {out}; truth -> {out.parent / 'proxy_truth.jsonl'}")


if __name__ == "__main__":
    main()
