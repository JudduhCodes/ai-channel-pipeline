"""Step 5: build the animated video from the script, the narration and the research pack.

    python -m pipeline visuals runs/<folder>            # full 1080p render
    python -m pipeline visuals runs/<folder> --draft    # quick half-size render to review timing
    python -m pipeline visuals runs/<folder> --plan     # write scenes.json only, no render

Graphics are drawn by the Remotion project in video/. Needs Node.js (see README).
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
from pathlib import Path
from typing import Literal, Optional

from pydantic import BaseModel

from . import broll, checks, config, llm, music
from .llm import _say
from .voice import parse_script

VIDEO_PROJECT = config.ROOT / "video"
CHAPTER_CARD = 2.5      # seconds the chapter title card stays up
GAP = 0.25              # breathing room between overlays
POST_MAX = 12.0         # a post card leaves once there's been time to read it (JD: 30s was far too long)


class Chart(BaseModel):
    kind: Literal["big_number", "bar", "comparison", "timeline", "statement"]
    title: str
    subtitle: str = ""
    labels: list[str]
    values: list[float]
    value_prefix: str = ""
    value_suffix: str = ""
    highlight: Optional[int] = None
    source: str


class Charts(BaseModel):
    charts: list[Chart]


class SceneItem(BaseModel):
    icon: str
    label: str
    note: str = ""


class StoryActor(BaseModel):
    id: str
    icon: str
    label: str = ""
    note: str = ""


class StoryStep(BaseModel):
    action: Literal["enter", "move", "merge", "split", "send", "transform", "crack", "mark", "grow", "count", "exit"]
    actors: list[str] = []
    into: list[str] = []
    to: str = ""
    badge: str = ""
    text: str = ""
    cue: str = ""


class Scene(BaseModel):
    """An explainer picture of the idea (video/src/scenes.tsx): a count grid, a row of people, a flow, icons, a stamp,
    or a story where icons act out what the narrator says (video/src/story.tsx)."""
    type: Literal["grid", "people", "flow", "icons", "stamp", "shift", "anatomy", "message", "redacted", "story"]
    title: str = ""
    caption: str = ""
    items: list[SceneItem] = []
    total: Optional[int] = None
    lit: Optional[int] = None
    highlight: Optional[int] = None
    mark: Optional[str] = None
    sep: Literal["arrow", "vs", "plus", "none"] = "none"
    source: str = ""
    actors: list[StoryActor] = []
    steps: list[StoryStep] = []
    times: list[Optional[float]] = []


class _ItemOut(BaseModel):
    icon: str
    label: str
    note: str


class _ActorOut(BaseModel):
    id: str
    icon: str
    label: str
    note: str


class _StepOut(BaseModel):
    action: str
    actors: list[str]
    into: list[str]
    to: str
    badge: str
    text: str
    cue: str


class _SceneOut(BaseModel):
    """What the model fills in: every field required and plain (no unions or defaults), because the API refuses
    structured-output schemas with many optional fields ("Schema is too complex", Dec 16 2026)."""
    type: str
    title: str
    caption: str
    items: list[_ItemOut]
    total: int
    lit: int
    highlight: int
    mark: str
    sep: str
    source: str
    actors: list[_ActorOut]
    steps: list[_StepOut]


class SceneSet(BaseModel):
    scenes: list[_SceneOut]


_SCENE_TYPES = {"grid", "people", "flow", "icons", "stamp", "shift", "anatomy", "message", "redacted", "story"}
_ACTIONS = {"enter", "move", "merge", "split", "send", "transform", "crack", "mark", "grow", "count", "exit"}


def _scene_from(o: _SceneOut) -> Scene:
    return Scene(
        type=o.type if o.type in _SCENE_TYPES else "icons",
        title=o.title, caption=o.caption,
        items=[SceneItem(**i.model_dump()) for i in o.items],
        total=o.total if o.total > 0 else None, lit=o.lit if o.lit >= 0 and o.total > 0 else None,
        highlight=o.highlight if o.highlight >= 0 else None, mark=o.mark or None,
        sep=o.sep if o.sep in ("arrow", "vs", "plus", "none") else "none", source=o.source,
        actors=[StoryActor(**a.model_dump()) for a in o.actors],
        steps=[StoryStep(**st.model_dump()) for st in o.steps if st.action in _ACTIONS],
    )


SCENE_SECONDS = {"grid": 6.0, "people": 5.5, "flow": 6.5, "icons": 5.5, "stamp": 3.2,
                 "shift": 5.0, "anatomy": 6.5, "message": 5.5, "redacted": 5.0, "story": 8.0}
STORY_MIN, STORY_MAX, STORY_TAIL = 5.0, 20.0, 2.5  # a story ends 2.5 s after its last step lands


def _icon_names() -> list[str]:
    src = (VIDEO_PROJECT / "src" / "icons.ts").read_text(encoding="utf-8")
    return re.findall(r'^  "([a-z0-9-]+)":', src, flags=re.M)


SCENE_BATCH = 20


def _build_scenes(run: Path, requests: list[str], research: str) -> list[Scene]:
    """Turn [SCENE: ...] descriptions into scene specs, reusing last time's if the requests haven't changed."""
    cache = run / "video" / "scene-specs.json"
    if cache.exists():
        data = json.loads(cache.read_text(encoding="utf-8"))
        if data.get("requests") == requests:
            _say("    (reusing the scenes built last time; delete video/scene-specs.json to rebuild them)")
            return [Scene(**s) for s in data["scenes"]]
    icons = _icon_names()
    system = (config.prompt("scenes").replace("{icons}", ", ".join(icons)).replace("{research}", research))
    scenes: list[Scene] = []
    for k in range(0, len(requests), SCENE_BATCH):  # 60-90 scenes a video: build them in batches so none get cut off
        part = requests[k:k + SCENE_BATCH]
        request = "\n".join(f"{i + 1}. {r}" for i, r in enumerate(part))
        got = [_scene_from(o) for o in llm.extract(SceneSet, system, f"Scene requests:\n{request}").scenes]
        scenes += (got + [Scene(type="stamp", title=r[:24]) for r in part[len(got):]])[:len(part)]
    for s in scenes:  # an icon we don't have would draw as a question mark
        for it in s.items:
            if it.icon not in icons:
                it.icon = "question"
        if s.mark and s.mark not in icons:
            s.mark = "warning"
        for a in s.actors:
            if a.icon not in icons:
                a.icon = "question"
        ids = {a.id for a in s.actors}
        for st in s.steps:
            if st.badge and st.badge not in icons:
                st.badge = "warning" if st.action == "mark" else "file"
            st.actors = [x for x in st.actors if x in ids]
            st.into = [x for x in st.into if x in ids]
        if s.type == "story" and (not s.actors or not s.steps):
            s.type, s.items = "icons", [SceneItem(icon=a.icon, label=a.label) for a in s.actors[:4]] or s.items
    (run / "video").mkdir(exist_ok=True)
    cache.write_text(json.dumps({"requests": requests, "scenes": [s.model_dump() for s in scenes]}, indent=2), encoding="utf-8")
    return scenes


# ---------- timing ----------

MAX_WORDS = 16       # most words in one caption (two lines)
MIN_CAPTION = 1.4    # seconds; shorter captions merge with a neighbour
MIN_WORDS = 3        # fewer words than this merge with a neighbour


def _ends_sentence(word: str, nxt: str | None) -> bool:
    """A sentence ends here, unless the dot belongs to an initialism like A.I. or U.S. mid-sentence."""
    if not re.search(r'[.!?]["”’)]*$', word):
        return False
    if re.fullmatch(r'["“(]?(?:[A-Za-z]\.){2,}["”’)]*', word):
        return nxt is None or nxt[:1].isupper() or nxt[:1] in "\"“"
    return True


def _split(sentence: list[list]) -> list[list[list]]:
    """Split a long sentence into even parts, preferring to break after a comma, never leaving one word alone."""
    n = -(-len(sentence) // MAX_WORDS)
    if n <= 1:
        return [sentence]
    parts, rest = [], sentence
    for k in range(n, 1, -1):
        target = round(len(rest) / k)
        lo, hi = max(MIN_WORDS, target - 3), min(len(rest) - MIN_WORDS, target + 3)
        cut = target
        for c in sorted(range(lo, hi + 1), key=lambda c: abs(c - target)):
            if re.search(r'[,;:—]$', rest[c - 1][0]):
                cut = c
                break
        parts.append(rest[:cut])
        rest = rest[cut:]
    parts.append(rest)
    return parts


def _sentences(words: list[list], end: float | None = None) -> list[list[list]]:
    """Group [word, time] pairs into on-screen captions: a sentence, or even parts of a long one.
    Captions that would flash by (under MIN_CAPTION seconds or under MIN_WORDS words) join a neighbour."""
    words = [w for w in words if re.search(r"[A-Za-z0-9]", w[0])]  # drop "---" and other non-words
    groups, current = [], []
    for i, w in enumerate(words):
        current.append(w)
        nxt = words[i + 1][0] if i + 1 < len(words) else None
        if _ends_sentence(w[0], nxt):
            groups.extend(_split(current))
            current = []
    if current:
        groups.extend(_split(current))

    def length(i: int) -> float:
        stop = groups[i + 1][0][1] if i + 1 < len(groups) else (end if end is not None else groups[i][-1][1] + 1.0)
        return stop - groups[i][0][1]

    i = 0
    while i < len(groups):
        g = groups[i]
        if len(groups) > 1 and (len(g) < MIN_WORDS or length(i) < MIN_CAPTION):
            nxt_ok = i + 1 < len(groups) and len(g) + len(groups[i + 1]) <= MAX_WORDS + 2
            prev_ok = i > 0 and len(g) + len(groups[i - 1]) <= MAX_WORDS + 2
            if nxt_ok and (not prev_ok or len(groups[i + 1]) <= len(groups[i - 1])):
                groups[i:i + 2] = [g + groups[i + 1]]
                continue
            if prev_ok:
                groups[i - 1:i + 1] = [groups[i - 1] + g]
                i -= 1
                continue
        i += 1
    return groups


def _card_length(start: float, groups: list[list[list]], chapter_end: float) -> float:
    """The chapter card hides captions. Hold it until a caption ends, or drop it just as one begins,
    so no caption is left on screen for only a moment after the card."""
    card_end = start + CHAPTER_CARD
    bounds = [g[0][1] for g in groups] + [chapter_end]
    for a, b in zip(bounds, bounds[1:]):
        if a < card_end < b:
            if b - card_end < MIN_CAPTION + 0.4 and b - start <= CHAPTER_CARD + 1.8:
                return round(b - start, 3)      # hold until this caption is done
            if card_end - a < 1.0 and a - start >= 1.8:
                return round(a - start, 3)      # end as the caption starts
    return CHAPTER_CARD


def _quote(body: str) -> dict:
    """[QUOTE: Name, Role, "text"] -> speaker, role, text."""
    m = re.search(r'["“](.+)["”]', body)
    text = m.group(1).strip() if m else body
    who = body[: m.start()] if m else ""
    who = who.strip().strip(",").strip()
    # "Name (Org)" or "Name, Name et al. (Org)": the organisation in brackets is the role line.
    paren = re.search(r"\(([^)]+)\)\s*$", who)
    if paren:
        return {"speaker": who[: paren.start()].strip().strip(","), "role": paren.group(1).strip(), "text": text}
    parts = [p.strip() for p in who.split(",") if p.strip()]
    return {"speaker": parts[0] if parts else "", "role": ", ".join(parts[1:]), "text": text}


def _article(body: str, research: str) -> dict | None:
    """[ARTICLE: Outlet | Headline | Date | phrase to highlight] -> a news clipping, if the pack has that headline."""
    parts = [p.strip().strip('"“”').strip() for p in body.split("|")]
    if len(parts) < 2 or not parts[1]:
        return None
    outlet, headline = parts[0], parts[1]
    date = parts[2] if len(parts) > 2 else ""
    highlight = parts[3] if len(parts) > 3 else ""
    flat = lambda x: " ".join(_norm(w) for w in x.split() if _norm(w))
    if flat(headline) not in flat(research):
        return None  # never show a headline we can't trace to a source
    if highlight and flat(highlight) not in flat(headline):
        highlight = ""
    return {"outlet": outlet, "headline": headline, "date": date, "highlight": highlight,
            "source": f"{outlet}{', ' + date if date else ''}"}


def _post(body: str, research: str) -> dict | None:
    """[POST: Author | @handle | Date | "exact words" | phrase to highlight] -> a post card, if the pack has those words."""
    parts = [p.strip() for p in body.split("|")]
    if len(parts) < 4:
        return None
    author, handle, date, text = parts[0], parts[1], parts[2], parts[3].strip('"“”').strip()
    highlight = parts[4].strip('"“”').strip() if len(parts) > 4 else ""
    flat = lambda x: " ".join(_norm(w) for w in x.split() if _norm(w))
    if not text or flat(text) not in flat(research):
        return None  # never show words we can't trace to a source
    if highlight and flat(highlight) not in flat(text):
        highlight = ""
    return {"author": author, "handle": handle, "date": date, "text": text, "highlight": highlight,
            "source": " · ".join(x for x in (handle, date) if x)}


def _soundbite(body: str) -> dict:
    """[SOUNDBITE: Speaker | Role | Source, date | "exact words"] -> who says what, and where it's from."""
    parts = [p.strip() for p in body.split("|")]
    while len(parts) < 4:
        parts.insert(1, "")
    return {"speaker": parts[0], "role": parts[1], "source": parts[2], "text": parts[3].strip('"“”').strip()}


