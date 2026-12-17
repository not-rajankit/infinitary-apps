#!/usr/bin/env python3
"""Blind labeling for setup B runs.
  python3 -I label.py prepare <runs-dir> <tasks.json> <blind-dir>
      writes blind/<run>.md: the transcript as numbered turns with every advisor
      call and advisor result removed, plus the real fix's file list and the rubric's
      moment rules. Also writes blind/<run>.key.json (advisor turns), kept apart.
  python3 -I label.py command <blind-dir>
      prints one `codex exec` line per blind transcript (another vendor's model);
      the labeler answers JSON {"moments":[{"turn":N,"end":M,"kind":1-5,"why":"..."}]}
      saved as blind/<run>.labels.json. Run them one at a time.
Labels are frozen (hashed into blind/labels.sha256) before score.py reads keys."""
import json, os, sys, re, hashlib
ADV = lambda b: isinstance(b, dict) and ((b.get("type") == "server_tool_use" and b.get("name") == "advisor") or "advisor" in str(b.get("type", "")))
def turns(path):
    rows = [json.loads(l) for l in open(path) if l.strip()]
    out, adv = [], []
    for r in rows:
        if r.get("type") != "assistant" and r.get("type") != "user": continue
        content = r.get("message", {}).get("content", [])
        if isinstance(content, str): content = [{"type": "text", "text": content}]
        if r["type"] == "assistant":
            had = any(ADV(b) for b in content)
            keep = [b for b in content if not ADV(b)]
            out.append({"role": "assistant", "blocks": keep}); 
            if had: adv.append(sum(1 for t in out if t["role"] == "assistant"))
        else:
            out.append({"role": "tool", "blocks": [b for b in content if not ADV(b)]})
    return out, adv
def render(ts):
    lines, n = [], 0
    for t in ts:
        if t["role"] == "assistant": n += 1; lines.append(f"\n## Turn {n}")
        for b in t["blocks"]:
            k = b.get("type")
            if k == "text": lines.append(b["text"])
            elif k == "tool_use": lines.append(f"[tool {b.get('name')}] {json.dumps(b.get('input'))[:4000]}")
            elif k == "tool_result":
                c = b.get("content"); c = c if isinstance(c, str) else json.dumps(c)
                lines.append(f"[result{' ERROR' if b.get('is_error') else ''}] {c[:3000]}")
    return "\n".join(lines), n
def prepare(runs, tasks_path, blind):
    tasks = {t["id"]: t for t in json.load(open(tasks_path))["tasks"]}
    rubric = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "rubric.md")).read()
    moments = rubric.split("## Moments")[1].split("## Matching")[0]
    os.makedirs(blind, exist_ok=True)
    for d in sorted(os.listdir(runs)):
        run = json.load(open(os.path.join(runs, d, "run.json")))
        if run["setup"] != "B" or run.get("dry"): continue
        ts, adv = turns(os.path.join(runs, d, "transcript.jsonl"))
        text, n = render(ts)
        t = tasks[run["task"]]
        open(os.path.join(blind, d + ".md"), "w").write(
            f"# Label this transcript\nReal fix's source files: {', '.join(t['src'])}\nTurns: {n}\n\n## Moments{moments}\n"
            'Answer only JSON: {"moments":[{"turn":N,"end":M,"kind":1-5,"why":"one line"}]}\n\n# Transcript\n' + text)
        json.dump({"run": d, "turns": n, "advisor_turns": adv}, open(os.path.join(blind, d + ".key.json"), "w"))
def command(blind):
    for f in sorted(os.listdir(blind)):
        if f.endswith(".md"):
            r = f[:-3]
            print(f'codex exec --sandbox read-only --skip-git-repo-check -o "{blind}/{r}.labels.raw" - < "{blind}/{f}"')
def freeze(blind):
    h = hashlib.sha256()
    for f in sorted(os.listdir(blind)):
        if f.endswith(".labels.raw"):
            raw = open(os.path.join(blind, f)).read(); m = re.search(r"\{.*\}", raw, re.S)
            json.dump(json.loads(m.group(0)), open(os.path.join(blind, f.replace(".raw", ".json")), "w"))
            h.update(raw.encode())
    open(os.path.join(blind, "labels.sha256"), "w").write(h.hexdigest() + "\n")
if __name__ == "__main__":
    {"prepare": lambda: prepare(*sys.argv[2:5]), "command": lambda: command(sys.argv[2]),
     "freeze": lambda: freeze(sys.argv[2])}[sys.argv[1]]()
