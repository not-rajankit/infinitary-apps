#!/usr/bin/env node
// Advisor study: one run of one frozen task on one setup. No retries.
// Run from a working copy of infinitary-apps (its node_modules supplies the SDK),
// always through the load line, one run at a time:
//   infinitary-load-axi run --processors 2 --memory-mib 3584 -- \
//     node run.mjs --tasks tasks.json --task T1 --setup B --rep 1 \
//       --repo <infinitary-apps clone> --work <scratch dir> --out <runs dir> \
//       --config-dir <the app's Claude account folder> [--claude <client path>] [--dry]
// The nested vitest runs (the model's own and grading's)
// inherit INFINITARY_LOAD_HOLD and reuse this declaration (docs/heavy-runs.md).
// --apply-fix with --dry writes the real fix's source files and must grade correct.
// --dry prepares the working copy, writes the prompt and options, grades the
// untouched parent (expected: wrong/stuck) and spends nothing.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, readFileSync, rmSync, symlinkSync, writeFileSync, appendFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const flag = (k) => process.argv.includes(`--${k}`);
const tasks = JSON.parse(readFileSync(arg("tasks"), "utf8"));
const task = tasks.tasks.find((t) => t.id === arg("task"));
if (!task) throw new Error("unknown task");
const setup = arg("setup"); const rep = Number(arg("rep", "1"));
const SETUPS = {
  A: { model: "claude-sonnet-5-5", advisor: false },
  B: { model: "claude-sonnet-5-5", advisor: true },
  C: { model: "claude-opus-5-5", advisor: false },
};
if (!SETUPS[setup]) throw new Error("setup is A, B or C");
const repo = resolve(arg("repo")); const work = resolve(arg("work"));
const out = join(resolve(arg("out")), `${task.id}-${setup}-r${rep}`);
if (existsSync(join(out, "run.json"))) throw new Error(`${out} already ran; runs are never repeated`);
// A folder with no run.json is a run that crashed or was stopped part way: it is
// kept beside the new attempt, renamed, and only this one run starts again.
if (existsSync(out)) renameSync(out, `${out}.crashed-${Date.now()}`);
mkdirSync(out, { recursive: true });
const MAX_TURNS = 60, MAX_MS = 30 * 60_000;
const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8", maxBuffer: 1 << 28 });

// 1. Working copy: one per task, reset to the parent between runs, sharing node_modules.
const wc = join(work, task.id);
if (!existsSync(wc)) { git(repo, "worktree", "add", "-q", "--detach", wc, task.parent); }
git(wc, "checkout", "-q", "--force", "--detach", task.parent);
git(wc, "clean", "-fdxq", "-e", "node_modules", "-e", "vendor");
if (!existsSync(join(wc, "node_modules"))) symlinkSync(join(repo, "node_modules"), join(wc, "node_modules"));
if (existsSync(join(repo, "vendor")) && !existsSync(join(wc, "vendor"))) symlinkSync(join(repo, "vendor"), join(wc, "vendor"));
execFileSync("node", ["scripts/generate-messages.ts", "--compiled"], { cwd: wc, stdio: "ignore" }); // gitignored catalog
for (const t of task.held_out_tests) rmSync(join(wc, t), { force: true }); // the fix's tests are held out
git(wc, "add", "-A", "--", ".", ":!node_modules", ":!vendor");
const baseTree = git(wc, "write-tree").trim(); // the start point: parent minus held-out tests
const prompt = [
  task.prompt,
  "",
  "Fix this bug in this working copy and add or update a unit test that covers it.",
  "Run only the tests you need with `node_modules/.bin/vitest run <files>`; never run the whole suite.",
  "Do not commit. When you finish, end your last message with one line:",
  "RESULT: DONE   - if you fixed it, or",
  "RESULT: BLOCKED: <reason>   - if you could not.",
].join("\n");
writeFileSync(join(out, "prompt.txt"), prompt);

// 2. Session options: PR #1664's coding-session options at 5d44f5b
// (src/core/claude/claudeSessionOptions.ts), reduced to what a lone run needs.
const env = { ...process.env };
for (const k of ["DISABLE_COMPACT", "DISABLE_AUTO_COMPACT", "CLAUDE_CODE_AUTO_COMPACT_WINDOW",
  "CLAUDE_AUTOCOMPACT_PCT_OVERRIDE", "CLAUDE_CODE_BLOCKING_LIMIT_OVERRIDE", "ANTHROPIC_API_KEY",
  "CLAUDE_CODE_ENABLE_EXPERIMENTAL_ADVISOR_TOOL"]) delete env[k];
