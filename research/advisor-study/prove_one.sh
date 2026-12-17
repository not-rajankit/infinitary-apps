#!/bin/bash
# Inside one load-line hold: compile messages, run held-out tests at fix, then at parent.
W="$1"; H="$2"; LOG="$3"; cd "$W" || exit 2
node scripts/generate-messages.ts --compiled > "$LOG.gen.log" 2>&1
TESTS=$(git show --name-only --format= "$H" | grep -E '^src/.*\.test\.ts$')
SRC=$(git show --name-only --format= "$H" | grep -E '^src/' | grep -v '\.test\.')
summary() { grep -E '^ *Test Files' "$1" | tail -1 | sed 's/\x1b\[[0-9;]*m//g' | tr -s ' '; }
node_modules/.bin/vitest run --reporter=default $TESTS > "$LOG.fix.log" 2>&1; FIX=$?
for f in $SRC; do
  if git cat-file -e "$H^:$f" 2>/dev/null; then git checkout -q "$H^" -- "$f"; else rm -f "$f"; fi
done
node_modules/.bin/vitest run --reporter=default $TESTS > "$LOG.parent.log" 2>&1; PAR=$?
FS=$(summary "$LOG.fix.log"); PS=$(summary "$LOG.parent.log")
ERR=""; [ -z "$FS" ] && ERR="fix run gave no summary"; [ -z "$PS" ] && ERR="${ERR:+$ERR; }parent run gave no summary"
KEPT=false; [ -z "$ERR" ] && [ $FIX = 0 ] && [ $PAR != 0 ] && KEPT=true
python3 -c 'import json,sys; a=sys.argv; print(json.dumps({"hash":a[1],"fix_exit":int(a[2]),"parent_exit":int(a[3]),"fix_summary":a[4],"parent_summary":a[5],"error":a[6] or None,"kept":a[7]=="true"}))' \
  "$H" "$FIX" "$PAR" "$FS" "$PS" "$ERR" "$KEPT" > "$LOG.result.json"