def _clip_length(path: Path) -> float | None:
    try:
        out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                             capture_output=True, text=True, check=True).stdout
        return float(out.strip())
    except (OSError, ValueError, subprocess.CalledProcessError):
        return None


def _insert_gaps(plan: dict, inserts: list[dict]) -> None:
    """Open gaps in the narration for title cards and soundbites, moving everything after each gap later.
    Times before this are narration times; after it, video times. Writes plan["pieces"] for the audio."""
    if not inserts:
        return
    inserts.sort(key=lambda i: i["at"])
    def shift(t: float) -> float:  # a start: anything starting at a gap moves after it
        return round(t + sum(i["seconds"] for i in inserts if i["at"] <= t + 1e-6), 3)

    def shift_end(t: float) -> float:  # an end: anything ending at a gap stays before it
        return round(t + sum(i["seconds"] for i in inserts if i["at"] < t - 1e-6), 3)
    cuts = [i["at"] for i in inserts]
    split = []
    for c in plan["captions"]:  # a caption never runs on over a gap: split it there
        pieces_ = [c]
        for a in cuts:
            cur = pieces_[-1]
            if cur["start"] < a < cur["end"]:
                ws = cur.get("words") or []
                head, tail = [w for w in ws if w["start"] < a], [w for w in ws if w["start"] >= a]
                if head and tail:
                    pieces_[-1] = {**cur, "end": a, "words": head, "text": " ".join(w["text"] for w in head)}
                    pieces_.append({**cur, "start": tail[0]["start"], "words": tail, "text": " ".join(w["text"] for w in tail)})
                else:
                    cur["end"] = a
        split += pieces_
    plan["captions"] = split
    for c in plan["captions"]:
        c["start"], c["end"] = shift(c["start"]), shift_end(c["end"])
        for w in c.get("words", []):
            w["start"] = shift(w["start"])
    for ch in plan["chapters"]:
        ch["start"] = shift(ch["start"])
    for o in plan["overlays"]:
        for a in cuts:
            if o["start"] < a < o["end"]:
                o["end"] = a
        o["start"], o["end"] = shift(o["start"]), shift_end(o["end"])
        if o.get("spoken_end"):
            o["spoken_end"] = shift(o["spoken_end"])
    bounds = [0.0] + cuts + [plan["duration"]]
    pieces = []
    for k in range(len(bounds) - 1):
        before = sum(i["seconds"] for i in inserts[:k])
        pieces.append({"at": round(bounds[k] + before, 3), "from": round(bounds[k], 3), "to": round(bounds[k + 1], 3)})
        if k < len(inserts):
            inserts[k]["video_at"] = round(cuts[k] + before, 3)
    plan["pieces"] = [p for p in pieces if p["to"] - p["from"] > 0.01]
    plan["duration"] = round(plan["duration"] + sum(i["seconds"] for i in inserts), 3)
    for i in inserts:
        if i["kind"] == "title":
            plan["title_at"], plan["title_seconds"], plan["intro"] = i["video_at"], i["seconds"], 0.0
        else:
            plan["overlays"].append({**i["overlay"], "start": i["video_at"], "end": round(i["video_at"] + i["seconds"], 3)})
    plan["overlays"].sort(key=lambda o: o["start"])
    plan["inserts"] = [{"at": i["video_at"], "seconds": i["seconds"], "kind": i["kind"]} for i in inserts]


