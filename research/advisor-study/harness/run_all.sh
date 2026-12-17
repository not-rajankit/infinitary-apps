#!/bin/bash
# Run the study's 36 runs in a fixed order, one at a time, each in its own
# load-line hold. Safe to stop and start again at any time: a finished run
# (its run.json exists) is skipped, an unfinished one starts again alone.
# Create the file STOP in the runs folder to stop after the current run.
# Usage: run_all.sh <tasks.json> <repo> <work> <runs> <claude-config-dir> [setups] [reps]
TASKS="$1"; REPO="$2"; WORK="$3"; RUNS="$4"; CFG="$5"; SETUPS="${6:-A B C}"; REPS="${7:-1 2}"
HERE="$(cd "$(dirname "$0")" && pwd)"
for rep in $REPS; do for t in $(python3 -c "import json,sys;print(' '.join(x['id'] for x in json.load(open(sys.argv[1]))['tasks']))" "$TASKS"); do for s in $SETUPS; do
  [ -f "$RUNS/STOP" ] && { echo "stopped by STOP file"; exit 0; }
  [ -f "$RUNS/$t-$s-r$rep/run.json" ] && continue
  (cd "$REPO" && infinitary-load-axi run --processors 2 --memory-mib 3584 -- node "$HERE/run.mjs" \
    --tasks "$TASKS" --task "$t" --setup "$s" --rep "$rep" --repo "$REPO" --work "$WORK" --out "$RUNS" --config-dir "$CFG") \
    | tail -1
done; done; done