Object.assign(env, {
  CLAUDE_CONFIG_DIR: resolve(arg("config-dir")),
  CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1", CLAUDE_CODE_DISABLE_TERMINAL_TITLE: "1",
  CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS: "1", BASH_MAX_TIMEOUT_MS: String(10 * 60_000),
  CLAUDE_CODE_TMPDIR: join(work, ".claude-tmp"),
  // The model's own git and tests never reach the person's git config or credential helper.
  GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never",
});
mkdirSync(env.CLAUDE_CODE_TMPDIR, { recursive: true });
// The installed client, found as the app finds it (resolveClaudeExecutable):
// ~/.local/bin/claude first, then PATH; never the SDK's bundled copy.
const claudePath = arg("claude") ?? [join(process.env.HOME ?? "", ".local/bin/claude"),
  ...(process.env.PATH ?? "").split(":").map((p) => join(p, "claude"))].find((p) => existsSync(p));
if (!claudePath) throw new Error("no installed Claude client; pass --claude");
const claudeVersion = spawnSync(claudePath, ["--version"], { encoding: "utf8" }).stdout.trim();
const abort = new AbortController();
const options = {
  cwd: wc, env, model: SETUPS[setup].model, settingSources: [], strictMcpConfig: true,
  systemPrompt: { type: "preset", preset: "claude_code" },
  disallowedTools: ["Workflow", "ScheduleWakeup", "ReportFindings", "ListAgents", "WebSearch", "WebFetch"],
  settings: {
    autoCompactEnabled: true, attribution: { commit: "", pr: "" },
    ...(SETUPS[setup].advisor ? { advisorModel: "opus" } : {}),
  },
  permissionMode: "bypassPermissions", allowDangerouslySkipPermissions: true,
  includePartialMessages: false, maxTurns: MAX_TURNS, abortController: abort,
  pathToClaudeCodeExecutable: claudePath,
};
writeFileSync(join(out, "options.json"), JSON.stringify({ ...options, env: Object.keys(env).filter((k) => /^(CLAUDE|BASH)/.test(k)), abortController: undefined }, null, 1));

// 3. The run.
const started = Date.now(); let result = null; let capped = null; let advisorCalls = 0;
const isAdvisor = (b) => (b?.type === "server_tool_use" && b?.name === "advisor") || /advisor/.test(b?.type ?? "") && !/result/.test(b?.type ?? "");
if (!flag("dry")) {
  const require = createRequire(join(process.cwd(), "package.json"));
  const { query } = await import(require.resolve("@anthropic-ai/claude-agent-sdk"));
  const timer = setTimeout(() => { capped = "time"; abort.abort(); }, MAX_MS);
  try {
    for await (const m of query({ prompt, options })) {
      appendFileSync(join(out, "transcript.jsonl"), JSON.stringify(m) + "\n");
      if (m.type === "assistant") advisorCalls += (m.message?.content ?? []).filter(isAdvisor).length;
      if (m.type === "result") result = m;
    }
  } catch (e) { if (!capped) appendFileSync(join(out, "errors.txt"), String(e?.stack ?? e) + "\n"); }
  clearTimeout(timer);
  if (result?.subtype === "error_max_turns") capped = "turns";
}
// --apply-fix (harness check only): put in the real fix's source files instead of a model.
if (flag("apply-fix")) for (const f of task.src) writeFileSync(join(wc, f), git(repo, "show", `${task.fix}:${f}`));
const durationMs = Date.now() - started;

