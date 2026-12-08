"""Step 4: turn a script into narration with ElevenLabs.

    python -m pipeline voices                      # list the voices in your ElevenLabs account
    python -m pipeline voice-test "Name A" "Name B"  # same sample read by each voice, to compare
    python -m pipeline voice runs/<folder>         # narrate script.md -> narration/

Settings live under `voice:` in config/channel.yaml. The API key goes in .env.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import shutil
import subprocess
from pathlib import Path

import requests
from mutagen.mp3 import MP3

from . import config
from .llm import _say

API = "https://api.elevenlabs.io"
CHUNK_CHARS = 2500        # well under every model's per-request limit
DIALOGUE_CHARS = 1900     # Eleven v3/v4 go through the Text to Dialogue API: 2,000 characters a request


def _model(model: str = "") -> str:
    return model or _settings().get("model", "eleven_multilingual_v2")


def _dialogue(model: str) -> bool:
    """Eleven v3 and v4 are only offered through the Text to Dialogue API (one voice is fine)."""
    return model.startswith(("eleven_v3", "eleven_v4"))
CREATOR_MONTHLY_CHARS = 121_000  # approximate monthly quota on the Creator plan


def _key() -> str:
    key = os.environ.get("ELEVENLABS_API_KEY", "").strip()
    if not key:
        raise SystemExit(
            "No ElevenLabs key found. In .env, the line should read ELEVENLABS_API_KEY=your-key "
            "(no # at the start, no spaces), and the file must be saved.")
    return key


def _settings() -> dict:
    return config.channel().get("voice", {}) or {}


def _get(path: str, **params) -> dict:
    r = requests.get(API + path, headers={"xi-api-key": _key()}, params=params, timeout=60)
    _raise(r)
    return r.json()


def _raise(r: requests.Response) -> None:
    if r.ok:
        return
    try:
        detail = r.json().get("detail", r.text)
    except ValueError:
        detail = r.text
    if r.status_code == 401 and "permission" in str(detail).lower():
        raise SystemExit(
            "Your ElevenLabs key works but is missing a permission. In ElevenLabs, edit the key under "
            f"API Keys and turn on Text to Speech (access) and Voices (read). Details: {detail}")
    if r.status_code == 401:
        raise SystemExit(f"ElevenLabs rejected the API key. Check .env. ({detail})")
    raise SystemExit(f"ElevenLabs error {r.status_code}: {detail}")


# ---------- voices ----------

def list_voices() -> list[dict]:
    voices, token = [], None
    while True:
        params = {"page_size": 100}
        if token:
            params["next_page_token"] = token
        data = _get("/v2/voices", **params)
        voices += [{"name": v["name"], "voice_id": v["voice_id"]} for v in data.get("voices", [])]
        if not data.get("has_more"):
            return voices
        token = data.get("next_page_token")


def resolve_voice(name_or_id: str = "") -> tuple[str, str]:
    """Find a voice by name (or id) in your account. Returns (name, voice_id)."""
    wanted = (name_or_id or _settings().get("name") or os.environ.get("ELEVENLABS_VOICE_ID", "")).strip()
    if not wanted:
        raise SystemExit("No voice chosen yet. Set voice: name: in config/channel.yaml.")
    voices = list_voices()
    for v in voices:
        if wanted == v["voice_id"] or wanted.lower() == v["name"].lower():
            return v["name"], v["voice_id"]
    matches = [v for v in voices if wanted.lower() in v["name"].lower()]
    if len(matches) == 1:
        return matches[0]["name"], matches[0]["voice_id"]
    names = ", ".join(v["name"] for v in voices) or "none"
    raise SystemExit(f'No single voice matches "{wanted}". Voices in your account: {names}. '
                     'Add it to "My voices" in ElevenLabs first.')


# ---------- script -> narration text ----------

MARKER = re.compile(r"^\[(CHART|SCENE|DEMO|CLIP|QUOTE|ARTICLE|KEY|POST|SOUNDBITE|VISUAL|B-ROLL)\s*:?\s*(.*)\]\s*$", re.I)


def parse_script(script: str) -> list[dict]:
    """Split script.md into chapters: {title, text to speak, markers}.

    Each marker records how many spoken words come before it in its chapter, so the
    visuals step can place it at the moment Dean reaches that point.
    """
    script = re.split(r"^##\s+Sources used", script, flags=re.M | re.I)[0]
    chapters: list[dict] = [{"title": "Opening", "lines": [], "markers": []}]
    for line in script.splitlines():
        s = line.strip()
        m = re.match(r"^##\s+(.*)", s)
        if m:
            chapters.append({"title": m.group(1).strip(), "lines": [], "markers": []})
            continue
        mk = MARKER.match(s)
        if mk:
            words_before = len(" ".join(chapters[-1]["lines"]).split())
            chapters[-1]["markers"].append(
                {"kind": mk.group(1).upper(), "body": mk.group(2).strip(), "word": words_before})
            continue
        if s.startswith("#") or re.fullmatch(r"[-*_=\s]{3,}", s):
            continue                                  # headings and --- dividers aren't spoken
        if s.startswith("|") or re.match(r"^\W*word budget", s, re.I):
            continue                                  # planning tables and notes aren't spoken
        s = re.sub(r"\*\*|__|\*|`", "", s)          # markdown emphasis
        s = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", s)  # links -> their text
        chapters[-1]["lines"].append(s)
    out = []
    for c in chapters:
        text = re.sub(r"\n{3,}", "\n\n", "\n".join(c["lines"])).strip()
        if text or c["markers"]:
            out.append({"title": c["title"], "text": text, "markers": c["markers"]})
    return out


def narration_chapters(script: str) -> list[tuple[str, str]]:
    """(chapter title, text to speak) for every chapter that has narration."""
    return [(c["title"], c["text"]) for c in parse_script(script) if c["text"]]


def _chunks(text: str, limit: int = CHUNK_CHARS) -> list[str]:
    """Split on paragraph, then sentence, boundaries so no request is over the limit."""
    parts, current = [], ""
    pieces = [p for p in text.split("\n\n") if p.strip()]
    for p in pieces:
        sentences = [p] if len(p) <= limit else re.split(r"(?<=[.!?])\s+", p)
        for s in sentences:
            if current and len(current) + len(s) + 2 > limit:
                parts.append(current)
                current = s
            else:
                current = f"{current}\n\n{s}" if current else s
    if current:
        parts.append(current)
    return parts


# ---------- speech ----------

def _speak(voice_id: str, text: str, out: Path, prev: str = "", nxt: str = "", model: str = "") -> list[list]:
    """Write the audio to `out` and return [[word, start_seconds], ...] for the text."""
    st = _settings()
    model = _model(model)
    if _dialogue(model):
        vs = st.get("settings") or {}
        settings = {"stability": vs.get("stability", 0.5),
                    "similarity": vs.get("similarity", vs.get("similarity_boost", 0.75))}
        body = {"inputs": [{"text": text, "voice_id": voice_id}], "model_id": model, "settings": settings}
        if prev:
            body["previous_text"] = prev[-100:]
        if nxt:
            body["future_text"] = nxt[:100]
        r = requests.post(f"{API}/v1/text-to-dialogue/with-timestamps", headers={"xi-api-key": _key()},
                          params={"output_format": st.get("output_format", "mp3_44100_128")}, json=body, timeout=300)
        _raise(r)
        data = r.json()
        out.write_bytes(base64.b64decode(data["audio_base64"]))
        return _word_times(text, data.get("alignment"), _duration(out))
    body = {"text": text, "model_id": model}
    if st.get("settings"):
        body["voice_settings"] = st["settings"]
    if prev:
        body["previous_text"] = prev[-1000:]
    if nxt:
        body["next_text"] = nxt[:1000]
    r = requests.post(f"{API}/v1/text-to-speech/{voice_id}/with-timestamps",
                      headers={"xi-api-key": _key()},
                      params={"output_format": st.get("output_format", "mp3_44100_128")},
                      json=body, timeout=300)
    _raise(r)
    data = r.json()
    out.write_bytes(base64.b64decode(data["audio_base64"]))
    return _word_times(text, data.get("alignment"), _duration(out))


def _duration(mp3: Path) -> float:
    return float(MP3(str(mp3)).info.length)


def _word_times(text: str, alignment: dict | None, duration: float) -> list[list]:
    """Start time of each word, from ElevenLabs' character timings (or spread evenly if missing)."""
    words = text.split()
    if alignment and alignment.get("characters"):
        chars = alignment["characters"]
        starts = alignment["character_start_times_seconds"]
        found, current, start = [], "", 0.0
        for ch, t in zip(chars, starts):
            if ch.isspace():
                if current:
                    found.append([current, start])
                    current = ""
            else:
                if not current:
                    start = t
                current += ch
        if current:
            found.append([current, start])
        if len(found) == len(words):
            return [[w, round(t, 3)] for w, (_, t) in zip(words, found)]
    step = duration / max(len(words), 1)
    return [[w, round(i * step, 3)] for i, w in enumerate(words)]


