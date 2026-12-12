#!/usr/bin/env python3
"""รวบรวมวิดีโอของผล Playwright เป็น GIF ต่อ TC และตรวจเพดานหลักฐาน"""
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
RESULTS = Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / "test/e2e/results/results.json")
DEST = Path(sys.argv[2] if len(sys.argv) > 2 else ROOT / "evidence/gif")
TC = re.compile(r"\b(TC-[A-Z0-9-]+)\b")


def duration(path):
    return float(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", str(path),
    ], text=True))


def walk(suite):
    for spec in suite.get("specs", []):
        for test in spec.get("tests", []):
            title = " ".join([spec.get("title", ""), test.get("title", "")])
            yield title, test.get("results", [])
    for child in suite.get("suites", []):
        yield from walk(child)


def main():
    if not RESULTS.is_file():
        raise SystemExit(f"results JSON not found: {RESULTS}")
    DEST.mkdir(parents=True, exist_ok=True)
    data = json.loads(RESULTS.read_text(encoding="utf-8"))
    entries = []
    for suite in data.get("suites", []):
        entries.extend(walk(suite))
    found = {}
    for title, results in entries:
        match = TC.search(title)
        if not match:
            continue
        video = next((attachment.get("path") for result in reversed(results)
                      for attachment in result.get("attachments", [])
                      if attachment.get("name") == "video" and attachment.get("path")), None)
        if video:
            found[match.group(1)] = Path(video)
    rows, errors = [], []
    for tc, source in sorted(found.items()):
        target = DEST / f"{tc}.gif"
        converter = ROOT / "test/e2e/tools/to_gif.sh"
        subprocess.run(["bash", str(converter), str(source), str(target)], check=True)
        size, seconds = target.stat().st_size, duration(target)
        rows.append((tc, size, seconds))
        if size >= 3_000_000 or seconds > 20:
            errors.append(f"{tc} exceeds per-file limit")
    print("TC\tbytes\tseconds")
    for tc, size, seconds in rows:
        print(f"{tc}\t{size}\t{seconds:.2f}")
    total = sum(row[1] for row in rows)
    print(f"TOTAL\t{total}\t{sum(row[2] for row in rows):.2f} (GIF duration sum)")
    if total > 90 * 1024 * 1024:
        errors.append("combined GIF size exceeds 90 MB")
    if errors:
        raise SystemExit("\n".join(errors))


if __name__ == "__main__":
    main()