def _spoken_end(mk: dict, words: list[list], idx: int) -> float | None:
    """When the narrator says the quote's last words (searching from where the quote card appears)."""
    q = [_norm(w) for w in _quote(mk["body"])["text"].split() if _norm(w)]
    if not q or not words:
        return None
    tail = q[-3:]
    spoken = [_norm(w) for w, _ in words]
    for i in range(idx, len(spoken) - len(tail) + 1):
        if spoken[i:i + len(tail)] == tail:
            return words[i + len(tail) - 1][1] + 0.6
    return None


def _story_times(spec: dict, m: dict, start: float) -> float:
    """Time each story step to the narrator's cue word: fills spec["times"] (seconds from the scene's start)
    and returns how long the scene should stay up."""
    words, idx = m.get("words") or [], m.get("idx", 0)
    spoken = [_norm(w) for w, _ in words]
    times, pos, last = [], idx, 0.0
    for st in spec["steps"]:
        cue = [_norm(w) for w in (st.get("cue") or "").split() if _norm(w)]
        hit = None
        if cue:
            for i in range(pos, len(spoken) - len(cue) + 1):
                if words[i][1] - start > STORY_MAX:
                    break
                if spoken[i:i + len(cue)] == cue:
                    hit = i
                    break
        if hit is None:
            times.append(None)
            continue
        t = max(0.0, words[hit][1] - start)
        if times and any(x is not None for x in times) and t < last + 0.6:
            t = last + 0.6  # two steps never land at the same moment: each one gets time to be seen
        times.append(round(t, 3))
        last, pos = t, hit + len(cue)
    # Steps without a cue word fall between their neighbours (or 1.2 s apart).
    filled = list(times)
    for k, t in enumerate(filled):
        if t is None:
            prev = filled[k - 1] if k else -0.6
            nxt = next((x for x in filled[k + 1:] if x is not None), None)
            filled[k] = round((prev + nxt) / 2 if nxt is not None and nxt - prev > 0.8 else prev + 1.2, 3)
    spec["times"] = filled
    return min(STORY_MAX, max(STORY_MIN, (filled[-1] if filled else 0) + STORY_TAIL))


