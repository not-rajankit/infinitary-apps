#!/usr/bin/env python3
"""Walk each pool in hash order, proving candidates until 3 are kept per pool.
Usage: python3 -I prove_until.py <repo> <scratch> <node_modules> <pool.json> <proof.jsonl> [per_pool]"""
import json, subprocess, sys, os
repo, scr, nm, pool, out = sys.argv[1:6]; per = int(sys.argv[6]) if len(sys.argv) > 6 else 3
here = os.path.dirname(os.path.abspath(__file__))
done = {}
if os.path.exists(out):
    for l in open(out):
        if l.strip(): r = json.loads(l); done[r["hash"]] = r
d = json.load(open(pool))
for key in ("ranked_1file", "ranked_3to4"):
    kept = 0
    for c in d[key]:
        if kept >= per: break
        r = done.get(c["hash"])
        if r is None:
            line = subprocess.run([os.path.join(here, "prove_tasks.sh"), repo, scr, nm, c["hash"]],
                                  capture_output=True, text=True).stdout.strip().splitlines()[-1]
            r = json.loads(line); r["pool"] = key
            with open(out, "a") as f: f.write(json.dumps(r) + "\n")
            print(json.dumps(r), flush=True)
        if r.get("error"): print("error", c["hash"], r["error"], file=sys.stderr)
        kept += bool(r.get("kept"))
