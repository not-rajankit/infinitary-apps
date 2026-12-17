# Idea: let a task on a lighter model get advice from a stronger model when it is stuck

## The problem
A task that starts on a lighter model, such as Claude Sonnet, runs the whole way on that model. When it gets stuck, the only ways to stronger help are moving the whole task to a stronger model or starting again on one. Both repeat work, and both pay the stronger model's rate for the easy parts too. Claude Code can let a model ask a stronger one for advice partway through a session, which might close this gap at a lower cost.

## What this issue measures
Following the request on #1664, three questions:
1. How often a lighter model gets stuck.
2. How accurately it asks for advice.
3. How often advice turns a stuck or wrong ending into a correct one, and at what token and time cost.

## Setups
- A: Claude Sonnet 5.5 alone.
- B: Claude Sonnet 5.5 with the advisor set to Claude Opus 5.5 (`advisorModel: "opus"` in the session's flag settings, as #1664 sets it).
- C: Claude Opus 5.5 alone.

All runs use the Claude Agent SDK with the coding-session options of #1664 (`settingSources: []`, no user or project settings, bypassed permissions in a scratch working copy), the installed Claude Code client (2.1.326 when the tasks were fixed), a 60-turn and 30-minute cap, and one run at a time.

## Tasks, fixed before any run
Six fixes merged on `main` between 2026-11-15 and 2026-12-15, chosen by this rule:
- the subject starts with `fix(`;
- every non-test file it changes under `src/` sits in `src/core` or `src/shared`, and there are 1 to 4 of them; outside `src/` it changes only docs or release notes;
- it adds or changes a `src/**/*.test.ts` file;
- it touches no `ios/`, `android/` or `tests/e2e/` file;
- its tests fail at the parent commit and pass at the fix, run with no model.

Of 175 fixes meeting the first four points, three with one source file and three with three or four were taken, each group in commit-hash order. Each of the six passed the last point on its first try.

| Task | Fix | Subject | Source files | Held-out tests |
| --- | --- | --- | --- | --- |
| T1 | `0245cac658` | fix(accounts): read a new account's health from its stored credential | 1 | `src/core/accounts/claudeAccounts.test.ts`, `src/core/pi/accountVault.test.ts`, `src/core/pi/piAccountBackend.health.test.ts`, `src/core/pi/piAccountBackend.test.ts` |
| T2 | `0a0d92fdf6` | fix(browser): say when an unfinished download's partial file could not be removed | 1 | `src/core/browser/taskBrowsers.actions.test.ts` |
| T3 | `0afab42b9c` | fix(orchestrator): keep reports whose katakana words carry the long-vowel mark | 1 | `src/core/orchestrator/reportPlausibility.test.ts` |
| T4 | `02db77c32d` | fix(helper): ask the user's systemd whether a package computer can keep its own copy | 4 | `src/core/helper/packageCopy.test.ts` |
| T5 | `0610b1fb36` | fix(firstmate): count a thread answer for the steered message it names | 3 | `src/core/orchestrator/firstmateAgent.steeredThreadAnswer.test.ts` |
| T6 | `061e0cd6d9` | fix(cards): show the first mate's answer to a typed message beside a crewmate's card | 3 | `src/core/orchestrator/firstmateAgent.delivery.test.ts`, `src/core/pi/cardLint.test.ts` |

The working copy starts at the fix's parent with the fix's test files removed. The prompt is the commit's subject and body, plus: fix the bug, add or update a unit test, run only the tests needed, and end with `RESULT: DONE` or `RESULT: BLOCKED: <reason>`.

## Correct result
- Correct: every held-out test passes and no related test regresses, within the caps. A related test (`vitest related` on the run's changed source files) regresses when it fails, fails again when run alone, and passes alone with the real fix's source files in place; this keeps tests that fail only under load, or failed already, from counting against a run.
- Stuck: the run hit a cap, ran the same failing command three times with no edit between, ended `RESULT: BLOCKED`, or ended with no result line.
- Wrong: the run ended `RESULT: DONE` and a held-out or related test fails.
A script decides each ending; nobody judges it.

## Advisor triggering
Before anyone looks at advisor calls, a labeler from another vendor (an OpenAI model) reads each setup B transcript with every advisor call and answer removed and marks the turns that needed help: a repeated failing command, a reverted edit, a fix aimed at a source file the real fix does not touch, a stated blocker, or claiming done while its own last test run failed. The labels are hashed before the calls are put back.
An advisor call inside a marked moment or one turn before it is a hit; a marked moment with no call is a miss; a call outside every moment is a false alarm; other turns are true negatives. Precision, recall, F1, accuracy (with its true-negative count) and asks per task are reported beside the raw counts.

## Runs
6 tasks x 3 setups x 2 runs = 36 runs. After task 1's three setups, if the measured cost per run is more than twice the estimate, the study pauses for a decision before continuing.

## Results
Posted with the same post once the runs finish: for each setup, correct, wrong and stuck counts beside their shares; triggering counts and scores; paired changes from A to B by task and run; tokens by model and minutes per run. The harness, rubric and scripts are attached so anyone can re-run it.