def _norm(w: str) -> str:
    return re.sub(r"[^a-z0-9]", "", w.lower())


def _anchor(mk: dict, words: list[list], starts: list[int]) -> int:
    """Which spoken word a marker should appear on.

    Markers sit right before the sentence they illustrate. A quote appears when the narrator
    starts reading it. A marker left after the chapter's last sentence moves back onto it.
    """
    if not words:
        return 0
    idx = min(mk["word"], len(words) - 1)
    if mk["kind"] in ("QUOTE", "CLIP"):
        q = [_norm(w) for w in _quote(mk["body"])["text"].split()][:4]
        spoken = [_norm(w) for w, _ in words]
        for i in range(len(spoken) - len(q) + 1):
            if q and spoken[i:i + len(q)] == q:
                return max(s for s in starts if s <= i)
    if mk["word"] >= len(words):  # after the last sentence of the chapter
        return max(starts)
    return idx


def _plain(md: str) -> str:
    """Markdown as a chat app would show it: no ** or ## marks, tables as plain lines."""
    out = []
    for line in md.splitlines():
        s = line.strip()
        if re.fullmatch(r"[-*_ ]{3,}", s) or re.fullmatch(r"\|?[\s:|-]+\|?", s) and "-" in s:
            continue  # horizontal rules and table separator rows
        if s.startswith("|") and s.endswith("|"):
            line = " · ".join(c.strip() for c in s.strip("|").split("|") if c.strip())
        line = re.sub(r"^\s*#{1,6}\s+", "", line)
        line = re.sub(r"(\*\*|__)(.+?)\1", r"\2", line)
        line = re.sub(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])", r"\1", line)
        line = re.sub(r"`([^`]+)`", r"\1", line)
        out.append(line.rstrip())
    return re.sub(r"\n{3,}", "\n\n", "\n".join(out)).strip()


