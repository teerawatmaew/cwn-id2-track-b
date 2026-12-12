"""Independent recomputation of summary.json from loadgen_raw.jsonl (written from the README definitions only)."""
import json, math, sys
from datetime import datetime
raw, summ, W, D = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4])
T = lambda s: datetime.strptime(s, "%Y-%m-%dT%H:%M:%S.%fZ").timestamp() if s else None
rows = [json.loads(l) for l in open(raw, encoding="utf-8") if l.strip()]
S = json.load(open(summ))
def err(r): return r["error"] is not None or r["status"] != 200 or r["stream_broken"] or (r["completion_tokens"] or 0) < 2
def nr(xs, q): xs = sorted(xs); return xs[math.ceil(q * len(xs)) - 1] if xs else None
problems = 0; checked = 0
def cmp(name, mine, theirs, exact=False):
    global problems, checked
    checked += 1
    ok = (mine == theirs) if (exact or mine is None or theirs is None) else abs(mine - theirs) <= 0.01 * abs(mine) + 1e-9
    if not ok: problems += 1; print("MISMATCH", name, mine, theirs)
schema = {"tag","config","n","run","user","item_id","level_start","request_id","x_upstream","status","t_start","t_first","t_end","completion_tokens","stream_broken","error"}
bad_schema = sum(set(r) != schema for r in rows); print("rows", len(rows), "schema problems", bad_schema)
for cfg in ("c1", "c2", "c3"):
    levels = {}
    for r in rows:
        if r["config"] == cfg: levels.setdefault((r["n"], r["run"]), []).append(r)
    cap = 0
    for (n, run), rs in sorted(levels.items()):
        ls = T(rs[0]["level_start"]); cnt = [r for r in rs if ls + W <= T(r["t_start"]) < ls + W + D]
        ok = [r for r in cnt if not err(r)]
        er = (len(cnt) - len(ok)) / len(cnt) * 100 if cnt else 100.0
        ttft = nr([(T(r["t_first"]) - T(r["t_start"])) * 1000 for r in ok], .95)
        sp = nr([(r["completion_tokens"] - 1) / max(T(r["t_end"]) - T(r["t_first"]), 0.001) for r in ok], .05)
        p = bool(cnt) and er < 1 and ttft is not None and ttft <= S["slo"]["ttft_p95_ms"] and sp >= S["slo"]["speed_p5_tps"]
        if p and run == 1: cap = max(cap, n)
        theirs = next(l for l in S[cfg]["levels"] if l["n"] == n and l["run"] == run)
        for k, v in (("requests", len(cnt)), ("errors", len(cnt) - len(ok))):
            cmp(f"{cfg} n{n} r{run} {k}", v, theirs[k], exact=True)
        for k, v in (("error_rate_pct", er), ("throughput_rps", len(ok) / D), ("ttft_p95_ms", ttft), ("speed_p5_tps", sp), ("tokens_per_s", sum(r["completion_tokens"] for r in ok) / D)):
            cmp(f"{cfg} n{n} r{run} {k}", v, theirs[k])
        cmp(f"{cfg} n{n} r{run} pass", p, theirs["pass"], exact=True)
        # closed loop: each user's requests are sequential, item = ORDER[(u+j)%len]
    cmp(f"{cfg} capacity", cap, S[cfg]["capacity"], exact=True)
tl = json.load(open(sys.argv[5])) if len(sys.argv) > 5 else None
if tl:
    t0 = T(tl["t0_utc"]); fr = [r for r in rows if r["config"] == "failover" and r["run"] == 1]
    for a, b in ((0, 30), (30, 40), (40, 90)):
        part = [r for r in fr if t0 + a <= T(r["t_start"]) < t0 + b]
        cmp(f"failover errors_{a}_{b}", sum(map(err, part)), S["failover"][f"errors_{a}_{b}"], exact=True)
        cmp(f"failover stream_broken_{a}_{b}", sum(r["stream_broken"] for r in part), S["failover"][f"stream_broken_{a}_{b}"], exact=True)
    print("failover stop offset s:", round(T(tl["stop_utc"]) - t0, 3), "level_start == t0:", fr[0]["level_start"] == tl["t0_utc"], "n_users", tl["n_users"], "== max(1, floor(c3 cap*0.5))?")
print(f"checked {checked} values, mismatches {problems}")
