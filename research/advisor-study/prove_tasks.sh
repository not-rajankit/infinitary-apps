#!/bin/bash
# Prove a candidate: its held-out tests pass at the fix and fail at the parent,
# with no model. Usage: prove_tasks.sh <repo> <scratch-dir> <node_modules-dir> <hash>...
# For each hash: a detached scratch worktree at the fix, sharing node_modules and
# vendor/, with the message catalog compiled; run the fix's test files (pass
# expected); then restore the parent's non-test src files, keeping the fix's
# tests, and run them again (failure expected). Both runs share one load-line
# hold (2 processors, 3 GB). A run with no vitest summary is an error, not a result.
REPO="$1"; SCR="$2"; NM="$3"; shift 3
HERE="$(cd "$(dirname "$0")" && pwd)"
for H in "$@"; do
  W="$SCR/prove-${H:0:10}"; LOG="$SCR/prove-${H:0:10}"
  git -C "$REPO" worktree add -q --detach "$W" "$H" >/dev/null 2>&1 || { echo "{\"hash\":\"$H\",\"error\":\"worktree\"}"; continue; }
  ln -s "$NM" "$W/node_modules"; [ -d "$REPO/vendor" ] && ln -s "$REPO/vendor" "$W/vendor"
  infinitary-load-axi run --processors 2 --memory-mib 3072 -- bash "$HERE/prove_one.sh" "$W" "$H" "$LOG" > "$LOG.line.log" 2>&1
  cat "$LOG.result.json" 2>/dev/null || echo "{\"hash\":\"$H\",\"error\":\"no result; see $LOG.line.log\"}"
  rm -f "$W/node_modules" "$W/vendor"; git -C "$REPO" worktree remove --force "$W"
done