def _demo_results(run: Path, n: int) -> dict | None:
    """The finished test for the n-th [DEMO] line, trimmed to what fits on screen."""
    path = run / "demo" / f"demo-{n}.json"
    if not path.exists():
        return None
    data = json.loads(path.read_text(encoding="utf-8"))
    tasks = [t for t in data.get("tasks", []) if "output" in t]
    if not tasks:
        return None
    return {
        "title": data["title"], "job": data["job"], "model": data.get("model", ""),
        "tasks": [{
            "label": t["label"], "version": t["version"], "human_minutes": t["human_minutes"],
            "prompt": t["prompt"][:700], "output": _plain(t["output"])[:1400],
            "seconds": t["seconds"], "cost": t["cost"],
            "checks": [{"item": c["item"][:70], "passed": c["passed"]} for c in t["checks"]],
            "send": t.get("send"), "verdict_by": t.get("verdict_by", ""),
        } for t in tasks],
    }


def _cached_charts(run: Path, requests: list[str]) -> list[Chart] | None:
    """Charts built for exactly these requests last time, so a re-render shows the same, already-checked charts."""
    cache = run / "video" / "charts.json"
    if cache.exists():
        data = json.loads(cache.read_text(encoding="utf-8"))
        if data.get("requests") == requests:
            return [Chart(**c) for c in data["charts"]]
        return None
    # Older runs: take the charts from the last plan, if it used the same number of charts.
    old = run / "video" / "scenes.json"
    if old.exists():
        prev = [o["chart"] for o in json.loads(old.read_text(encoding="utf-8"))["overlays"] if o["kind"] == "chart"]
        if len(prev) == len(requests):
            cache.write_text(json.dumps({"requests": requests, "charts": prev}, indent=2), encoding="utf-8")
            return [Chart(**c) for c in prev]
    return None


