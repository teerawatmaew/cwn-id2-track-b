"""Stand-in hidden set: 30 VALIDATION images renamed to random ids + manifest.csv (id,sha256)."""
import csv, hashlib, json, random, shutil, sys
from pathlib import Path
split = json.load(open("/root/hw/data/split.json", encoding="utf-8"))
rng = random.Random(7); val = rng.sample(split["val"], 30)
out = Path("/root/hidden_eval"); out.mkdir(exist_ok=True)
truth = {}
with open(out / "manifest.csv", "w", newline="") as fh:
    w = csv.writer(fh); w.writerow(["id", "sha256"])
    for it in val:
        new_id = "%010x" % rng.getrandbits(40)
        src = Path("/root/hw/data") / it["image"]
        shutil.copy(src, out / f"{new_id}.jpg")
        w.writerow([new_id, hashlib.sha256(src.read_bytes()).hexdigest()])
        truth[new_id] = it["label"]
json.dump(truth, open("/work/hidden_truth.json", "w"))
print("hidden stand-in:", len(val), "images")
