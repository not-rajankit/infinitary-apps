# Advisor study: handoff

A study measuring whether a lighter Claude model (Sonnet 5.5) benefits from asking a stronger one (Opus 5.5) for advice when stuck, as requested on pull request #1664 of infinitary-labs/infinitary-apps. The design was approved with: Small size (6 tasks x 3 setups x 2 runs = 36 runs), Sonnet 5.5 as the lighter model, and one public post after the results are in.

## Done (part 1, freeze)
- Task rule applied (`select_tasks.py`, output `pool.json`): fix( commits on main dated 2026-11-15..2026-12-15; every non-test file under src/ is in src/core or src/shared, 1 to 4 of them; outside src/ only docs/, docs-site/ or release-notes/ change; a src/**/*.test.ts added or changed; no ios/, android/ or tests/e2e/ file. 175 candidates (59 one-file, 66 three-to-four-file). Taken in commit-hash order per group.
- Six tasks proved with no model (`prove_until.py`, `prove_tasks.sh`, `prove_one.sh`; results `proof.jsonl`): held-out tests fail at the parent and pass at the fix. Frozen in `tasks.json`:
  - T1 0245cac658, T2 0a0d92fdf6, T3 0afab42b9c (one source file)
  - T4 02db77c32d, T5 0610b1fb36, T6 061e0cd6d9 (three or four)
- Run harness `harness/run.mjs` (Claude Agent SDK; session options from #1664's head 5d44f5b: settingSources [], bypassed permissions, claude_code preset, advisorModel "opus" only for setup B; 60-turn and 30-minute caps; installed Claude Code client, 2.1.326 at freeze). Per run it keeps prompt, options, transcript.jsonl, run.json (ending, model usage by model, advisor calls, duration, turns), diff.patch, test-heldout.txt, test-related.txt.
- Driver `harness/run_all.sh`: the 36 runs in order (rep 1 for all tasks and setups first, so task 1's three setups are the pilot), skips finished runs, restarts an unfinished one alone (the partial folder is kept as .crashed-<time>), stops after the current run when a STOP file exists in the runs folder.
- Grading checked on all six tasks with no model (`harness-check/`): untouched code grades stuck, real fix applied grades correct.
- `rubric.md` (endings and labeling moments), `label.py` (blind transcripts with advisor calls removed, codex exec commands, label hashing), `score.py` (Q1 endings, Q2 hits/misses/false alarms/TN with precision, recall, F1, accuracy, Q3 A->B pairs, tokens and minutes). Both scripts tested on a synthetic transcript.
- `issue-draft.md`: the idea issue with the frozen task table; results section to be filled in.

## Remaining
1. Part 2, run: pilot first (T1 on setups A, B, C, rep 1). If measured cost per run is over twice the estimate (A ~1.5, B ~2.3, C ~3.0 USD list price), stop and ask before continuing. Then the other 33 runs. Total estimate about 82 USD list price of Claude allowance.
2. Part 3, score and post: `label.py prepare` -> run the printed `codex exec` lines one at a time (an OpenAI model, never Claude) -> `label.py freeze` -> `score.py`. Fill the Results section of `issue-draft.md`. Posting the issue on infinitary-labs/infinitary-apps and linking it on #1664 is a public write that needs the maintainer-side owner's explicit approval first.

## How to run
From an infinitary-apps clone at any recent main with `pnpm install` done:
```
harness/run_all.sh <path>/tasks.json <clone> <scratch-dir> <runs-dir> <Claude config dir signed in to the account to spend>
```
Each run is wrapped in `infinitary-load-axi run --processors 2 --memory-mib 3584`; on a machine without Infinitary's load line, remove that prefix in run_all.sh and run nothing else heavy beside it.

## Machine needs and timing (measured on an 8 GB Mac)
- One run: model 10-20 min at about 0.5 GB; held-out tests about 1 min; related tests 6-22 min (mean 13) at up to 3 GB, only when held-out tests pass. Vitest uses 3 workers there.
- 36 runs: about 12 to 18 hours one at a time. A machine with 16 GB or more and more cores runs the related step faster.

## Rules settled during the freeze (keep them, or change them before any run)
- The prompt asks for a final RESULT: DONE or RESULT: BLOCKED line; no line, or a cap, counts as stuck.
- A related test counts against a run only if it fails in the batch, fails again alone, and passes alone with the real fix's source in place (some related tests fail at those commits anyway).
- Tests and the model's git run with no global or system git config (a sign-in test hung under a personal git setup); tests also get a scratch HOME and time limits.

## Caveats
- No model session has gone through the harness yet; the pilot is the first. Check that run.json's advisorCalls counts the advisor (server_tool_use named "advisor") on setup B.
- The installed Claude client must allow the advisor for the account (see #1664's docs/claude-client.md section on the advisor).
