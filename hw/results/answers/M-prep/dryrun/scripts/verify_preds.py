"""Independent check of predictions files: schema, label-token logprobs, conf/p_pct, request ids in NGINX log, ORDER."""
import csv, hashlib, json, math, re, sys
from collections import Counter
NONCE = "dryrun000000"; TAG = "hw-2b-dryrun"
access = {l.split("|")[0]: l.strip().split("|") for l in open("/root/hw/results/serving/nginx_access.log")}
ISO = re.compile(r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$")
def check(path, model, ids=None, with_truth=False):
    rows = [json.loads(l) for l in open(path, encoding="utf-8")]
    if model: rows = [r for r in rows if r["model"] == model]
    keys = {"tag", "id", "model", "request_id", "x_upstream", "t_send", "t_recv", "status", "raw", "answer", "error"} | ({"truth"} if with_truth else set())
    bad = Counter()
    for r in rows:
        if set(r) != keys: bad["keys " + str(sorted(set(r) ^ keys))] += 1
        if r["tag"] != TAG: bad["tag"] += 1
        if not (r["request_id"] and re.fullmatch(r"[0-9a-f]{32}", r["request_id"])): bad["request_id"] += 1
        elif r["request_id"] not in access: bad["request_id not in nginx log"] += 1
        elif access[r["request_id"]][2] != r["x_upstream"]: bad["x_upstream != log upstream"] += 1
        if not (ISO.match(r["t_send"]) and ISO.match(r["t_recv"])): bad["iso"] += 1
        a = r["answer"]
        if a is None:
            if not r["error"]: bad["null answer without error"] += 1
            continue
        lp = r["raw"]["logprobs"]; text = r["raw"]["text"]
        obj = json.loads(text); lab = obj["label"]
        if "".join(t["token"] for t in lp) != lab: bad["label tokens != label value: " + "|".join(t["token"] for t in lp)] += 1
        conf = math.floor(math.exp(sum(t["logprob"] for t in lp)) * 100)
        p = conf if lab == "damaged" else 100 - conf
        if a != {"label": lab, "p_pct": p, "summary_len": len(obj["summary_th"].strip())}: bad["answer mismatch"] += 1
        if r["error"] is not None or r["status"] != 200: bad["error/status on success"] += 1
        if not isinstance(r["raw"]["completion_tokens"], int) or r["raw"]["completion_tokens"] < 2: bad["completion_tokens"] += 1
    if ids is not None and Counter(r["id"] for r in rows) != Counter(ids): bad["ids != manifest (missing/dup)"] += 1
    print(f"{path} [{model or 'all'}] rows={len(rows)} answers={sum(r['answer'] is not None for r in rows)} errors={sum(r['error'] is not None for r in rows)} upstreams={dict(Counter(r['x_upstream'] for r in rows))} problems={dict(bad) or 'none'}")
    return rows
ids = [r["id"] for r in csv.DictReader(open("/root/hidden_eval/manifest.csv"))]
order = sorted(ids, key=lambda i: hashlib.sha256(f"{NONCE}:{i}".encode()).hexdigest())
check("/root/hw/results/quality/baseline_predictions.jsonl", "baseline", ids)
tr = check("/root/hw/results/quality/predictions.jsonl", "trained", ids)
check("/root/hw/results/train/val_predictions.jsonl", "baseline", with_truth=True)
check("/root/hw/results/train/val_predictions.jsonl", "trained", with_truth=True)
# send order: t_send sorted should follow ORDER with 4 concurrent (first 4 sends = first 4 of ORDER)
first = [r["id"] for r in sorted(tr, key=lambda r: r["t_send"])][:4]
print("first 4 sends are ORDER[0:4]:", set(first) == set(order[:4]))
print("example error row:", next((json.dumps({k: r[k] for k in ("id", "status", "answer", "error")}, ensure_ascii=False) for r in map(json.loads, open("/root/hw/results/quality/baseline_predictions.jsonl", encoding="utf-8")) if r["error"]), None))
reqs = [json.loads(l) for p in ("/work/fake_vllm_8001.jsonl", "/work/fake_vllm_8002.jsonl") for l in open(p, encoding="utf-8")]
print("upstream saw:", dict(Counter((q["model"], tuple(q["img"]), q["mime"], tuple(q["order"]), q["temperature"], q["max_tokens"], q["logprobs"], q["top_logprobs"], q["stream"]) for q in reqs)))
print("user texts:", set(q["user_text"] for q in reqs), "sys_len:", set(q["sys_len"] for q in reqs))
