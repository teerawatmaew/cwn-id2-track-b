"""Independent check of split.json against the dataset (per-label 1-based positions)."""
import hashlib, json, sys
from collections import Counter
from datasets import load_dataset, Image
ds = load_dataset("jonathan-roberts1/Satellite-Images-of-Hurricane-Damage", split="train").cast_column("image", Image(decode=False))
pos = Counter(); expect = {"train": {}, "val": {}}; forbidden = set()
for i, row in enumerate(ds):
    lab = int(row["label"]); pos[lab] += 1; p = pos[lab]
    sha = hashlib.sha256(row["image"]["bytes"]).hexdigest()
    if 401 <= p <= 2400: expect["train"][str(i)] = (sha, lab)
    elif 2401 <= p <= 2650: expect["val"][str(i)] = (sha, lab)
    else: forbidden.add(str(i))
print("label totals:", dict(pos))
for path in sys.argv[1:]:
    s = json.load(open(path, encoding="utf-8"))
    for name in ("train", "val"):
        got = {it["id"]: it for it in s[name]}
        assert len(got) == len(s[name]), "duplicate ids"
        assert set(got) == set(expect[name]), (name, len(set(got) ^ set(expect[name])))
        assert not (set(got) & forbidden)
        bad = [k for k, it in got.items() if it["sha256"] != expect[name][k][0]]
        lab = [k for k, it in got.items() if (it["label"] == "damaged") != (expect[name][k][1] == 0)]
        print(path, name, len(got), Counter(it["label"] for it in got.values()), "sha mismatches", len(bad), "label mismatches", len(lab))
    print("forbidden rows used: 0 · overlap train/val:", len({i["id"] for i in s["train"]} & {i["id"] for i in s["val"]}))
