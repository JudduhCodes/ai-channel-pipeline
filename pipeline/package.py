"""Step 6: everything the upload needs, in runs/<folder>/upload/.

    python -m pipeline package runs/<folder>

Writes title options, a description (hook, chapters, how the test was run, sources, AI-voice note),
tags, exact captions (captions-en.srt), and three thumbnails to pick from or A/B test.
Run it after the visuals step, because the chapter times come from video/scenes.json.
"""

from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path

from pydantic import BaseModel

from . import config, llm
from .llm import _say
from .visuals import VIDEO_PROJECT, _ensure_node_modules, remotion_cmd

LIMIT = 5000  # YouTube's description limit, in characters
DISCLOSURE = ("The narrator's voice is AI-generated. The research, writing and testing are checked by a person. "
              "Nothing in this video is career, financial or legal advice.")


class ThumbNumber(BaseModel):
    lines: list[str]
    value: str
    label: str
    tag: str


class Item(BaseModel):
    text: str
    gone: bool


class ThumbList(BaseModel):
    lines: list[str]
    items: list[Item]
    tag: str


class ThumbStack(BaseModel):
    lines: list[str]
    rungs: list[str]


class Pack(BaseModel):
    titles: list[str]
    hook: str
    summary: str
    test_note: str
    tags: list[str]
    hashtags: list[str]
    thumb_number: ThumbNumber
    thumb_list: ThumbList
    thumb_stack: ThumbStack


def _clock(seconds: float) -> str:
    s = int(seconds)
    return f"{s // 3600}:{s % 3600 // 60:02d}:{s % 60:02d}" if s >= 3600 else f"{s // 60}:{s % 60:02d}"


def _srt_time(seconds: float) -> str:
    ms = int(round(seconds * 1000))
    h, ms = divmod(ms, 3_600_000)
    m, ms = divmod(ms, 60_000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def chapters(scenes: dict) -> str:
    intro = float(scenes.get("intro", 0) or 0)
    rows = []
    for i, c in enumerate(scenes["chapters"]):
        rows.append(f"{'0:00' if i == 0 else _clock(c['start'] + intro)} {c['title']}")
    return "\n".join(rows)


def captions_srt(scenes: dict) -> str:
    intro = float(scenes.get("intro", 0) or 0)
    blocks = [f"{i}\n{_srt_time(c['start'] + intro)} --> {_srt_time(c['end'] + intro)}\n{c['text']}\n"
              for i, c in enumerate(scenes["captions"], 1)]
    return "\n".join(blocks)


def sources(script: str) -> list[str]:
    part = re.split(r"^##\s+Sources used", script, flags=re.M | re.I)
    return [l.strip()[2:] for l in part[1].splitlines() if l.strip().startswith("- ")] if len(part) > 1 else []


def description(pack: Pack, chap: str, srcs: list[str], music: list[str] | None = None) -> tuple[str, str]:
    """The description, and a pinned comment holding any sources that didn't fit.
    Music credits always stay in the description itself: the licence requires it there."""
    head = f"{pack.hook}\n\n{pack.summary}\n\nCHAPTERS\n{chap}\n"
    if pack.test_note.strip():
        head += f"\nABOUT THE TEST\n{pack.test_note.strip()}\n"
    tail = f"\n\n{DISCLOSURE}\n\n{' '.join(pack.hashtags[:3])}"
    if music:
        tail = "\n\nMUSIC\n" + "\n".join(music) + tail
    listed, rest = [], list(srcs)
    note = "\n(More sources in the pinned comment.)"
    while rest:
        trial = head + "\nSOURCES\n" + "\n".join("- " + s for s in listed + rest[:1]) + note + tail
        if len(trial) > LIMIT:
            break
        listed.append(rest.pop(0))
    body = head + ("\nSOURCES\n" + "\n".join("- " + s for s in listed) if listed else "") + (note if rest else "") + tail
    pinned = ("Sources, continued:\n" + "\n".join("- " + s for s in rest)) if rest else ""
    return body, pinned


def _digits(s: str) -> str:
    return re.sub(r"[^0-9.]", "", s)


def _thumbs(pack: Pack, research: str, out: Path, browser: str) -> list[Path]:
    ideas = [
        ("list", {"variant": "list", "lines": pack.thumb_list.lines, "tag": pack.thumb_list.tag,
                  "items": [i.model_dump() for i in pack.thumb_list.items[:6]]}),
        ("number", {"variant": "number", "lines": pack.thumb_number.lines, "value": pack.thumb_number.value,
                    "label": pack.thumb_number.label, "tag": pack.thumb_number.tag}),
        ("ladder", {"variant": "ladder", "lines": pack.thumb_stack.lines, "rungs": pack.thumb_stack.rungs[:5]}),
    ]
    num = _digits(pack.thumb_number.value).strip(".")
    if num and num not in research:
        _say(f"  Skipped the number thumbnail: {pack.thumb_number.value} isn't in research.md.")
        ideas = [x for x in ideas if x[0] != "number"]
    _ensure_node_modules()
    made = []
    for n, (name, props) in enumerate(ideas, 1):
        path = out / f"thumbnail-{n}-{name}.png"
        props_file = out / f".thumb-{name}.json"
        props_file.write_text(json.dumps(props), encoding="utf-8")
        cmd = [*remotion_cmd(), "still", "src/index.ts", "Thumbnail", str(path.resolve()), f"--props={props_file.resolve()}"]
        if browser:
            cmd.append(f"--browser-executable={browser}")
        subprocess.run(cmd, cwd=VIDEO_PROJECT, check=True, capture_output=True)
        props_file.unlink()
        made.append(path)
    return made


def package(run: Path, browser: str = "", thumbs: bool = True) -> Path:
    scenes_file = run / "video" / "scenes.json"
    if not scenes_file.exists():
        raise SystemExit(f"Run the visuals step first: python -m pipeline visuals {run}")
    scenes = json.loads(scenes_file.read_text(encoding="utf-8"))
    script = (run / "script.md").read_text(encoding="utf-8")
    research = (run / "research.md").read_text(encoding="utf-8")
    out = run / "upload"
    out.mkdir(exist_ok=True)

    _say("Writing the title options, description and thumbnail ideas...")
    user = f"Working title: {scenes.get('title', '')}\n\nScript:\n\n{script}\n\nResearch pack:\n\n{research}"
    pack = llm.extract(Pack, config.prompt("package"), user, effort="medium")

    chap = chapters(scenes)
    music_file = run / "video" / "music.json"
    music = [m["credit"] for m in json.loads(music_file.read_text(encoding="utf-8")) if m.get("credit")] if music_file.exists() else []
    body, pinned = description(pack, chap, sources(script), list(dict.fromkeys(music)))
    (out / "titles.txt").write_text("\n".join(pack.titles) + "\n", encoding="utf-8")
    (out / "description.txt").write_text(body, encoding="utf-8")
    if pinned:
        (out / "pinned-comment.txt").write_text(pinned, encoding="utf-8")
    (out / "tags.txt").write_text(", ".join(pack.tags) + "\n", encoding="utf-8")
    (out / "captions-en.srt").write_text(captions_srt(scenes), encoding="utf-8")
    (out / "pack.json").write_text(pack.model_dump_json(indent=2), encoding="utf-8")
    _say(f"  Description: {len(body)} of {LIMIT} characters" + (", extra sources in pinned-comment.txt" if pinned else ""))

    if thumbs:
        _say("Drawing the thumbnails...")
        for p in _thumbs(pack, research, out, browser):
            _say(f"  {p.name}")
    return out