def build_plan(run: Path) -> dict:
    script = (run / "script.md").read_text(encoding="utf-8")
    brief = json.loads((run / "brief.json").read_text(encoding="utf-8"))
    timing_file = run / "narration" / "timings.json"
    if not timing_file.exists():
        raise SystemExit("No narration timings found. Run the voice step first: "
                         f"python -m pipeline voice {run}")
    timings = json.loads(timing_file.read_text(encoding="utf-8"))["chapters"]
    chapters = [c for c in parse_script(script) if c["text"]]
    if len(chapters) != len(timings):
        raise SystemExit("script.md changed since it was voiced. Run the voice step again.")

    captions, chapter_marks, markers = [], [], []
    end_of_video = 0.0
    for n, (c, t) in enumerate(zip(chapters, timings)):
        words = [[w, t["start"] + s] for w, s in t["words"]]
        chapter_end = t["start"] + t["seconds"]
        end_of_video = chapter_end
        title = re.sub(r"^Chapter\s+\d+\s*[:.-]\s*", "", c["title"], flags=re.I)
        mark = {"start": t["start"], "number": n, "title": title}
        groups = _sentences(words, chapter_end)
        for i, g in enumerate(groups):
            start = g[0][1]
            end = groups[i + 1][0][1] if i + 1 < len(groups) else chapter_end
            captions.append({"start": round(start, 3), "end": round(end, 3), "text": " ".join(w for w, _ in g),
                             "words": [{"start": round(s, 3), "text": w} for w, s in g]})
        if n > 0:
            mark["card"] = _card_length(t["start"], groups, chapter_end)
        chapter_marks.append(mark)
        starts = [0]
        for g in groups[:-1]:
            starts.append(starts[-1] + len(g))
        for mk in c["markers"]:
            idx = _anchor(mk, words, starts)
            at = words[idx][1] if words else t["start"]
            if n > 0:
                at = max(at, t["start"] + mark.get("card", CHAPTER_CARD))
            entry = {**mk, "at": at, "chapter_end": chapter_end}
            if mk["kind"] in ("QUOTE", "CLIP"):
                entry["spoken_end"] = _spoken_end(mk, words, idx)
            if mk["kind"] == "SCENE":
                entry["words"], entry["idx"] = words, idx
            markers.append(entry)
    markers.sort(key=lambda m: m["at"])

    # Chart data comes from the research pack, never from the model's memory.
    chart_requests = [m["body"] for m in markers if m["kind"] == "CHART"]
    charts: list[Chart] = []
    if chart_requests:
        _say(f"  Building {len(chart_requests)} charts from the research pack...")
        research = (run / "research.md").read_text(encoding="utf-8")
        system = config.prompt("charts").replace("{research}", research)
        request = "\n".join(f"{i + 1}. {r}" for i, r in enumerate(chart_requests))
        charts = _cached_charts(run, chart_requests)
        if charts is None:
            charts = llm.extract(Charts, system, f"Chart requests:\n{request}").charts
            (run / "video").mkdir(exist_ok=True)
            (run / "video" / "charts.json").write_text(json.dumps(
                {"requests": chart_requests, "charts": [c.model_dump() for c in charts]}, indent=2), encoding="utf-8")
        else:
            _say("    (reusing the charts built last time; delete video/charts.json to rebuild them)")
        charts += [Chart(kind="statement", title=r[:60], labels=[], values=[], source="")
                   for r in chart_requests[len(charts):]]

    research_text = (run / "research.md").read_text(encoding="utf-8") if (run / "research.md").exists() else ""
    scene_requests = [m["body"] for m in markers if m["kind"] == "SCENE"]
    scenes: list[Scene] = []
    if scene_requests:
        _say(f"  Building {len(scene_requests)} explainer scenes...")
        scenes = _build_scenes(run, scene_requests, research_text)

    # Each graphic starts at its sentence. If two land together, the second waits for the first.
    overlays, chart_i, demo_i, scene_i, prev_end = [], 0, 0, 0, 0.0
    for i, m in enumerate(markers):
        if m["kind"] == "SCENE":
            spec = scenes[scene_i].model_dump()
            scene_i += 1
            item = {"kind": "scene", "scene": spec}
            want = SCENE_SECONDS[spec["type"]] + (0.8 * max(0, len(spec["items"]) - 3) if spec["type"] == "flow" else 0)
            if spec["type"] == "story":
                want = _story_times(spec, m, max(m["at"], prev_end + GAP))
        elif m["kind"] == "CHART":
            spec = charts[chart_i].model_dump()
            chart_i += 1
            item = {"kind": "chart", "chart": spec}
            want = 7.0 if spec["kind"] in ("timeline", "bar") else 5.0
        elif m["kind"] in ("QUOTE", "CLIP"):
            item = {"kind": "quote", **_quote(m["body"])}
            want = max(4.5, len(item["text"].split()) / 2.5 + 2.0)
            spoken = m.get("spoken_end")
            if spoken:
                want = max(want, spoken + 0.8 - max(m["at"], prev_end + GAP))
                item["spoken_end"] = round(spoken, 3)
        elif m["kind"] == "ARTICLE":
            art = _article(m["body"], research_text)
            if not art:
                _say(f"  Skipped a clipping whose headline isn't in research.md word for word: {m['body'][:70]}")
                continue
            item = {"kind": "article", **art}
            want = max(5.5, len(art["headline"].split()) / 2.5 + 3.0)
        elif m["kind"] == "KEY":
            text = m["body"].strip().strip('"“”').strip()
            if not text or len(text.split()) > 6:
                continue
            item = {"kind": "key", "text": text}
            want = 2.4
        elif m["kind"] == "POST":
            post = _post(m["body"], research_text)
            if not post:
                _say(f"  Skipped a post whose words aren't in research.md word for word: {m['body'][:70]}")
                continue
            item = {"kind": "post", **post}
            want = min(POST_MAX, max(4.5, len(post["text"].split()) / 4.0 + 1.5))  # time to read it, no longer
        elif m["kind"] == "DEMO":
            demo_i += 1
            item = {"kind": "demo", "text": m["body"]}
            results = _demo_results(run, demo_i)
            if results:
                item["demo"] = results
                want = 26.0  # the replay runs while the narrator explains the test
            else:
                _say(f"  Demo {demo_i} has no results yet, so it shows as a placeholder. "
                     f"Run: python -m pipeline demo {run}")
                want = 6.0
        else:
            continue
        start = max(m["at"], prev_end + GAP)
        nxt = markers[i + 1]["at"] if i + 1 < len(markers) else float("inf")
        soft_end = nxt - GAP if nxt - GAP >= start + 3.0 else start + 3.0
        if item["kind"] == "quote" or (item["kind"] == "scene" and item["scene"]["type"] == "story"):
            soft_end = max(soft_end, start + want)  # a quote is never cut off mid-reading; the next graphic waits
        end = min(start + want, soft_end, m["chapter_end"] - GAP)
        if end - start < 1.5:
            _say(f"  Skipped a {item['kind']} with no room near the end of a chapter: {m['body'][:60]}")
            continue
        overlays.append({**item, "start": start, "end": end})
        prev_end = end
    for o in overlays:
        o["start"], o["end"] = round(o["start"], 3), round(o["end"], 3)

    brand = config.channel().get("brand") or {}
    inserts, n_bite = [], 0
    for m in markers:
        if m["kind"] != "SOUNDBITE":
            continue
        n_bite += 1
        bite = _soundbite(m["body"])
        clip = run / "clips" / f"soundbite-{n_bite}.mp4"
        length = _clip_length(clip) if clip.exists() else None
        if length is None:
            _say(f"  Soundbite {n_bite} ({bite['speaker']}) has no clip yet: save it as clips/soundbite-{n_bite}.mp4. "
                 "Until then it shows as a quote card.")
            length = round(len(bite["text"].split()) / 2.6 + 0.8, 2)
        inserts.append({"at": m["at"] - 0.15, "seconds": round(length, 3), "kind": "soundbite",
                        "overlay": {"kind": "soundbite", **bite, "src": f"clips/soundbite-{n_bite}.mp4" if clip.exists() else None,
                                    }})
    intro = float(brand.get("intro_seconds", 3))
    if intro and brand.get("title_after_hook", True) and captions:
        # The title card goes after the first full sentence, which may run over several captions.
        ws = [w for c in captions[:6] for w in (c.get("words") or [])]
        stop = next((k for k, w in enumerate(ws) if _ends_sentence(w["text"], ws[k + 1]["text"] if k + 1 < len(ws) else None)), None)
        if stop is None:
            hook_end = 99.0
        elif stop + 1 < len(ws):
            # Cut in the pause before the next sentence: never before the last word can have finished.
            last = ws[stop]["start"]
            hook_end = max(last + 0.5, min(ws[stop + 1]["start"] - 0.05, last + 1.2))
        else:
            hook_end = captions[min(5, len(captions) - 1)]["end"]
        if hook_end < 12:
            inserts.append({"at": round(hook_end, 3), "seconds": intro, "kind": "title"})

    plan = {
        "title": brief["title"],
        "channel": config.channel().get("name", ""),
        "style": (config.channel().get("brand") or {}).get("style", "evidence"),
        "audio": "narration.mp3",
        "intro": float((config.channel().get("brand") or {}).get("intro_seconds", 3)),
        "sfx": float((config.channel().get("brand") or {}).get("sfx_volume", 0.35)),
        "outro": float((config.channel().get("brand") or {}).get("outro_seconds", 20)),
        "duration": round(end_of_video + 0.8, 3),
        "captions": captions,
        "chapters": chapter_marks,
        "overlays": overlays,
        "captions_mode": brand.get("captions", "full"),
    }
    _insert_gaps(plan, inserts)
    return plan