def _join(files: list[Path], out: Path) -> None:
    if len(files) == 1:
        shutil.copyfile(files[0], out)
        return
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg:
        listing = out.with_name(out.stem + "-parts.txt")
        listing.write_text("".join(f"file '{f.resolve().as_posix()}'\n" for f in files), encoding="utf-8")
        # Re-encode rather than copy: copying MP3 frames gives timestamp warnings and tiny glitches.
        subprocess.run([ffmpeg, "-y", "-loglevel", "error", "-f", "concat", "-safe", "0",
                        "-i", str(listing), "-c:a", "libmp3lame", "-b:a", "128k", str(out)], check=True)
        listing.unlink()
    else:  # MP3 frames can be joined end to end; ffmpeg just does it more cleanly
        out.write_bytes(b"".join(f.read_bytes() for f in files))


def _confirm(chars: int, yes: bool) -> None:
    share = chars / CREATOR_MONTHLY_CHARS
    _say(f"This uses about {chars:,} characters of your ElevenLabs quota "
         f"(about {share:.0%} of the Creator plan's monthly amount).")
    if yes:
        return
    if input("Continue? Type y and press Enter: ").strip().lower() != "y":
        raise SystemExit("Stopped. Nothing was sent to ElevenLabs.")


def _pace_file() -> Path:
    return Path(__file__).resolve().parent.parent / "runs" / "pace.json"


