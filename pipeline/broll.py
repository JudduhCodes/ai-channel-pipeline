"""Stock footage behind the narration, from Pixabay or Pexels (both free to use, no credit required).

Called by the visuals step. Needs PIXABAY_API_KEY (free at pixabay.com/api/docs) or PEXELS_API_KEY in .env.
Pixabay is used when both are set.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path

import requests
from pydantic import BaseModel

from . import config, llm
from .llm import _say

PEXELS_API = "https://api.pexels.com/videos/search"
PIXABAY_API = "https://pixabay.com/api/videos/"
MIN_SEGMENT = 2.5   # seconds; shorter gaps keep the plain background
MAX_SEGMENT = 5.0   # cut to a new shot at least this often (fast cuts hold attention)


class Pick(BaseModel):
    segment: int
    query: str


class Picks(BaseModel):
    picks: list[Pick]


def _key(name: str) -> str:
    return os.environ.get(name, "").strip()


def provider() -> str:
    """Which stock site to use: "Pixabay", "Pexels", or "" when there's no key."""
    return "Pixabay" if _key("PIXABAY_API_KEY") else "Pexels" if _key("PEXELS_API_KEY") else ""


def available() -> bool:
    return bool(provider())


def segments(captions: list[dict], busy: list[tuple[float, float]]) -> list[dict]:
    """Group captions into stretches of 3.5 to 8 seconds that have no chart, quote or card on screen."""
    def free(c):
        return all(c["end"] <= a or c["start"] >= b for a, b in busy)

    out, current = [], None
    for c in captions:
        if not free(c):
            current = None
            continue
        if current and c["start"] - current["end"] < 0.3 and c["end"] - current["start"] <= MAX_SEGMENT:
            current["end"] = c["end"]
            current["text"] += " " + c["text"]
        else:
            current = {"start": c["start"], "end": c["end"], "text": c["text"]}
            out.append(current)
    return [s for s in out if s["end"] - s["start"] >= MIN_SEGMENT]


def _search(query: str, need: float, used: set[int]) -> dict | None:
    return _search_pixabay(query, need, used) if provider() == "Pixabay" else _search_pexels(query, need, used)


STOP = {"a", "an", "the", "of", "on", "in", "at", "and", "with", "to", "for", "from", "by", "closeup", "close", "up",
        "slow", "motion", "shot", "view", "footage"}
# Flashy or abstract clips break the calm, documentary look.
FLASHY = {"abstract", "animation", "animated", "particles", "particle", "neon", "tunnel", "futuristic", "sci-fi",
          "fractal", "galaxy", "space", "universe", "loop", "vj", "glitch", "kaleidoscope", "fantasy", "light leak"}


def _relevant(query: str, tags: str) -> bool:
    """Pixabay matches loosely, so keep a clip only if its tags share most of the search's words."""
    tag_words = {w for t in tags.lower().split(",") for w in t.split()} | {t.strip() for t in tags.lower().split(",")}
    if tag_words & FLASHY:
        return False
    words = [w for w in re.findall(r"[a-z]+", query.lower()) if w not in STOP]
    hits = sum(any(t.startswith(w[:5]) or w.startswith(t[:5]) for t in tag_words if len(t) > 2) for w in words)
    return hits >= min(2, len(words))


def _search_pixabay(query: str, need: float, used: set[int]) -> dict | None:
    r = requests.get(PIXABAY_API, params={"key": _key("PIXABAY_API_KEY"), "q": query[:100], "video_type": "film",
                                         "safesearch": "true", "per_page": 50}, timeout=30)
    if r.status_code in (400, 401, 403) and "key" in r.text.lower():
        raise SystemExit("Pixabay rejected the API key. Check PIXABAY_API_KEY in .env.")
    if r.status_code == 429:
        _say("    Pixabay says we're searching too fast; skipping this clip.")
        return None
    r.raise_for_status()
    for v in r.json().get("hits", []):
        if v["id"] in used or v.get("duration", 0) < need or not _relevant(query, v.get("tags", "")):
            continue
        files = [f for f in (v.get("videos") or {}).values()
                 if f.get("url") and f.get("width") and 1280 <= f["width"] <= 1920]
        if not files:
            continue
        best = max(files, key=lambda f: f["width"])
        return {"id": v["id"], "link": best["url"], "page": v.get("pageURL", ""), "author": v.get("user", "")}
    return None


