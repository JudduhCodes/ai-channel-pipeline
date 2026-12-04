"""Step 5: build the animated video from the script, the narration and the research pack.

    python -m pipeline visuals runs/<folder>            # full 1080p render
    python -m pipeline visuals runs/<folder> --draft    # quick half-size render to review timing
    python -m pipeline visuals runs/<folder> --plan     # write scenes.json only, no render

Graphics are drawn by the Remotion project in video/. Needs Node.js (see README).
"""

from __future__ import annotations

import json
import re
import shutil
import subprocess
from pathlib import Path
from typing import Literal, Optional

from pydantic import BaseModel

from . import broll, config, llm
from .llm import _say
from .voice import parse_script

VIDEO_PROJECT = config.ROOT / "video"
CHAPTER_CARD = 2.5      # seconds the chapter title card stays up
GAP = 0.25              # breathing room between overlays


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


# ---------- timing ----------

def _sentences(words: list[list]) -> list[list[list]]:
    """Group [word, time] pairs into on-screen captions: a sentence, or half of a long one."""
    groups, current = [], []
    for w in words:
        current.append(w)
        ends = re.search(r'[.!?]["”’)]*$', w[0])
        if ends or len(current) >= 16:
            groups.append(current)
            current = []
    if current:
        groups.append(current)
    return groups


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
        chapter_marks.append({"start": t["start"], "number": n, "title": title})
        groups = _sentences(words)
        for i, g in enumerate(groups):
            start = g[0][1]
            end = groups[i + 1][0][1] if i + 1 < len(groups) else chapter_end
            captions.append({"start": round(start, 3), "end": round(end, 3), "text": " ".join(w for w, _ in g),
                             "words": [{"start": round(s, 3), "text": w} for w, s in g]})
        starts = [0]
        for g in groups[:-1]:
            starts.append(starts[-1] + len(g))
        for mk in c["markers"]:
            idx = _anchor(mk, words, starts)
            at = words[idx][1] if words else t["start"]
            if n > 0:
                at = max(at, t["start"] + CHAPTER_CARD)
            markers.append({**mk, "at": at, "chapter_end": chapter_end})
    markers.sort(key=lambda m: m["at"])

    # Chart data comes from the research pack, never from the model's memory.
    chart_requests = [m["body"] for m in markers if m["kind"] == "CHART"]
    charts: list[Chart] = []
    if chart_requests:
        _say(f"  Building {len(chart_requests)} charts from the research pack...")
        research = (run / "research.md").read_text(encoding="utf-8")
        system = config.prompt("charts").replace("{research}", research)
        request = "\n".join(f"{i + 1}. {r}" for i, r in enumerate(chart_requests))
        charts = llm.extract(Charts, system, f"Chart requests:\n{request}").charts
        charts += [Chart(kind="statement", title=r[:60], labels=[], values=[], source="")
                   for r in chart_requests[len(charts):]]

    research_text = (run / "research.md").read_text(encoding="utf-8") if (run / "research.md").exists() else ""

    # Each graphic starts at its sentence. If two land together, the second waits for the first.
    overlays, chart_i, demo_i, prev_end = [], 0, 0, 0.0
    for i, m in enumerate(markers):
        if m["kind"] == "CHART":
            spec = charts[chart_i].model_dump()
            chart_i += 1
            item = {"kind": "chart", "chart": spec}
            want = 9.0 if spec["kind"] in ("timeline", "bar") else 6.5
        elif m["kind"] in ("QUOTE", "CLIP"):
            item = {"kind": "quote", **_quote(m["body"])}
            want = max(4.5, len(item["text"].split()) / 2.5 + 2.0)
        elif m["kind"] == "ARTICLE":
            art = _article(m["body"], research_text)
            if not art:
                _say(f"  Skipped a clipping whose headline isn't in research.md word for word: {m['body'][:70]}")
                continue
            item = {"kind": "article", **art}
            want = max(5.5, len(art["headline"].split()) / 2.5 + 3.0)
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
        end = min(start + want, soft_end, m["chapter_end"] - GAP)
        if end - start < 1.5:
            _say(f"  Skipped a {item['kind']} with no room near the end of a chapter: {m['body'][:60]}")
            continue
        overlays.append({**item, "start": start, "end": end})
        prev_end = end
    for o in overlays:
        o["start"], o["end"] = round(o["start"], 3), round(o["end"], 3)

    return {
        "title": brief["title"],
        "channel": config.channel().get("name", ""),
        "style": (config.channel().get("brand") or {}).get("style", "evidence"),
        "audio": "narration.mp3",
        "intro": float((config.channel().get("brand") or {}).get("intro_seconds", 3)),
        "sfx": float((config.channel().get("brand") or {}).get("sfx_volume", 0.35)),
        "duration": round(end_of_video + 0.8, 3),
        "captions": captions,
        "chapters": chapter_marks,
        "overlays": overlays,
    }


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
           footage: bool = True, reuse: bool = False) -> Path:
    out_dir = run / "video"
    public = out_dir / "public"
    public.mkdir(parents=True, exist_ok=True)
    if reuse and (out_dir / "scenes.json").exists():
        # Same charts, clips and timing as last time; only the look and the channel settings are refreshed.
        _say("Reusing the last plan (same charts and footage)...")
        plan = json.loads((out_dir / "scenes.json").read_text(encoding="utf-8"))
        brand = config.channel().get("brand") or {}
        plan.update({"channel": config.channel().get("name", ""), "style": brand.get("style", "evidence"),
                     "intro": float(brand.get("intro_seconds", 3)), "sfx": float(brand.get("sfx_volume", 0.35))})
    else:
        _say("Planning the visuals...")
        plan = build_plan(run)
        plan["broll"] = []
        if footage and broll.available():
            broll.add_broll(plan, public)
        elif footage:
            _say("  No PIXABAY_API_KEY in .env, so no stock footage this time (free key at pixabay.com/api/docs).")
    shutil.copyfile(run / "narration" / "narration.mp3", public / "narration.mp3")
    # The channel's sound effects ride along with every render.
    shutil.copytree(VIDEO_PROJECT / "public" / "sfx", public / "sfx", dirs_exist_ok=True)
    scenes = out_dir / "scenes.json"
    scenes.write_text(json.dumps(plan, indent=2), encoding="utf-8")
    kinds = {}
    for o in plan["overlays"]:
        kinds[o["kind"]] = kinds.get(o["kind"], 0) + 1
    _say(f"  {len(plan['captions'])} captions, {len(plan['chapters'])} chapters, "
         + ", ".join(f"{v} {k}s" for k, v in kinds.items())
         + f", {len(plan['broll'])} footage clips, {plan['duration'] / 60:.1f} minutes")
    if plan_only:
        return scenes

    _ensure_node_modules()
    name = config.slugify(plan["title"]) + ("-draft" if draft else "") + ".mp4"
    video = out_dir / name
    cmd = [*remotion_cmd(), "render", "src/index.ts", "Main", str(video.resolve()),
           f"--props={scenes.resolve()}", f"--public-dir={public.resolve()}"]
    if draft:
        cmd += ["--scale=0.5", "--crf=28"]
    else:
        cmd += ["--crf=15"]  # more detail in dark gradients, so YouTube's re-encode has less to smear
    if browser:
        cmd += [f"--browser-executable={browser}"]
    _say("Rendering the video. A full render can take 10 to 30 minutes on a laptop.")
    subprocess.run(cmd, cwd=VIDEO_PROJECT, check=True)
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