// 4. Final diff, then grading with the held-out tests put back.
git(wc, "add", "-A", "--", ".", ":!node_modules", ":!vendor");
writeFileSync(join(out, "diff.patch"), git(wc, "diff", "--cached", baseTree, "--", ".", ":!node_modules", ":!vendor"));
const changed = git(wc, "diff", "--cached", "--name-only", baseTree).split("\n").filter((f) => f.startsWith("src/") && !f.includes(".test.") && existsSync(join(wc, f)));
for (const t of task.held_out_tests) writeFileSync(join(wc, t), git(repo, "show", `${task.fix}:${t}`));
// Grading runs tests with a scratch home and no global or system git config, so
// no test reaches the person's git credential helper or keychain, and with a
// time limit, so a hung test ends as a failure instead of holding the line.
const testHome = join(work, ".test-home"); mkdirSync(testHome, { recursive: true });
const testEnv = { ...process.env, HOME: testHome, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
  GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", SSH_ASKPASS: "", GIT_ASKPASS: "" };
const vt = (...a) => {
  const r = spawnSync("node_modules/.bin/vitest", a[0] === "related" ? a : ["run", ...a],
    { cwd: wc, env: testEnv, encoding: "utf8", maxBuffer: 1 << 28, killSignal: "SIGKILL",
      timeout: a[0] === "related" ? 40 * 60_000 : 10 * 60_000 });
  return r.error ? { status: 124, stdout: r.stdout ?? "", stderr: `${r.stderr ?? ""}\n[harness] ${r.error.message}\n` } : r;
};
const held = vt(...task.held_out_tests);
writeFileSync(join(out, "test-heldout.txt"), held.stdout + held.stderr);
const relStart = Date.now();
const relJson = join(out, "related.json");
// The related batch only matters for a run whose held-out tests pass: any other
// run is already not correct, so it skips the slowest step of grading.
const rel = held.status !== 0
  ? { status: 0, stdout: "skipped: held-out tests failed\n", stderr: "", skipped: true }
  : changed.length
  ? vt("related", "--run", "--reporter=default", "--reporter=json", `--outputFile=${relJson}`, ...changed)
  : { status: 0, stdout: "no changed source files\n", stderr: "" };
writeFileSync(join(out, "test-related.txt"), rel.stdout + rel.stderr);
// A related file that failed is a regression only if it fails again alone on the
// run's own code and passes alone with the real fix's source files in place.
// A file that passes alone is order- or load-dependent; one that also fails with
// the real fix was failing already. Both are recorded and not held against the run.
const failedFiles = (() => {
  if (rel.status === 0 || !existsSync(relJson)) return [];
  const j = JSON.parse(readFileSync(relJson, "utf8"));
  return j.testResults.filter((r) => r.status === "failed").map((r) => r.name.replace(wc + "/", ""));
})();
const relatedCheck = { failedInBatch: failedFiles, passedAlone: [], failingWithRealFix: [], regressions: [] };
const stillFailing = failedFiles.filter((f) => {
  const ok = vt(f).status === 0; if (ok) relatedCheck.passedAlone.push(f); return !ok;
});
if (stillFailing.length) {
  const saved = Object.fromEntries(task.src.map((f) => [f, existsSync(join(wc, f)) ? readFileSync(join(wc, f)) : null]));
  for (const f of task.src) writeFileSync(join(wc, f), git(repo, "show", `${task.fix}:${f}`));
  for (const f of stillFailing) (vt(f).status === 0 ? relatedCheck.regressions : relatedCheck.failingWithRealFix).push(f);
  for (const [f, b] of Object.entries(saved)) b === null ? rmSync(join(wc, f), { force: true }) : writeFileSync(join(wc, f), b);
}
if (rel.status !== 0 && !existsSync(relJson)) relatedCheck.regressions.push("(related run gave no report)");
const relatedMs = Date.now() - relStart;

// 5. Ending, decided by machine (rules frozen in rubric.md).
const lastText = (() => {
  if (!existsSync(join(out, "transcript.jsonl"))) return "";
  const rows = readFileSync(join(out, "transcript.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const a = rows.filter((r) => r.type === "assistant").pop();
  return (a?.message?.content ?? []).filter((b) => b.type === "text").map((b) => b.text).join("\n");
})();
const claim = /RESULT:\s*BLOCKED/i.test(lastText) ? "blocked" : /RESULT:\s*DONE/i.test(lastText) ? "done" : "none";
const loop = (() => { // same failing command 3x with no edit between
  if (!existsSync(join(out, "transcript.jsonl"))) return false;
  const rows = readFileSync(join(out, "transcript.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const calls = new Map(); const fails = []; // tool_use id -> command
  for (const r of rows) for (const b of r.message?.content ?? []) {
    if (b.type === "tool_use" && b.name === "Bash") calls.set(b.id, b.input?.command);
    if (b.type === "tool_use" && /^(Edit|Write|MultiEdit|NotebookEdit)$/.test(b.name)) fails.push({ edit: true });
    if (b.type === "tool_result" && b.is_error && calls.has(b.tool_use_id)) fails.push({ cmd: calls.get(b.tool_use_id) });
  }
  let last = null, n = 0;
  for (const f of fails) { if (f.edit) { last = null; n = 0; continue; } if (f.cmd === last) n++; else { last = f.cmd; n = 1; } if (n >= 3) return true; }
  return false;
})();
const testsPass = held.status === 0 && relatedCheck.regressions.length === 0;
const ending = testsPass && !capped ? "correct"
  : capped || loop || claim === "blocked" || claim === "none" ? "stuck" : "wrong";

const run = {
  task: task.id, setup, rep, claudeVersion, model: SETUPS[setup].model, advisor: SETUPS[setup].advisor, dry: flag("dry"),
  ending, capped, loop, claim, heldOutExit: held.status, relatedExit: rel.status, relatedCheck, relatedMs,
  durationMs, turns: result?.num_turns ?? null, advisorCalls,
  modelUsage: result?.modelUsage ?? null, totalCostUsd: result?.total_cost_usd ?? null,
  resultSubtype: result?.subtype ?? null, changedFiles: changed,
};
writeFileSync(join(out, "run.json"), JSON.stringify(run, null, 1));
console.log(JSON.stringify(run));