def _search_pexels(query: str, need: float, used: set[int]) -> dict | None:
    r = requests.get(PEXELS_API, headers={"Authorization": _key("PEXELS_API_KEY")},
                     params={"query": query, "orientation": "landscape", "size": "medium", "per_page": 15},
                     timeout=30)
    if r.status_code in (401, 403):
        raise SystemExit("Pexels rejected the API key. Check PEXELS_API_KEY in .env.")
    r.raise_for_status()
    for v in r.json().get("videos", []):
        if v["id"] in used or v.get("duration", 0) < need:
            continue
        files = [f for f in v.get("video_files", [])
                 if f.get("file_type") == "video/mp4" and f.get("width") and 1280 <= f["width"] <= 1920]
        if not files:
            continue
        best = max(files, key=lambda f: f["width"])
        return {"id": v["id"], "link": best["link"], "page": v.get("url", ""),
                "author": (v.get("user") or {}).get("name", "")}
    return None


def keep_old(plan: dict, old_clips: list[dict], public: Path) -> None:
    """Re-use footage from an earlier plan, trimmed so it never sits under a graphic or chapter card."""
    busy = [(o["start"], o["end"]) for o in plan["overlays"]]
    busy += [(c["start"], c["start"] + c.get("card", 2.5)) for c in plan["chapters"] if c["number"] > 0]
    busy += [(i["at"], i["at"] + i["seconds"]) for i in plan.get("inserts", [])]
    clips = []
    for b in old_clips:
        if not (public / b["src"]).exists():
            continue
        pieces = [(b["start"], b["end"])]
        for a, z in busy:
            pieces = [p for s, e in pieces for p in ((s, min(e, a)), (max(s, z), e)) if p[1] - p[0] > 0.01]
        if pieces:
            s, e = max(pieces, key=lambda p: p[1] - p[0])
            if e - s >= 2.5:
                clips.append({**b, "start": round(s, 3), "end": round(e, 3)})
    plan["broll"] = clips


def add_broll(plan: dict, public: Path) -> None:
    """Fill quiet stretches of the plan with footage. Downloads into public/broll/."""
    busy = [(o["start"], o["end"]) for o in plan["overlays"]]
    busy += [(c["start"], c["start"] + c.get("card", 2.5)) for c in plan["chapters"] if c["number"] > 0]
    busy += [(i["at"], i["at"] + i["seconds"]) for i in plan.get("inserts", [])]
    segs = segments(plan["captions"], busy)
    if not segs:
        return
    _say(f"  Choosing stock footage for {len(segs)} stretches...")
    listing = "\n".join(f"{i + 1}. {s['text']}" for i, s in enumerate(segs))
    picks = llm.extract(Picks, config.prompt("broll"), listing).picks
    query_for = {p.segment - 1: p.query for p in picks}

    folder = public / "broll"
    folder.mkdir(parents=True, exist_ok=True)
    cache_file = folder / "cache.json"
    cache = json.loads(cache_file.read_text(encoding="utf-8")) if cache_file.exists() else {}
    used: set[int] = set()
    credits, clips = [], []
    for i, s in enumerate(segs):
        q = query_for.get(i)
        if not q:
            continue
        need = s["end"] - s["start"] + 0.5
        hit = _search(q, need, used)
        if not hit:
            continue
        used.add(hit["id"])
        name = f"{hit['id']}.mp4"
        if not (folder / name).exists():
            _say(f"    {q} -> {name}")
            with requests.get(hit["link"], stream=True, timeout=120) as r:
                r.raise_for_status()
                with open(folder / name, "wb") as f:
                    for chunk in r.iter_content(1 << 20):
                        f.write(chunk)
        cache[q] = hit
        clips.append({"kind": "broll", "start": round(s["start"], 3), "end": round(s["end"], 3),
                      "src": f"broll/{name}", "query": q})
        credits.append(f"{hit['author']} on {provider()}: {hit['page']}")
    cache_file.write_text(json.dumps(cache, indent=2), encoding="utf-8")
    plan["broll"] = clips
    (public.parent / "footage-credits.txt").write_text(
        f"Stock footage ({provider()} license, credit optional):\n" + "\n".join(credits) + "\n", encoding="utf-8")
