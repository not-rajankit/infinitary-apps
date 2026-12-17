#!/usr/bin/env python3
"""Build tasks.json from pool.json and proof.jsonl: the first 3 kept per pool.
python3 -I freeze_tasks.py <repo> <pool.json> <proof.jsonl> <tasks.json>"""
import json, subprocess, sys
repo, pool, proof, out = sys.argv[1:5]
kept = {}
for l in open(proof):
    if l.strip(): r = json.loads(l); kept[r["hash"]] = r.get("kept")
d = json.load(open(pool)); tasks = []
for key, label in (("ranked_1file", "1 file"), ("ranked_3to4", "3-4 files")):
    n = 0
    for c in d[key]:
        if n == 3: break
        if kept.get(c["hash"]) is not True: continue
        msg = subprocess.run(["git", "-C", repo, "log", "-1", "--format=%B", c["hash"]], capture_output=True, text=True).stdout.strip()
        n += 1
        tasks.append({"id": f"T{len(tasks)+1}", "group": label, "fix": c["hash"], "parent": c["hash"] + "^",
                      "date": c["date"], "subject": c["subject"], "src": c["src"], "held_out_tests": c["tests"],
                      "prompt": msg})
json.dump({"rule": "see select_tasks.py", "tasks": tasks}, open(out, "w"), indent=1)
print(len(tasks), "tasks")
