#!/usr/bin/env python3
"""C1 (phase serve): pick the first N items of ORDER from the hidden set and copy their images to one folder,
so the web can be fed exactly those files (Playwright scene gpu-e2e or e2e_report.py --submit).

    NONCE=<nonce> python3 ai/deploy/c1_items.py --manifest ~/hidden_eval/manifest.csv --images ~/hidden_eval \
        --out /tmp/c1-items            # -> /tmp/c1-items/<id>.<ext> x10 + /tmp/c1-items/order.txt

ORDER = manifest ids sorted by sha256("<nonce>:<id>") (README "ลำดับ ORDER", same as ai/train/common.py order_ids).
Only the standard library is used, so it runs on our machine as well as on the rented one.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import os
import shutil
import sys
from pathlib import Path

EXTS = (".jpg", ".jpeg", ".png", ".JPG", ".JPEG", ".PNG")


def order_ids(ids: list[str], nonce: str) -> list[str]:
    return sorted(ids, key=lambda i: hashlib.sha256(f"{nonce}:{i}".encode("utf-8")).hexdigest())


def find_image(images: Path, item_id: str) -> Path:
    for ext in EXTS:
        p = images / f"{item_id}{ext}"
        if p.is_file():
            return p
    raise SystemExit(f"image for id {item_id} not found in {images}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--manifest", type=Path, required=True)
    ap.add_argument("--images", type=Path, required=True)
    ap.add_argument("--nonce", default=os.environ.get("NONCE", ""))
    ap.add_argument("--n", type=int, default=10)
    ap.add_argument("--out", type=Path, required=True)
    a = ap.parse_args()
    nonce = a.nonce.strip()
    if len(nonce) != 12:
        raise SystemExit("set NONCE (12 characters) or pass --nonce")
    with a.manifest.open(newline="", encoding="utf-8") as fh:
        ids = [row["id"] for row in csv.DictReader(fh)]
    first = order_ids(ids, nonce)[: a.n]
    a.out.mkdir(parents=True, exist_ok=True)
    names = []
    for item_id in first:
        src = find_image(a.images, item_id)
        shutil.copy2(src, a.out / src.name)
        names.append(src.name)
    (a.out / "order.txt").write_text("\n".join(names) + "\n", encoding="utf-8")
    print(f"ORDER[0:{a.n}] of {len(ids)} ids (nonce {nonce[:6]}...) -> {a.out}", file=sys.stderr)
    print("\n".join(names))


if __name__ == "__main__":
    main()