HOLD_MAX = 6.0  # an empty stretch shorter than this keeps the graphic before it on screen instead (JD, Dec 7)
HOLDABLE = {"key", "scene", "chart", "quote", "post", "article", "demo"}


def _settle_captions(plan: dict) -> None:
    """Keyword mode: decide once where subtitles may appear, so they never flash up for a moment.

    A short empty moment between two graphics (under checks.MIN_FREE seconds) is filled by holding the
    graphic before it a little longer. If that one can't be held (footage, a clip, a chapter card), the
    moment stays empty without subtitles. Only longer pauses become caption windows.
    """
    if plan.get("captions_mode") != "keywords":
        return
    for a, b in checks.free_gaps(plan):
        if b - a >= HOLD_MAX or a <= 0.05:
            continue
        before = [x for x in checks.busy_spans(plan) if abs(x[1] - a) < 0.06]
        held = [x[2] for x in before if isinstance(x[2], dict) and x[2].get("kind") in HOLDABLE and x[2] in plan["overlays"]]
        if held and b < plan["duration"]:
            held[-1]["end"] = round(b, 3)
    plan["caption_windows"] = [[round(a, 3), round(b, 3)] for a, b in checks.free_gaps(plan) if b - a >= checks.MIN_FREE]
    # A subtitle that would only peek into a window for a moment stays hidden.
    for c in plan["captions"]:
        shown = sum(max(0.0, min(b, c["end"]) - max(a, c["start"])) for a, b in plan["caption_windows"])
        c["hide"] = shown < checks.MIN_CAPTION_SHOWN


# ---------- render ----------

def _npx() -> str:
    npx = shutil.which("npx") or shutil.which("npx.cmd")
    if not npx:
        raise SystemExit("Node.js isn't installed (needed to draw the graphics). "
                         "Run: winget install OpenJS.NodeJS.LTS  then open a new PowerShell window.")
    return npx


def remotion_cmd() -> list[str]:
    """How to start Remotion. Runs node.exe directly rather than npx.cmd, because Windows batch files
    mangle arguments when both the program and a file path contain spaces (e.g. "Social Media Projects")."""
    node = shutil.which("node") or shutil.which("node.exe")
    cli = VIDEO_PROJECT / "node_modules" / "@remotion" / "cli" / "remotion-cli.js"
    if node and cli.exists():
        return [node, str(cli)]
    return [_npx(), "remotion"]


def _ensure_node_modules() -> None:
    if (VIDEO_PROJECT / "node_modules").exists():
        return
    npm = shutil.which("npm") or shutil.which("npm.cmd")
    if not npm:
        _npx()  # raises the friendly message
    _say("  First run: installing the graphics tools (one time, about a minute)...")
    subprocess.run([npm, "install", "--no-audit", "--no-fund"], cwd=VIDEO_PROJECT, check=True)


