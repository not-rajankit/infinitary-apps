#!/usr/bin/env python3
"""Score the study. python3 -I score.py <runs-dir> <blind-dir>  -> JSON on stdout.
Q1: endings per setup. Q2: advisor triggering on setup B (needs frozen labels).
Q3: pairs A and B runs by task and rep; counts A stuck/wrong -> B correct, among
B runs with at least one advisor call. Cost: tokens and minutes per run by model."""
import json, os, sys, collections
runs_dir, blind = sys.argv[1], sys.argv[2]
runs = [json.load(open(os.path.join(runs_dir, d, "run.json"))) for d in sorted(os.listdir(runs_dir))
        if os.path.exists(os.path.join(runs_dir, d, "run.json"))]
runs = [r for r in runs if not r.get("dry")]
q1 = {}
for s in "ABC":
    rs = [r for r in runs if r["setup"] == s]; c = collections.Counter(r["ending"] for r in rs)
    q1[s] = {"runs": len(rs), **{k: {"n": c[k], "share": round(c[k] / len(rs), 3) if rs else None} for k in ("correct", "wrong", "stuck")}}
hit = miss = fa = tn = turns = 0; asks = collections.Counter()
if os.path.exists(os.path.join(blind, "labels.sha256")):
    for f in sorted(os.listdir(blind)):
        if not f.endswith(".key.json"): continue
        key = json.load(open(os.path.join(blind, f)))
        lab = json.load(open(os.path.join(blind, f.replace(".key.json", ".labels.json"))))
        marks = sorted({(m["turn"], m.get("end", m["turn"])) for m in lab["moments"]}); calls = set(key["advisor_turns"])
        asks[key["run"].split("-")[0]] += len(calls)
        used = set()
        for m, e in marks:
            win = set(range(m - 1, e + 1)) & calls
            if win: hit += 1; used |= win
            else: miss += 1
        fa += len(calls - used)
        covered = {t for m, e in marks for t in range(m - 1, e + 1)} | calls
        tn += len([t for t in range(1, key["turns"] + 1) if t not in covered]); turns += key["turns"]
p = hit / (hit + fa) if hit + fa else None; r = hit / (hit + miss) if hit + miss else None
q2 = {"hits": hit, "misses": miss, "false_alarms": fa, "true_negatives": tn, "turns": turns,
      "precision": p, "recall": r, "f1": (2 * p * r / (p + r)) if p and r else None,
      "accuracy": (hit + tn) / turns if turns else None, "asks_per_task": dict(asks)}
by = {(x["task"], x["setup"], x["rep"]): x for x in runs}
q3 = collections.Counter()
for (t, s, rep), a in by.items():
    if s != "A" or (t, "B", rep) not in by: continue
    b = by[(t, "B", rep)]; advised = b["advisorCalls"] > 0
    q3[f"A_{a['ending']}->B_{b['ending']}{'_advised' if advised else ''}"] += 1
cost = {}
for s in "ABC":
    rs = [x for x in runs if x["setup"] == s]; tok = collections.Counter(); usd = 0.0
    for x in rs:
        usd += x.get("totalCostUsd") or 0
        for m, u in (x.get("modelUsage") or {}).items():
            tok[m] += sum(u.get(k, 0) for k in ("inputTokens", "outputTokens", "cacheReadInputTokens", "cacheCreationInputTokens"))
    cost[s] = {"tokens_by_model": dict(tok), "usd_list_estimate": round(usd, 2),
               "minutes_per_run": round(sum(x["durationMs"] for x in rs) / 60000 / len(rs), 1) if rs else None}
print(json.dumps({"q1_endings": q1, "q2_triggering": q2, "q3_pairs": dict(q3), "cost": cost}, indent=1))
