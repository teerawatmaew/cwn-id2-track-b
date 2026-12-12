"""Build the User Story -> Requirement -> Test Case -> result table for DELIVERY.md.

Usage: python make_trace.py <hw dir> <gpu FRs comma> <out md>
Reads docs/REQUIREMENTS.md section 4, test/TEST-PLAN.md TC rows (column FR/BR),
test/e2e/results/{results,repeat-2,repeat-3}.json.
"""
import json, re, sys
from pathlib import Path

hw = Path(sys.argv[1])
gpu_fr = set(sys.argv[2].split(","))
out = Path(sys.argv[3])

req = (hw / "docs/REQUIREMENTS.md").read_text(encoding="utf-8")
sec4 = req.split("## 4.")[1]
us_rows = []
for line in sec4.splitlines():
    m = re.match(r"\|\s*(US-\d+)\s+(.*?)\s*\|\s*(Must|Should|Could)\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|", line)
    if m:
        us, title, prio, fr, br, nfr = m.groups()
        frs = re.findall(r"FR-\d+", fr)
        brs = []
        for part in re.split(r"[,·]", br):
            part = part.strip()
            r = re.match(r"([RG])(\d+)\s*[–-]\s*[RG]?(\d+)", part)
            if r:
                brs += [f"{r.group(1)}{i}" for i in range(int(r.group(2)), int(r.group(3)) + 1)]
            elif re.fullmatch(r"[RG]\d+", part):
                brs.append(part)
        us_rows.append(dict(us=us, title=title, prio=prio, frs=frs, brs=brs, nfr=re.findall(r"NFR-\d+", nfr), fr_raw=fr, br_raw=br))

plan = (hw / "test/TEST-PLAN.md").read_text(encoding="utf-8")
tc_links = {}
for line in plan.splitlines():
    m = re.match(r"\|\s*(TC-[A-Z0-9]+-\d+)\s*\|[^|]*\|\s*([^|]*)\|", line)
    if m and ("FR-" in m.group(2) or re.search(r"\b[RG]\d+\b", m.group(2))):
        tc_links.setdefault(m.group(1), set()).update(re.findall(r"FR-\d+|\b[RG]\d+\b", m.group(2)))

def results(f):
    d = json.loads((hw / "test/e2e/results" / f).read_text(encoding="utf-8"))
    acc = {}
    def walk(s):
        for sp in s.get("specs", []):
            m = re.match(r"TC-[A-Z0-9]+-\d+", sp["title"])
            if m:
                for t in sp["tests"]:
                    acc[m.group(0)] = t["results"][-1]["status"] if t["results"] else "none"
        for c in s.get("suites", []):
            walk(c)
    for s in d["suites"]:
        walk(s)
    return acc

runs = [results(f) for f in ("results.json", "repeat-2.json", "repeat-3.json")]
by_key = {}
for tc, keys in tc_links.items():
    for k in keys:
        by_key.setdefault(k, set()).add(tc)

def order(tc):
    return list(tc_links).index(tc)

lines = ["| User Story | ระดับ | Requirement (FR · BR · NFR) | Test Case (โหมดจำลอง) | ผล (รอบหลัก + รันซ้ำ 2 รอบ) | ส่วนที่ต้องใช้ GPU |",
         "|---|---|---|---|---|---|"]
missing = []
for u in us_rows:
    brs = [b for b in u["brs"] if b != "G12"] or u["brs"]
    tcs = set()
    for b in brs:
        tcs |= by_key.get(b, set())
    for f in u["frs"]:
        if len(by_key.get(f, ())) <= 6:
            tcs |= by_key.get(f, set())
    tcs = sorted(tcs, key=order)
    if not tcs:
        missing.append(u["us"])
    ok = sum(all(r.get(t) == "passed" for r in runs) for t in tcs)
    res = f"ผ่าน {ok}/{len(tcs)} ทั้ง 3 การรัน" if tcs else "ไม่มี TC"
    gpu = []
    if set(u["frs"]) & gpu_fr:
        gpu.append("รัน " + " ".join(sorted(set(u["frs"]) & gpu_fr)) + " บน GPU")
    for n, txt in (("NFR-01", "SLO serving"), ("NFR-02", "คุณภาพโมเดลบนชุดวัดผลลับ"), ("NFR-03", "Failover บน GPU")):
        if n in u["nfr"]:
            gpu.append(txt)
    gpu_txt = ("รอระยะ M/C: " + " · ".join(gpu)) if gpu else "—"
    req_txt = " ".join(u["frs"]) + " · " + u["br_raw"] + " · " + " ".join(u["nfr"])
    lines.append(f"| {u['us']} {u['title']} | {u['prio']} | {req_txt} | {' · '.join(tcs) or '—'} | {res} | {gpu_txt} |")

out.write_text("\n".join(lines) + "\n", encoding="utf-8")
total = len(set().union(*[set(r) for r in runs]))
print(f"US {len(us_rows)} · Must {sum(u['prio']=='Must' for u in us_rows)} · TC linked {len(tc_links)} · results {total} · US without TC: {missing}")
print("all passed x3:", all(all(v == 'passed' for v in r.values()) for r in runs), [len(r) for r in runs])
