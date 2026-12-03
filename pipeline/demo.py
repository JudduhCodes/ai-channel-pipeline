"""Step 4b: run the script's [DEMO] tests for real, so the video can replay them.

    python -m pipeline demo runs/<folder>            # plan the test, run it, and score it
    python -m pipeline demo runs/<folder> --replan   # throw away the plan and design a new test

For each [DEMO] line in script.md, Claude designs a small test (tasks with checklists).
The AI under test then gets each task once, with no help, and we record its answer, how
long it took and what it cost. A separate check marks the checklist, and an AI reviewer
playing an experienced professional decides "would I send this as-is?" (add --ask to give
that verdict yourself). Running it again reuses saved answers. The visuals step turns the results into an
on-screen replay. Everything is saved in runs/<folder>/demo/ (demo-1.json and demo-1.md).
"""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Literal, Optional

from pydantic import BaseModel

from . import config, llm
from .llm import _say
from .voice import parse_script


class DemoTask(BaseModel):
    label: str
    human_minutes: int
    version: Literal["clean", "messy"]
    prompt: str
    checklist: list[str]


class DemoPlan(BaseModel):
    title: str
    job: str
    tasks: list[DemoTask]


class Check(BaseModel):
    item: str
    passed: bool
    note: str


class Checks(BaseModel):
    checks: list[Check]


class Verdict(BaseModel):
    send: bool
    reason: str


WORKER = ("You are an AI assistant at work. Complete the task you are given as well as you can, "
          "in one reply, with no follow-up questions unless the task truly can't be done without one.")

JUDGE = """You check one piece of work against a checklist. For each checklist item, decide strictly
whether the work meets it, judging only from the text of the work. Give a one-line reason.
Keep the checklist items in order and word them exactly as given.

Task given:
{prompt}

Checklist:
{checklist}"""


REVIEW = """You are an experienced {job} reviewing a draft before it goes out under your name.
Decide whether you would send it exactly as it is, with no edits. Be strict, as a careful professional
would: a wrong figure, a missed conflict, an unjustified assumption, a decision made that should have
been escalated, or anything you'd have to fix first means no. Give a one-sentence reason a viewer
would understand.

The task the draft answers:
{prompt}"""


def demo_requests(run: Path) -> list[str]:
    script = (run / "script.md").read_text(encoding="utf-8")
    return [m["body"] for c in parse_script(script) for m in c["markers"] if m["kind"] == "DEMO"]


def tested_model() -> str:
    return llm.model_for("demo")


def _plan(run: Path, n: int, request: str) -> DemoPlan:
    research = (run / "research.md").read_text(encoding="utf-8")
    system = config.prompt("demo").replace("{demo}", request).replace("{research}", research)
    _say(f"  Designing test {n}...")
    # 20k is the most a non-streamed call allows; medium effort leaves room for the task prompts.
    return llm.extract(DemoPlan, system, "Design the test plan.", effort="medium", max_tokens=20000)


def _ask(question: str) -> Optional[bool]:
    answer = input(question).strip().lower()
    return True if answer.startswith("y") else False if answer.startswith("n") else None


def _write_md(path: Path, data: dict) -> None:
    lines = [f"# {data['title']}", "", f"Job: {data['job']}. Tested model: {data.get('model', '')}.", ""]
    for i, t in enumerate(data["tasks"], 1):
        lines += [f"## {i}. {t['label']} ({t['version']}, about {t['human_minutes']} min for a person)", "",
                  "**Prompt given to the AI:**", "", t["prompt"], ""]
        if "output" in t:
            send = {True: "yes", False: "no", None: "not answered"}[t.get("send")]
            lines += [f"**AI's answer** ({t['seconds']:.0f} s, ${t['cost']:.3f}):", "", t["output"], "",
                      "**Checklist:**", ""]
            lines += [f"- {'PASS' if c['passed'] else 'FAIL'}: {c['item']} ({c['note']})" for c in t["checks"]]
            by = t.get("verdict_by", "")
            lines += ["", f"**Would you send it as-is?** {send}" + (f" ({by}: {t.get('reason', '')})" if by else ""), ""]
    path.write_text("\n".join(lines), encoding="utf-8")


