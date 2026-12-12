"""Check closed-loop behaviour and ORDER mapping in loadgen_raw.jsonl."""
import csv, hashlib, json, sys
from collections import defaultdict
from datetime import datetime
T = lambda s: datetime.strptime(s, "%Y-%m-%dT%H:%M:%S.%fZ").timestamp()
ids = [r["id"] for r in csv.DictReader(open("/root/hidden_eval/manifest.csv"))]
order = sorted(ids, key=lambda i: hashlib.sha256(f"dryrun000000:{i}".encode()).hexdigest())
rows = [json.loads(l) for l in open(sys.argv[1])]
by = defaultdict(list)
for r in rows: by[(r["config"], r["n"], r["run"], r["user"])].append(r)
overlap = gap = wrong_item = 0; gaps = []
for k, rs in by.items():
    rs.sort(key=lambda r: r["t_start"])
    for j, r in enumerate(rs):
        if r["item_id"] != order[(r["user"] + j) % len(order)]: wrong_item += 1
        if j:
            d = T(r["t_start"]) - T(rs[j - 1]["t_end"]); gaps.append(d)
            if d < -0.0015: overlap += 1
    users = {u for (c, n, run, u) in by if (c, n, run) == k[:3]}
for (c, n, run) in sorted({k[:3] for k in by}, key=str):
    us = sorted(u for (cc, nn, rr, u) in by if (cc, nn, rr) == (c, n, run))
    assert us == list(range(n)), (c, n, run, us)
print(f"users per level == n: OK · overlapping requests per user: {overlap} · item != ORDER[(u+j)%len]: {wrong_item} · think time max {max(gaps)*1000:.1f} ms, mean {sum(gaps)/len(gaps)*1000:.2f} ms")
print("nginx request_ids found:", sum(1 for r in rows if r["request_id"]), "/", len(rows))
acc = {l.split("|")[0] for l in open("/root/hw/results/serving/nginx_access.log")}
print("loadgen request_ids present in nginx_access.log:", sum(r["request_id"] in acc for r in rows if r["request_id"]))