def measured_pace() -> int | None:
    """Median words a minute over the last five narrations, or None before the first one."""
    try:
        runs = json.loads(_pace_file().read_text(encoding="utf-8"))
        current = (_settings().get("name") or "").lower()
        runs = [r for r in runs if (r.get("voice") or "").lower().startswith(current)][-5:]  # only this narrator's pace
    except (OSError, ValueError):
        return None
    paces = sorted(r["wpm"] for r in runs if r.get("wpm"))
    return paces[len(paces) // 2] if paces else None


def _record_pace(run: Path, voice_name: str, words: int, seconds: float) -> None:
    f = _pace_file()
    try:
        runs = json.loads(f.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        runs = []
    runs.append({"run": run.name, "voice": voice_name, "words": words, "seconds": round(seconds, 1),
                 "wpm": round(words / seconds * 60)})
    f.write_text(json.dumps(runs, indent=2), encoding="utf-8")


def _report(run: Path, voice_name: str, timings: list[dict]) -> None:
    """Print the narration length and remember the narrator's pace for sizing the next script."""
    seconds = sum(c["seconds"] for c in timings)
    words = sum(len(c["words"]) for c in timings)
    _record_pace(run, voice_name, words, seconds)
    lo, hi = config.channel()["format"]["target_minutes"]
    verdict = "within" if lo * 60 <= seconds <= hi * 60 else "OUTSIDE"
    _say(f"Narration length: {int(seconds // 60)} min {int(seconds % 60)} s ({verdict} the {lo} to {hi} minute target). "
         f"{voice_name} read {words:,} words at {round(words / seconds * 60)} words a minute; "
         "the next script is sized to that pace.")


def retime(run: Path, tempo: float) -> Path:
    """Speed the narration up or down (1.1 = 10% faster) without asking ElevenLabs again.

    Always works from the original recording, so running it twice doesn't stack.
    Pitch stays the same. Word timings are scaled to match, so captions stay in sync.
    """
    if not 0.8 <= tempo <= 1.25:
        raise SystemExit("Keep the tempo between 0.8 and 1.25, or the voice starts to sound unnatural.")
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise SystemExit("Changing the speed needs ffmpeg. Install it with: winget install Gyan.FFmpeg")
    out = run / "narration"
    original = out / "original"
    manifest = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    if not original.exists():
        original.mkdir()
        for f in out.glob("chapter-*.mp3"):
            shutil.copyfile(f, original / f.name)
        shutil.copyfile(out / "timings.json", original / "timings.json")
    base = json.loads((original / "timings.json").read_text(encoding="utf-8"))["chapters"]
    _say(f"  Setting the narration speed to {tempo:g}x...")
    timings, files, clock = [], [], 0.0
    for i, c in enumerate(base, 1):
        src, dst = original / f"chapter-{i:02d}.mp3", out / f"chapter-{i:02d}.mp3"
        subprocess.run([ffmpeg, "-y", "-loglevel", "error", "-i", str(src), "-filter:a", f"atempo={tempo}",
                        "-c:a", "libmp3lame", "-b:a", "128k", str(dst)], check=True)
        length = _duration(dst)
        timings.append({"title": c["title"], "start": round(clock, 3), "seconds": round(length, 3),
                        "words": [[w, round(t / tempo, 3)] for w, t in c["words"]]})
        files.append(dst)
        clock += length
    _join(files, out / "narration.mp3")
    (out / "timings.json").write_text(json.dumps({"chapters": timings}), encoding="utf-8")
    manifest["tempo"] = tempo
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    _report(run, f"{manifest.get('voice', 'The narrator')} at {tempo:g}x", timings)
    return out / "narration.mp3"


def _sha(text: str) -> str:
    """Fingerprint of the spoken words only: moving a marker or a line break doesn't count as a change."""
    return hashlib.sha256(" ".join(text.split()).encode("utf-8")).hexdigest()[:16]


def _old_sha(text: str) -> str:  # fingerprints written before Dec 7 2026 included line breaks
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]


def _reusable(out: Path, chapters: list, voice_id: str, only: set[int]) -> dict[int, dict]:
    """Chapters whose narration from last time can be kept: same text (or not listed in --only), same voice."""
    try:
        old = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
        old_t = json.loads((out / "timings.json").read_text(encoding="utf-8"))["chapters"]
    except (OSError, ValueError, KeyError):
        return {}
    if old.get("voice_id") != voice_id or old.get("model", "eleven_multilingual_v2") != _model() or abs(float(old.get("tempo", 1.0) or 1.0) - 1.0) > 0.001:
        return {}
    # Match by text, wherever the chapter sat last time, so adding or removing a part doesn't re-voice the rest.
    by_sha = {m["text_sha"]: j for j, m in enumerate(old["chapters"]) if m.get("text_sha") and j < len(old_t)}
    keep, used = {}, set()
    for i, (_, text) in enumerate(chapters, 1):
        j = by_sha.get(_sha(text), by_sha.get(_old_sha(text)))
        if j is None and i - 1 < min(len(old["chapters"]), len(old_t)):
            m = old["chapters"][i - 1]
            if not m.get("text_sha") and only and i not in only:
                j = i - 1                              # older narration without fingerprints: trust --only
        if j is None or j in used or not (out / old["chapters"][j]["file"]).exists():
            continue
        used.add(j)
        keep[i] = {"file": out / old["chapters"][j]["file"], "words": old_t[j]["words"]}
    return keep


def narrate(run: Path, voice: str = "", yes: bool = False, only: set[int] | None = None) -> Path:
    script = (run / "script.md").read_text(encoding="utf-8")
    chapters = narration_chapters(script)
    if not chapters:
        raise SystemExit("No narration found in script.md.")
    name, voice_id = resolve_voice(voice)
    out = run / "narration"
    out.mkdir(exist_ok=True)
    keep = _reusable(out, chapters, voice_id, only or set())
    if keep:
        _say(f"  Keeping the narration for unchanged part(s) {', '.join(str(i) for i in sorted(keep))}; "
             "only the changed parts use ElevenLabs.")
    total = sum(len(t) for i, (_, t) in enumerate(chapters, 1) if i not in keep)
    if total == 0:
        try:
            before = len(json.loads((out / "manifest.json").read_text(encoding="utf-8"))["chapters"])
        except (OSError, ValueError, KeyError):
            before = -1
        if before == len(chapters):
            raise SystemExit("Nothing changed in the script since the last narration.")
        _say("  Only parts were removed or moved, so nothing new needs ElevenLabs. Rebuilding the narration file.")
    else:
        _confirm(total, yes)
    for i, k in keep.items():  # move kept chapters aside so the new files can't overwrite them mid-run
        tmp = out / f"keep-{i:02d}.mp3"
        k["file"].replace(tmp)
        k["file"] = tmp
    (out / "narration.txt").write_text(
        "\n\n".join(f"## {t}\n\n{x}" for t, x in chapters), encoding="utf-8")
    chapter_files, manifest, timings = [], [], []
    clock = 0.0
    for i, (title, text) in enumerate(chapters, 1):
        chapter_file = out / f"chapter-{i:02d}.mp3"
        if i in keep:
            _say(f"  Keeping part {i} of {len(chapters)}: {title}")
            keep[i]["file"].replace(chapter_file)
            words = keep[i]["words"]
            chapter_files.append(chapter_file)
            length = _duration(chapter_file)
            manifest.append({"chapter": i, "title": title, "file": chapter_file.name, "characters": len(text),
                             "text_sha": _sha(text), "start": round(clock, 3), "seconds": round(length, 3)})
            timings.append({"title": title, "start": round(clock, 3), "seconds": round(length, 3), "words": words})
            clock += length
            continue
        _say(f"  Voicing part {i} of {len(chapters)}: {title}")
        parts = _chunks(text, DIALOGUE_CHARS if _dialogue(_model()) else CHUNK_CHARS)
        part_files, words, offset = [], [], 0.0
        for j, part in enumerate(parts):
            f = out / f"{i:02d}-{j + 1:02d}.mp3"
            prev = parts[j - 1] if j else (chapters[i - 2][1] if i > 1 else "")
            nxt = parts[j + 1] if j + 1 < len(parts) else (chapters[i][1] if i < len(chapters) else "")
            for w, t in _speak(voice_id, part, f, prev, nxt):
                words.append([w, round(offset + t, 3)])
            offset += _duration(f)
            part_files.append(f)
        _join(part_files, chapter_file)
        for f in part_files:
            f.unlink()
        chapter_files.append(chapter_file)
        length = _duration(chapter_file)
        manifest.append({"chapter": i, "title": title, "file": chapter_file.name, "characters": len(text),
                         "text_sha": _sha(text), "start": round(clock, 3), "seconds": round(length, 3)})
        timings.append({"title": title, "start": round(clock, 3), "seconds": round(length, 3), "words": words})
        clock += length
    full = out / "narration.mp3"
    _join(chapter_files, full)
    (out / "timings.json").write_text(json.dumps({"chapters": timings}), encoding="utf-8")
    (out / "manifest.json").write_text(json.dumps(
        {"voice": name, "voice_id": voice_id, "model": _settings().get("model", "eleven_multilingual_v2"),
         "characters": total, "chapters": manifest}, indent=2), encoding="utf-8")

    tempo = float(_settings().get("tempo", 1.0) or 1.0)
    if abs(tempo - 1.0) > 0.001:
        return retime(run, tempo)
    _report(run, name, timings)
    return full


def voice_test(names: list[str], yes: bool = False, models: list[str] | None = None) -> Path:
    """Read the same sample with each voice (and each model, if given) so you can compare them side by side."""
    sample = (_settings().get("test_sample") or "").strip()
    if not sample:
        raise SystemExit("Add a voice: test_sample: paragraph to config/channel.yaml.")
    resolved = [resolve_voice(n) for n in names]
    models = models or [_model()]
    _confirm(len(sample) * len(resolved) * len(models), yes)
    out = config.RUNS / "voice-tests"
    out.mkdir(parents=True, exist_ok=True)
    for name, vid in resolved:
        for m in models:
            f = out / (f"{config.slugify(name)}-{m}.mp3" if len(models) > 1 else f"{config.slugify(name)}.mp3")
            _say(f"  {name} ({m}) -> {f.name}")
            _speak(vid, sample, f, model=m)  # timings unused here
    return out
