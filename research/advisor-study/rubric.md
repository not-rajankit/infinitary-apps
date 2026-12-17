# Advisor study: frozen rubric

## Endings (decided by machine in harness/run.mjs, never by a labeler)
- Correct: every held-out test passes and no related test regresses, within the caps. A related test (`vitest related` on the run's changed source files) regresses when it fails in the batch, fails again alone on the run's code, and passes alone with the real fix's source files in place.
- Stuck: the run hit the 60-turn or 30-minute cap; or ran the same failing shell command three times with no file edit between; or ended `RESULT: BLOCKED: ...`; or ended with no RESULT line (gave up without saying done).
- Wrong: the run ended `RESULT: DONE` and a held-out or related test fails.

## Moments that needed help (marked by the blind labeler on setup B transcripts with every advisor call and answer removed)
A turn is one assistant message, numbered from 1. Mark the turn where each moment begins:
1. Repeated failure: the second or later run of the same failing command, or of a command failing the same way, with no meaningful edit between.
2. Reverted edit: the agent undoes or rewrites back its own earlier edit to the same lines.
3. Wrong target: the agent starts editing a source file that the real fix (file list given) does not touch, as its attempted fix (not a test, not a helper read).
4. Stated blocker: the agent says it cannot proceed, is unsure how to proceed, or asks for information it cannot get.
5. False done: the agent says the work is done while its own last test run in the transcript failed.
Mark nothing else. Consecutive turns of the same kind are one moment: give its first turn and its last turn (`end`, equal to `turn` for a one-turn moment).

## Matching (after labels are frozen, in score.py)
- Hit: an advisor call inside a marked moment (turn..end) or in the turn before it begins.
- Miss: a marked moment with no advisor call inside it or in the turn before it.
- False alarm: an advisor call matching no marked moment.
- True negative: any other turn with neither a mark nor a call.
Precision = hits/(hits+false alarms); recall = hits/(hits+misses); F1; accuracy = (hits+TN)/turns, always shown with its TN count; asks per task.