def _review(job: str, t: dict) -> dict:
    """An independent AI reviewer's call: would a professional send this as-is?"""
    v = llm.extract(Verdict, REVIEW.format(job=job, prompt=t["prompt"]), f"The draft:\n\n{t['output']}",
                    effort="medium")
    return {"send": v.send, "reason": v.reason, "verdict_by": "AI reviewer"}


def run_demos(run: Path, replan: bool = False, yes: bool = False, ask: bool = False) -> list[Path]:
    """Plan, run and score each [DEMO] test. Verdicts come from an AI reviewer unless ask=True."""
    requests = demo_requests(run)
    if not requests:
        raise SystemExit("script.md has no [DEMO] lines, so there's nothing to test.")
    folder = run / "demo"
    folder.mkdir(exist_ok=True)
    model = tested_model()
    outputs = []
    for n, request in enumerate(requests, 1):
        path = folder / f"demo-{n}.json"
        md = folder / f"demo-{n}.md"
        data = json.loads(path.read_text(encoding="utf-8")) if path.exists() and not replan else None
        if data is None or data.get("request") != request:
            plan = _plan(run, n, request)
            data = {"request": request, **plan.model_dump()}
            path.write_text(json.dumps(data, indent=2), encoding="utf-8")
            _write_md(md, data)

        _say(f"\nTest {n}: {data['title']} ({data['job']})")
        for i, t in enumerate(data["tasks"], 1):
            _say(f"  {i}. [{t['version']}] {t['label']} (about {t['human_minutes']} min for a person)")
        todo = [t for t in data["tasks"] if "output" not in t]
        if todo:
            _say(f"  The full prompts are in {md}")
            if not yes and _ask(f"Run these {len(todo)} tasks on {model} now? Type y and press Enter: ") is not True:
                _say("  Skipped. Edit the tasks in demo-N.json if you like, then run this again.")
                continue
            data["model"] = model
            for i, t in enumerate(todo, 1):
                _say(f"  Running task {i} of {len(todo)}: {t['label']}")
                before = llm.spend.dollars()
                start = time.monotonic()
                t["output"] = llm.write(WORKER, t["prompt"], effort="medium", max_tokens=8000, step="demo").strip()
                t["seconds"] = round(time.monotonic() - start, 1)
                t["cost"] = round(llm.spend.dollars() - before, 4)
                checklist = "\n".join(f"- {c}" for c in t["checklist"])
                checks = llm.extract(Checks, JUDGE.format(prompt=t["prompt"], checklist=checklist),
                                     f"The work:\n\n{t['output']}", effort="medium").checks
                t["checks"] = [c.model_dump() for c in checks]
                t["send"] = None
                path.write_text(json.dumps(data, indent=2), encoding="utf-8")
        else:
            _say("  Already run; reusing the saved answers.")

        if ask:
            _say(f"\nYour verdict. Open {md} to read each answer in full (in VS Code, Ctrl+Shift+V).")
        for i, t in enumerate(data["tasks"], 1):
            passed = sum(c["passed"] for c in t["checks"])
            line = f"  {i}. [{t['version']}] {t['label']}: checklist {passed}/{len(t['checks'])}"
            if ask:
                _say("\n" + line)
                answer = _ask("     Would you send this as-is if it were your job? y / n (Enter to keep the AI reviewer's call): ")
                if answer is not None:
                    t.update({"send": answer, "reason": "", "verdict_by": "JD"})
                    continue
            if t.get("send") is None or not t.get("verdict_by"):
                t.update(_review(data["job"], t))
            verdict = "would send" if t["send"] else "wouldn't send"
            _say(f"{line}, reviewer: {verdict} ({t.get('reason', '')})" if not ask else f"     Reviewer: {verdict}")
            path.write_text(json.dumps(data, indent=2), encoding="utf-8")
        path.write_text(json.dumps(data, indent=2), encoding="utf-8")
        _write_md(md, data)
        outputs.append(path)
    return outputs
