"""Shared deterministic configuration and Thai targets for StormEye training."""

from __future__ import annotations

import hashlib
import os
from pathlib import Path

APP_ROOT = Path(__file__).resolve().parents[2]  # hw/app
NONCE_FILE = APP_ROOT.parent / "nonce.txt"  # hw/nonce.txt (optional; NONCE env wins)
# Rental layout (README "ระบบหลักฐาน"): results are written live under ~/hw/results; the dataset images live
# outside it (~/hw/data) so the recorder does not hash 4,500 images and they are never committed.
RESULTS_ROOT = Path(os.environ.get("HW_RESULTS", "~/hw/results")).expanduser()
DATA_ROOT = Path(os.environ.get("HW_DATA", "~/hw/data")).expanduser()


def get_nonce() -> str:
    """Read the assignment nonce from NONCE, falling back to hw/nonce.txt."""
    nonce = os.environ.get("NONCE", "").strip()
    if not nonce and NONCE_FILE.is_file():
        nonce = NONCE_FILE.read_text(encoding="utf-8").strip()
    if len(nonce) != 12 or any(c not in "abcdefghijklmnopqrstuvwxyz0123456789" for c in nonce):
        raise RuntimeError("Set NONCE to the 12-character assignment nonce or provide hw/nonce.txt")
    return nonce


NONCE = get_nonce()
SEED = int(hashlib.sha256(NONCE.encode("utf-8")).hexdigest()[:8], 16)


def order_ids(ids: list[str] | tuple[str, ...], nonce: str = NONCE) -> list[str]:
    """Return manifest IDs in the assignment's nonce-derived deterministic order."""
    return sorted(ids, key=lambda item_id: hashlib.sha256(f"{nonce}:{item_id}".encode("utf-8")).hexdigest())


ORDER = order_ids

# Fixed, balanced targets; each is one factual sentence and contains no confidence score.
SUMMARY_TEMPLATES = {
    "damaged": (
        "ภาพแสดงพื้นที่อาคารที่ได้รับความเสียหายจากพายุ",
        "พบอาคารที่มีร่องรอยความเสียหายในภาพ",
        "พื้นที่อาคารในภาพมีสภาพเสียหายหลังพายุ",
        "ภาพแสดงกลุ่มอาคารที่ได้รับผลกระทบจากน้ำท่วมหรือพายุ",
    ),
    "undamaged": (
        "ภาพแสดงพื้นที่อาคารที่ยังคงสภาพปกติ",
        "ไม่พบร่องรอยความเสียหายชัดเจนในบริเวณอาคาร",
        "กลุ่มอาคารในภาพดูไม่เสียหายจากพายุ",
        "ภาพแสดงอาคารที่ยังอยู่ในสภาพเรียบร้อย",
    ),
}


def summary_for(label: str, row_index: int) -> str:
    """Select a stable template from the source row index."""
    templates = SUMMARY_TEMPLATES[label]
    return templates[row_index % len(templates)]
