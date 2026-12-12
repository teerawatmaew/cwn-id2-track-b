#!/usr/bin/env python3
"""Download the specified hurricane dataset and create reproducible train/val splits."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

from datasets import Image as ImageFeature, load_dataset

from common import DATA_ROOT, NONCE, RESULTS_ROOT, SEED, SUMMARY_TEMPLATES, summary_for

DATASET_ID = "jonathan-roberts1/Satellite-Images-of-Hurricane-Damage"
TRAIN_RANGE = range(401, 2401)  # one-based per-label positions, inclusive
VAL_RANGE = range(2401, 2651)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def write_data_card(output: Path, chosen: dict, positions: dict) -> None:
    """DATA-CARD.md (M1): counts and distribution per split, selection rule and summary_th templates.
    Written on the rented machine during `setup`, so its sha256 is in the heartbeat like every results file."""
    lines = [
        "# DATA-CARD · StormEye (M1)", "",
        f"- Dataset: [`{DATASET_ID}`](https://huggingface.co/datasets/{DATASET_ID}) · CC BY 4.0 · split `train`, "
        f"{sum(positions.values())} rows (label 0 = damaged: {positions[0]}, label 1 = undamaged: {positions[1]})",
        "- Order: each label is numbered separately in file order (first image of a label = position 1).",
        "- Train = positions 401–2,400 of each label · Validation = positions 2,401–2,650 of each label.",
        "- Never used (training, checkpoint selection, prompt tuning): positions 1–400 and 2,651+ of each label.",
        f"- seed = {SEED} (sha256(nonce)[:8]) · images kept as the original JPEG bytes (sha256 in split.json); "
        "`id` = 0-based row number in the dataset file.", "",
        "| split | damaged | undamaged | total |", "|---|---:|---:|---:|",
    ]
    for name in ("train", "val"):
        c = {lab: sum(it["label"] == lab for it in chosen[name]) for lab in SUMMARY_TEMPLATES}
        lines.append(f"| {name} | {c['damaged']} | {c['undamaged']} | {len(chosen[name])} |")
    lines += ["", "## summary_th targets", "",
              "The dataset has no text. Each training target is `{\"label\": ..., \"summary_th\": ...}` where summary_th is "
              "one of 4 fixed Thai sentences per label, chosen by `row % 4` (no numbers, no confidence):", ""]
    for lab, temps in SUMMARY_TEMPLATES.items():
        lines += [f"- `{lab}`: " + " · ".join(temps)]
    (output / "DATA-CARD.md").write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=RESULTS_ROOT / "train",
                        help="results folder: split.json + prompt.md (default ~/hw/results/train)")
    parser.add_argument("--data-dir", type=Path, default=DATA_ROOT,
                        help="images/ + a copy of split.json and prompt.md for training (default ~/hw/data)")
    parser.add_argument("--cache-dir", type=Path, default=None)
    args = parser.parse_args()
    output = args.output.expanduser().resolve()
    data_dir = args.data_dir.expanduser().resolve()
    output.mkdir(parents=True, exist_ok=True)
    images_dir = data_dir / "images"
    images_dir.mkdir(parents=True, exist_ok=True)

    dataset = load_dataset(DATASET_ID, split="train", cache_dir=str(args.cache_dir) if args.cache_dir else None)
    # Keep the original JPEG bytes: sha256 in split.json is the hash of the dataset's own image file, and the
    # model sees exactly the published pixels (the 128x128 hidden set is JPG as well).
    dataset = dataset.cast_column("image", ImageFeature(decode=False))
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
        image_bytes = row["image"]["bytes"]
        if not image_bytes:
            raise RuntimeError(f"source row {source_index} has no embedded image bytes")
        suffix = ".png" if image_bytes[:8] == b"\x89PNG\r\n\x1a\n" else ".jpg"
        rel_path = Path("images") / f"row-{source_index:05d}-{label}{suffix}"
        dest = data_dir / rel_path
        dest.write_bytes(image_bytes)
        item = {
            "id": str(source_index),
            "row": source_index,  # 0-based row number in the dataset's train split (file order)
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
    split_text = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    prompt_text = Path(__file__).with_name("prompt.md").read_bytes()
    for folder in {output, data_dir}:
        (folder / "split.json").write_text(split_text, encoding="utf-8", newline="\n")
        (folder / "prompt.md").write_bytes(prompt_text)
    write_data_card(output, chosen, positions)
    print(f"Wrote {output / 'split.json'} (+ copy and {len(chosen['train']) + len(chosen['val'])} images in {data_dir}): "
          f"train={len(chosen['train'])}, val={len(chosen['val'])}, seed={SEED}")


if __name__ == "__main__":
    main()
