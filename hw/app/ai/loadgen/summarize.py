#!/usr/bin/env python3
"""Summarize loadgen_raw.jsonl into summary.json with the hw_checker definitions (README "การวัด Serving").

    python3 ai/loadgen/summarize.py --raw ~/hw/results/serving/loadgen_raw.jsonl \
        --failover-timeline ~/hw/results/serving/failover_timeline.json --output ~/hw/results/serving/summary.json

Everything is recomputed from the ISO timestamps in the raw file (never from client-side floats):
ttft_ms = t_first - t_start · speed_tps = (completion_tokens - 1) / max(t_end - t_first, 0.001) s.
Counted requests of a level: t_start in [level_start + 10 s, level_start + 70 s). Error rate over counted;
nearest-rank p95 ttft / p5 speed over counted successes; throughput = counted successes / 60;
tokens_per_s = sum completion_tokens of counted successes / 60. Capacity = highest n of run 1 that passes.
Failover: errors and stream_broken by t_start in [0,30) [30,40) [40,90) s from t0_utc; a request that started before
the stop but had not ended at stop_utc counts in [30,40) (spec, 15 Dec 2569); pass = no error in [40,90).
"""

from __future__ import annotations

import argparse
import json
import math
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from typing import Any

SLO_DEFAULT = {"ttft_p95_ms": 2000.0, "speed_p5_tps": 15.0}


def timestamp(value: str | None) -> float | None:
    if not value:
        return None
    return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()


def percentile(values: list[float], q: float) -> float | None:
    """Nearest rank: xs sorted ascending, p(q) = xs[ceil(q * len(xs)) - 1]."""
    if not values:
        return None
    xs = sorted(values)
    return xs[math.ceil(q * len(xs)) - 1]


def ttft_ms(row: dict[str, Any]) -> float | None:
    t0, t1 = timestamp(row.get("t_start")), timestamp(row.get("t_first"))
    return None if t0 is None or t1 is None else (t1 - t0) * 1000.0


def speed_tps(row: dict[str, Any]) -> float | None:
    t1, t2 = timestamp(row.get("t_first")), timestamp(row.get("t_end"))
    tokens = row.get("completion_tokens")
    if t1 is None or t2 is None or tokens is None:
        return None
    return (int(tokens) - 1) / max(t2 - t1, 0.001)


def is_error(row: dict[str, Any]) -> bool:
    return row.get("error") is not None or row.get("status") != 200 or bool(row.get("stream_broken")) \
        or (row.get("completion_tokens") or 0) < 2


def summarize_level(rows: list[dict[str, Any]], warmup: float, duration: float,
                    ttft_slo_ms: float, speed_slo_tps: float, level_start: float | None = None) -> dict[str, Any]:
    start = level_start if level_start is not None else timestamp(rows[0]["level_start"])
    assert start is not None
    lo, hi = start + warmup, start + warmup + duration
    counted = [row for row in rows if lo <= (timestamp(row.get("t_start")) or -1.0) < hi]
    success = [row for row in counted if not is_error(row)]
    errors = len(counted) - len(success)
    error_rate = errors / len(counted) * 100 if counted else 100.0
    ttft = percentile([v for v in (ttft_ms(r) for r in success) if v is not None], 0.95)
    speed = percentile([v for v in (speed_tps(r) for r in success) if v is not None], 0.05)
    passed = bool(counted) and error_rate < 1 and ttft is not None and ttft <= ttft_slo_ms \
        and speed is not None and speed >= speed_slo_tps
    return {"n": int(rows[0]["n"]) if rows else None, "run": int(rows[0]["run"]) if rows else None,
            "requests": len(counted), "errors": errors, "error_rate_pct": round(error_rate, 4),
            "throughput_rps": round(len(success) / duration, 4),
            "ttft_p95_ms": None if ttft is None else round(ttft, 3),
            "speed_p5_tps": None if speed is None else round(speed, 4),
            "tokens_per_s": round(sum(int(r.get("completion_tokens") or 0) for r in success) / duration, 4),
            "pass": passed}


def failover_window(row: dict[str, Any], t0: float, stop: float | None = None) -> str | None:
    """'0_30' · '30_40' · '40_90' by t_start; in flight at the stop (stop = epoch of stop_utc) -> '30_40'."""
    start = timestamp(row.get("t_start"))
    if start is None or not t0 <= start < t0 + 90:
        return None
    end = timestamp(row.get("t_end"))
    stop = t0 + 30 if stop is None else stop
    if start < t0 + 30:
        return "30_40" if end is None or end > stop else "0_30"
    return "30_40" if start < t0 + 40 else "40_90"


def summarize_failover(rows: list[dict[str, Any]], t0: float, stop: float | None = None) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for label in ("0_30", "30_40", "40_90"):
        part = [row for row in rows if failover_window(row, t0, stop) == label]
        result[f"requests_{label}"] = len(part)
        result[f"errors_{label}"] = sum(is_error(row) for row in part)
        result[f"stream_broken_{label}"] = sum(bool(row.get("stream_broken")) for row in part)
    result["pass"] = result["errors_40_90"] == 0
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--raw", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--warmup", type=float, default=10)
    parser.add_argument("--duration", type=float, default=60)
    parser.add_argument("--ttft-slo-ms", type=float, default=SLO_DEFAULT["ttft_p95_ms"])
    parser.add_argument("--speed-slo-tps", type=float, default=SLO_DEFAULT["speed_p5_tps"])
    parser.add_argument("--failover-timeline", type=Path)
    args = parser.parse_args()
    rows = [json.loads(line) for line in args.raw.read_text(encoding="utf-8").splitlines() if line.strip()]
    groups: dict[tuple[str, int, int, str], list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        groups[(row["config"], int(row["n"]), int(row["run"]), row["level_start"])].append(row)
    summary: dict[str, Any] = {
        "slo": {"ttft_p95_ms": args.ttft_slo_ms, "speed_p5_tps": args.speed_slo_tps, "error_rate_pct_lt": 1},
        "c1": {"capacity": 0, "levels": []}, "c2": {"capacity": 0, "levels": []},
        "c3": {"capacity": 0, "levels": []}, "failover": None}
    for (config, _n, _run, _start), level_rows in sorted(groups.items(), key=lambda kv: (kv[0][0], kv[0][1], kv[0][2], kv[0][3])):
        if config not in ("c1", "c2", "c3"):
            continue
        level = summarize_level(level_rows, args.warmup, args.duration, args.ttft_slo_ms, args.speed_slo_tps)
        summary[config]["levels"].append(level)
        if level["pass"] and level["run"] == 1:  # hw_checker uses the first run of a level
            summary[config]["capacity"] = max(summary[config]["capacity"], level["n"])
    if args.failover_timeline:
        timeline = json.loads(args.failover_timeline.read_text(encoding="utf-8"))
        fail_rows = [row for row in rows if row.get("config") == "failover"]
        first_run = min((int(r["run"]) for r in fail_rows), default=1)
        fail_rows = [row for row in fail_rows if int(row["run"]) == first_run]
        t0 = timestamp(timeline["t0_utc"])
        summary["failover"] = {"n_users": timeline["n_users"],
                               **summarize_failover(fail_rows, t0 or 0.0, timestamp(timeline.get("stop_utc")))}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
