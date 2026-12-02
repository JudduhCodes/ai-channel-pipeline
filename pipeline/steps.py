"""Pipeline steps 1-3: topic ideas, research pack, script draft.

Each step writes Markdown you can read and edit before running the next one.
Later steps (voice, visuals, assembly, upload) will be added in their own modules.
"""

from __future__ import annotations

import json
from datetime import date
from pathlib import Path

from pydantic import BaseModel

from . import config, llm


def _fill(template: str, **values) -> str:
    # Plain replacement, so braces inside research text can't break formatting.
    for key, value in values.items():
        template = template.replace("{" + key + "}", str(value))
    return template


# ---------- Step 1: topic ideas ----------

class Topic(BaseModel):
    title: str
    lane: str
    stakes: str
    claim: str
    framing: str
    sources: list[str]
    why_now: str


class TopicList(BaseModel):
    topics: list[Topic]


def propose_topics(count: int = 5, days: int = 14) -> Path:
    llm._say("Finding topic ideas. This takes about 3 to 8 minutes.")
    system = _fill(config.prompt("topics"), channel=config.channel_brief(), count=count, days=days)
    notes = llm.write(system, f"Today is {date.today().isoformat()}. Find and rank {count} topics.",
                      web=llm.web_tools(searches=8, pages=4, page_tokens=6000), effort="medium")
    out = config.RUNS / f"topics-{date.today().isoformat()}"
    out.mkdir(parents=True, exist_ok=True)
    (out / "topics.md").write_text(notes, encoding="utf-8")
    llm._say("  Organizing the results...")
    topics = llm.extract(
        TopicList,
        "Extract the proposed video topics, in the ranked order given, keeping URLs exactly as written.",
        notes,
    )
    (out / "topics.json").write_text(json.dumps(topics.model_dump(), indent=2), encoding="utf-8")
    return out


# ---------- Step 2: research pack ----------

def research(title: str, lane: str = "", claim: str = "", notes: str = "") -> Path:
    llm._say("Building the research pack. This takes about 5 to 10 minutes.")
    system = _fill(
        config.prompt("research"),
        channel=config.channel_brief(),
        title=title, lane=lane or "pick the best fit",
        claim=claim or "work it out from the title", notes=notes or "none",
    )
    pack = llm.write(system, f"Today is {date.today().isoformat()}. Build the research pack.",
                     web=llm.web_tools(searches=20, pages=10, page_tokens=15000), effort="high")
    run = config.new_run_dir(title)
    (run / "brief.json").write_text(json.dumps(
        {"title": title, "lane": lane, "claim": claim, "notes": notes}, indent=2), encoding="utf-8")
    (run / "research.md").write_text(pack, encoding="utf-8")
    return run


# ---------- Step 2b: follow-up on open questions ----------

def followup(run: Path, focus: str = "") -> Path:
    """Search only for the pack's open questions and append the answers to research.md."""
    llm._say("Following up on the open questions. This takes about 3 to 6 minutes.")
    brief = json.loads((run / "brief.json").read_text(encoding="utf-8"))
    path = run / "research.md"
    pack = path.read_text(encoding="utf-8")
    today = date.today().isoformat()
    system = _fill(
        config.prompt("followup"),
        channel=config.channel_brief(),
        title=brief["title"], focus=focus or "the questions that could make the video wrong",
        today=today, research=pack,
    )
    notes = llm.write(system, f"Today is {today}. Fill the gaps.",
                      web=llm.web_tools(searches=12, pages=8, page_tokens=12000), effort="high")
    (run / f"followup-{today}.md").write_text(notes, encoding="utf-8")
    path.write_text(pack.rstrip() + "\n\n---\n\n" + notes.strip() + "\n", encoding="utf-8")
    return path


# ---------- Step 3: script draft ----------

def draft_script(run: Path, framing: str = "", angle: str = "") -> Path:
    brief = json.loads((run / "brief.json").read_text(encoding="utf-8"))
    pack = (run / "research.md").read_text(encoding="utf-8")
    fmt = config.channel()["format"]
    minutes = sum(fmt["target_minutes"]) // 2
    wpm = fmt["words_per_minute"]
    system = _fill(
        config.prompt("script"),
        channel=config.channel_brief(),
        words=minutes * wpm, minutes=minutes, wpm=wpm,
        title=brief["title"],
        framing=framing or "propose the strongest one and use it throughout",
        angle=angle or brief.get("notes") or "none",
        research=pack,
    )
    llm._say("Writing the script. This takes about 3 to 6 minutes.")
    script = llm.write(system, "Write the full script now.", effort="high")
    path = run / "script.md"
    path.write_text(script, encoding="utf-8")
    return path
