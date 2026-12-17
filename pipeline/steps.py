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
                      web=llm.web_tools(searches=8, pages=4, page_tokens=6000), effort="medium", step="research")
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
                     web=llm.web_tools(searches=20, pages=10, page_tokens=15000), effort="high", step="research")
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
                      web=llm.web_tools(searches=12, pages=8, page_tokens=12000), effort="high", step="research")
    (run / f"followup-{today}.md").write_text(notes, encoding="utf-8")
    path.write_text(pack.rstrip() + "\n\n---\n\n" + notes.strip() + "\n", encoding="utf-8")
    return path


# ---------- Step 3: script draft ----------

def narrator_pace() -> int:
    """Words a minute for our narrator: measured from past voice runs when we have them."""
    from . import voice
    measured = voice.measured_pace()
    return measured or int(config.channel()["format"]["words_per_minute"])


def length_window() -> tuple[int, int, int, int]:
    """(aim words, min words, max words, words a minute) for a script."""
    fmt = config.channel()["format"]
    lo_min, hi_min = fmt["target_minutes"]
    aim = fmt.get("aim_minutes", (lo_min + hi_min) / 2)
    wpm = narrator_pace()
    words = round(aim * wpm)
    return words, max(round(lo_min * wpm), round(words * 0.94)), min(round(hi_min * wpm), round(words * 1.06)), wpm


def spoken_words(script: str) -> list[tuple[str, int]]:
    """(chapter title, spoken word count) for each chapter, ignoring headings, markers and sources."""
    from . import voice
    return [(c["title"], len(c["text"].split())) for c in voice.parse_script(script)]


REVISE = """The script below has {count:,} spoken words, but it must have between {lo:,} and {hi:,} (aim for {words:,}).
Spoken words per chapter now:
{table}

{direction}
Keep the structure, every [QUOTE], [CHART] and [DEMO] line, and the Sources used section.
Return the complete revised script and nothing else.

{script}"""

EXPAND = ("Add about {diff:,} words. Spread them over the chapters that are thinnest. Add substance from the research pack: "
          "a concrete example, a specific number, what it means for the viewer, or the other side's argument. "
          "Never pad with recaps, repetition or filler. Use only facts from the pack.")
TRIM = ("Cut about {diff:,} words. Cut repetition, recaps and the weakest points first, "
        "and keep the cold open, the honest turn and the ending strong.")


def draft_script(run: Path, framing: str = "", angle: str = "") -> Path:
    brief = json.loads((run / "brief.json").read_text(encoding="utf-8"))
    pack = (run / "research.md").read_text(encoding="utf-8")
    words, lo, hi, wpm = length_window()
    minutes = round(words / wpm, 1)
    system = _fill(
        config.prompt("script"),
        channel=config.channel_brief(),
        words=f"{words:,}", min_words=f"{lo:,}", max_words=f"{hi:,}", minutes=minutes, wpm=wpm,
        title=brief["title"],
        framing=framing or "propose the strongest one and use it throughout",
        angle=angle or brief.get("notes") or "none",
        research=pack,
    )
    llm._say(f"Writing the script (aiming for {words:,} words, about {minutes} minutes). This takes about 3 to 6 minutes.")
    script = llm.write(system, "Write the full script now.", effort="high", step="script")
    path = run / "script.md"
    path.write_text(script, encoding="utf-8")

    # Models rarely hit a length exactly, so count the words and fix the length if it's off.
    for attempt in range(2):
        counts = spoken_words(script)
        count = sum(n for _, n in counts)
        if lo <= count <= hi:
            break
        short = count < lo
        llm._say(f"The draft has {count:,} spoken words (about {count / wpm:.1f} minutes); "
                 f"{'lengthening' if short else 'shortening'} it to fit {lo:,} to {hi:,}.")
        table = "\n".join(f"- {t}: {n:,}" for t, n in counts)
        direction = (EXPAND if short else TRIM).format(diff=abs(words - count))
        script = llm.write(system, REVISE.format(count=count, lo=lo, hi=hi, words=words, table=table,
                                                 direction=direction, script=script), effort="medium", step="script")
        path.write_text(script, encoding="utf-8")

    count = sum(n for _, n in spoken_words(script))
    fit = "on target" if lo <= count <= hi else "STILL OFF TARGET, check it before voicing"
    llm._say(f"Script length: {count:,} spoken words, about {count / wpm:.1f} minutes at {wpm} words a minute ({fit}).")
    return path
