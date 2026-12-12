#!/usr/bin/env python3
"""Download the specified hurricane dataset and create reproducible train/val splits."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

from datasets import load_dataset

from common import APP_ROOT, NONCE, SEED, SUMMARY_TEMPLATES, summary_for

DATASET_ID = "jonathan-roberts1/Satellite-Images-of-Hurricane-Damage"
TRAIN_RANGE = range(401, 2401)  # one-based per-label positions, inclusive
VAL_RANGE = range(2401, 2651)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=APP_ROOT / "results" / "train")
    parser.add_argument("--cache-dir", type=Path, default=None)
    args = parser.parse_args()
    output = args.output.resolve()
    images_dir = output / "images"
    images_dir.mkdir(parents=True, exist_ok=True)

    dataset = load_dataset(DATASET_ID, split="train", cache_dir=str(args.cache_dir) if args.cache_dir else None)
    if len(dataset) != 10_000:
        raise RuntimeError(f"Expected 10,000 source rows; got {len(dataset)}")

    # Preserve source-file order independently within each class. Positions are one-based.
    positions = {0: 0, 1: 0}
    chosen: dict[str, list[dict[str, object]]] = {"train": [], "val": []}
    for source_index, row in enumerate(dataset):
        raw_label = int(row["label"])
        if raw_label not in (0, 1):
            raise RuntimeError(f"Unexpected label {raw_label} at source row {source_index}")
        positions[raw_label] += 1
        per_label_position = positions[raw_label]
        split = "train" if per_label_position in TRAIN_RANGE else "val" if per_label_position in VAL_RANGE else None
        if split is None:
            continue

        label = "damaged" if raw_label == 0 else "undamaged"
        image = row["image"]
        # Dataset image feature decodes to a PIL image. Store a normalized PNG for stable training input.
        rel_path = Path("images") / f"row-{source_index:05d}-{label}.png"
        dest = output / rel_path
        image.convert("RGB").save(dest, format="PNG", optimize=False)
        item = {
            "id": str(source_index),
            "source_index": source_index,
            "label": label,
            "label_id": raw_label,
            "label_position": per_label_position,
            "image": rel_path.as_posix(),
            "sha256": sha256_file(dest),
            "summary_th": summary_for(label, source_index),
        }
        chosen[split].append(item)

    expected = {"train": 4000, "val": 500}
    for split, size in expected.items():
        if len(chosen[split]) != size:
            raise RuntimeError(f"Expected {size} {split} items; got {len(chosen[split])}")
        counts = {label: sum(item["label"] == label for item in chosen[split]) for label in SUMMARY_TEMPLATES}
        expected_per_label = 2000 if split == "train" else 250
        if any(count != expected_per_label for count in counts.values()):
            raise RuntimeError(f"Unbalanced {split} split: {counts}")

    payload = {
        "dataset": DATASET_ID,
        "source_split": "train",
        "nonce": NONCE,
        "seed": SEED,
        "selection": {
            "order": "source file order within each label, one-based",
            "train_positions_per_label": [401, 2400],
            "val_positions_per_label": [2401, 2650],
            "excluded_positions_per_label": [[1, 400], [2651, "end"]],
        },
        "summary_templates": SUMMARY_TEMPLATES,
        **chosen,
    }
    (output / "split.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    prompt_source = Path(__file__).with_name("prompt.md")
    (output / "prompt.md").write_text(prompt_source.read_text(encoding="utf-8"), encoding="utf-8")
    print(f"Wrote {output / 'split.json'}: train={len(chosen['train'])}, val={len(chosen['val'])}, seed={SEED}")


if __name__ == "__main__":
    main()
