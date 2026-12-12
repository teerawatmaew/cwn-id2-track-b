#!/usr/bin/env python3
"""Summarize loadgen_raw.jsonl using the assignment's nearest-rank definitions."""

from __future__ import annotations

import argparse
import json
import math
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from typing import Any


def timestamp(value: str | None) -> float | None:
    if not value:
        return None
    return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()


def percentile(values: list[float], q: float) -> float | None:
    if not values:
        return None
    values.sort()
    return values[math.ceil(q * len(values)) - 1]


def summarize_level(rows: list[dict[str, Any]], warmup: float, duration: float,
                    ttft_slo_ms: float, speed_slo_tps: float) -> dict[str, Any]:
    start = timestamp(rows[0]["level_start"])
    assert start is not None
    measured = [row for row in rows if (timestamp(row.get("t_start")) or -1) >= start + warmup
                and (timestamp(row.get("t_start")) or float("inf")) < start + warmup + duration]
    success = [row for row in measured if row.get("error") is None]
    errors = len(measured) - len(success)
    error_rate = errors / len(measured) * 100 if measured else 100.0
    ttft = percentile([float(row["ttft_ms"]) for row in success if row.get("ttft_ms") is not None], .95)
    speed = percentile([float(row["speed_tps"]) for row in success if row.get("speed_tps") is not None], .05)
    passed = bool(measured) and error_rate < 1 and ttft is not None and ttft <= ttft_slo_ms \
        and speed is not None and speed >= speed_slo_tps
    return {"n": rows[0]["n"], "run": rows[0]["run"], "requests": len(measured),
            "errors": errors, "error_rate_pct": error_rate,
            "throughput_rps": len(success) / duration,
            "ttft_p95_ms": ttft, "speed_p5_tps": speed,
            "tokens_per_s": sum(int(row.get("completion_tokens") or 0) for row in success) / duration,
            "pass": passed}


def summarize_failover(rows: list[dict[str, Any]], t0: float) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for label, start, end in (("0_30", 0, 30), ("30_40", 30, 40), ("40_90", 40, 90)):
        part = [row for row in rows if (timestamp(row.get("t_start")) or -1) >= t0 + start
                and (timestamp(row.get("t_start")) or float("inf")) < t0 + end]
        result[f"errors_{label}"] = sum(row.get("error") is not None for row in part)
        result[f"stream_broken_{label}"] = sum(bool(row.get("stream_broken")) for row in part)
    result["pass"] = result["errors_40_90"] == 0
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--warmup", type=float, default=10)
    parser.add_argument("--duration", type=float, default=60)
    parser.add_argument("--ttft-slo-ms", type=float, default=2000)
    parser.add_argument("--speed-slo-tps", type=float, default=15)
    parser.add_argument("--failover-timeline", type=Path)
    args = parser.parse_args()
    rows = [json.loads(line) for line in args.raw.read_text(encoding="utf-8").splitlines() if line.strip()]
    groups: dict[tuple[str, int, int, str], list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        groups[(row["config"], int(row["n"]), int(row["run"]), row["level_start"])].append(row)
    summary: dict[str, Any] = {"slo": {"ttft_p95_ms": args.ttft_slo_ms,
        "speed_p5_tps": args.speed_slo_tps, "error_rate_pct_lt": 1},
        "c1": {"capacity": 0, "levels": []}, "c2": {"capacity": 0, "levels": []},
        "c3": {"capacity": 0, "levels": []}, "failover": None}
    for (config, _n, _run, _start), level_rows in sorted(groups.items(), key=lambda item: item[0][1]):
        if config == "failover":
            continue
        level = summarize_level(level_rows, args.warmup, args.duration, args.ttft_slo_ms, args.speed_slo_tps)
        summary[config]["levels"].append(level)
        if level["pass"]:
            summary[config]["capacity"] = max(summary[config]["capacity"], level["n"])
    if args.failover_timeline:
        timeline = json.loads(args.failover_timeline.read_text(encoding="utf-8"))
        fail_rows = [row for row in rows if row.get("config") == "failover"]
        t0 = timestamp(timeline["t0_utc"])
        summary["failover"] = {"n_users": timeline["n_users"], **summarize_failover(fail_rows, t0 or 0)}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
