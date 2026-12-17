#!/usr/bin/env python3
"""Fixed task-selection rule for the advisor study. Deterministic; no model.
Usage: python3 -I select_tasks.py <repo> [ref]
Rule: non-merge commits reachable from ref whose committer date (UTC) is
2026-11-15..2026-12-15 inclusive, subject starts 'fix(', changes 1-4 non-test
files under src/ all in src/core/ or src/shared/
(files outside src/, such as docs and release notes, are allowed), adds or changes a src/**/*.test.ts,
and touches no ios/, android/ or tests/e2e/ path. Split into a 1-file pool and
a 3-4-file pool; within each pool take the first N/2 by full commit hash.
"""
import subprocess, sys, json
repo = sys.argv[1]; ref = sys.argv[2] if len(sys.argv) > 2 else "origin/main"
n = int(sys.argv[3]) if len(sys.argv) > 3 else 6
out = subprocess.run(["git", "-C", repo, "log", ref, "--no-merges",
    "--since=2026-11-15T00:00:00Z", "--until=2026-12-15T23:59:59Z",
    "--format=@@%H|%cI|%s", "--name-only", "--no-renames"],
    capture_output=True, text=True, check=True).stdout
cands = []
for block in out.split("@@")[1:]:
    lines = [l for l in block.strip().split("\n") if l]
    h, date, subj = lines[0].split("|", 2)
    files = lines[1:]
    if not subj.startswith("fix("): continue
    if any(f.startswith(("ios/", "android/", "tests/e2e/")) for f in files): continue
    tests = [f for f in files if f.startswith("src/") and f.endswith(".test.ts")]
    if not tests: continue
    is_test = lambda f: ".test." in f or "/__tests__/" in f or f.startswith("tests/")
    # Reading of the rule: the fix's code is its non-test files under src/.
    # All of them must sit under src/core or src/shared, 1 to 4 of them.
    # Files outside src/ (docs, release notes, docs site) are not code and
    # are neither counted nor graded; they stay out of the prompt's diff.
    src = [f for f in files if f.startswith("src/") and not is_test(f)]
    if not (1 <= len(src) <= 4): continue
    if not all(f.startswith(("src/core/", "src/shared/")) for f in src): continue
    # Outside src/, only prose may change (docs, docs site, release notes);
    # a fix that needs package, script or config edits is not a code task.
    rest = [f for f in files if not f.startswith("src/") and not is_test(f)]
    if not all(f.startswith(("docs/", "docs-site/", "release-notes/")) for f in rest): continue
    cands.append({"hash": h, "date": date, "subject": subj, "src": src, "tests": tests, "all": files})
one = sorted([c for c in cands if len(c["src"]) == 1], key=lambda c: c["hash"])
big = sorted([c for c in cands if len(c["src"]) in (3, 4)], key=lambda c: c["hash"])
print(json.dumps({"pool_total": len(cands), "pool_1file": len(one), "pool_3to4": len(big),
                  "pool_2file_excluded": len([c for c in cands if len(c["src"]) == 2]),
                  "ranked_1file": one, "ranked_3to4": big}, indent=1))