def render(run: Path, draft: bool = False, plan_only: bool = False, browser: str = "",
           footage: bool = True, reuse: bool = False, yes: bool = False) -> Path:
    out_dir = run / "video"
    public = out_dir / "public"
    public.mkdir(parents=True, exist_ok=True)
    old = out_dir / "scenes.json"
    if reuse and old.exists():
        # Same charts and footage as last time (nothing new is bought or downloaded), but the timing,
        # captions and checks are rebuilt, so fixes to the pipeline reach an already-made video.
        _say("Re-planning with the same charts and footage...")
        old_clips = json.loads(old.read_text(encoding="utf-8")).get("broll", [])
        plan = build_plan(run)
        broll.keep_old(plan, old_clips, public)
        if footage and broll.available():  # new empty stretches (new timing, new graphics) get footage too
            broll.add_broll(plan, public)
    else:
        _say("Planning the visuals...")
        plan = build_plan(run)
        plan["broll"] = []
        if footage and broll.available():
            broll.add_broll(plan, public)
        elif footage:
            _say("  No PIXABAY_API_KEY in .env, so no stock footage this time (free key at pixabay.com/api/docs).")
    shutil.copyfile(run / "narration" / "narration.mp3", public / "narration.mp3")
    if (run / "clips").exists():  # real-voice soundbites saved by hand
        shutil.copytree(run / "clips", public / "clips", dirs_exist_ok=True)
    # The channel's sound effects ride along with every render.
    shutil.copytree(VIDEO_PROJECT / "public" / "sfx", public / "sfx", dirs_exist_ok=True)
    _settle_captions(plan)
    scenes = out_dir / "scenes.json"
    scenes.write_text(json.dumps(plan, indent=2), encoding="utf-8")
    kinds = {}
    for o in plan["overlays"]:
        kinds[o["kind"]] = kinds.get(o["kind"], 0) + 1
    _say(f"  {len(plan['captions'])} captions, {len(plan['chapters'])} chapters, "
         + ", ".join(f"{v} {k}s" for k, v in kinds.items())
         + f", {len(plan['broll'])} footage clips, {plan['duration'] / 60:.1f} minutes")

    # Safety check: the problems a viewer would notice, listed with their times in the video.
    found = checks.report(plan)
    (out_dir / "checks.txt").write_text(found, encoding="utf-8")
    _say("\nChecking the plan...\n" + found)
    if plan_only:
        return scenes
    if checks.review(plan) and not draft and not yes:
        answer = input("Render anyway? Type y and press Enter to continue, or just Enter to stop: ")
        if answer.strip().lower() not in ("y", "yes"):
            raise SystemExit("Stopped before rendering. The list above is saved in video/checks.txt.")

    _ensure_node_modules()
    name = config.slugify(plan["title"]) + ("-draft" if draft else "") + ".mp4"
    video = out_dir / name
    # Render into a local folder first: if the old video is open in a player (or OneDrive is syncing it),
    # Windows won't let Remotion replace it at the very end (EPERM, Dec 7), and the whole render is lost.
    staging = Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "ai-channel-render-out"
    staging.mkdir(parents=True, exist_ok=True)
    rendered = staging / name
    cmd = [*remotion_cmd(), "render", "src/index.ts", "Main", str(rendered),
           f"--props={scenes.resolve()}", f"--public-dir={public.resolve()}"]
    if draft:
        cmd += ["--scale=0.5", "--crf=28"]
    else:
        cmd += ["--crf=15"]  # more detail in dark gradients, so YouTube's re-encode has less to smear
    if browser:
        cmd += [f"--browser-executable={browser}"]
    _say("Rendering the video. A full render can take 10 to 30 minutes on a laptop.")
    # Remotion's temp files go in a folder of our own (outside OneDrive and Windows' temp clean-up), and a
    # render that dies on a missing temp file (seen twice on Dec 7: "remotion-audio-mixing ... No such file")
    # is tried once more by itself.
    tmp = Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "ai-channel-render-tmp"
    env = dict(os.environ)
    for attempt in (1, 2):
        shutil.rmtree(tmp, ignore_errors=True)
        tmp.mkdir(parents=True, exist_ok=True)
        env.update(TEMP=str(tmp), TMP=str(tmp), TMPDIR=str(tmp))
        try:
            subprocess.run(cmd, cwd=VIDEO_PROJECT, check=True, env=env)
            break
        except subprocess.CalledProcessError:
            if attempt == 2:
                raise
            _say("\nThe render stopped on a temporary-file error. Trying once more (this starts the render over)...\n")
    shutil.rmtree(tmp, ignore_errors=True)
    try:
        video.unlink(missing_ok=True)
        shutil.move(str(rendered), str(video))
    except PermissionError:
        video = video.with_name(video.stem + "-new.mp4")
        video.unlink(missing_ok=True)
        shutil.move(str(rendered), str(video))
        _say(f"  The old video is open somewhere (a player, or OneDrive syncing it), so this one is saved as {video.name}.")
    total = plan["duration"] + plan.get("intro", 0) + plan.get("outro", 0)
    tracks = music.pick(run, total)
    if tracks:
        names = list(dict.fromkeys(t["file"].rsplit(".", 1)[0] for t in tracks))
        _say("Adding the background music: " + ", ".join(names))
        if music.mix(video, tracks, plan.get("intro", 0), plan.get("outro", 0)):
            music.save_credits(run, tracks)
    _loudness(video)
    return video


def _loudness(video: Path) -> None:
    """Bring the sound up to YouTube's level (-14 LUFS). YouTube turns loud videos down but never turns quiet ones up."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        _say("  Skipped evening out the sound: ffmpeg isn't installed (winget install Gyan.FFmpeg).")
        return
    _say("Evening out the sound for YouTube...")
    tmp = video.with_name(video.stem + ".loud.mp4")
    try:
        subprocess.run([ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-i", str(video),
                        "-c:v", "copy", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", "48000",
                        "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(tmp)], check=True)
    except (OSError, subprocess.CalledProcessError) as e:
        _say(f"  Couldn't adjust the volume ({e}); the video is fine, just quieter than most on YouTube.")
        tmp.unlink(missing_ok=True)
        return
    tmp.replace(video)
