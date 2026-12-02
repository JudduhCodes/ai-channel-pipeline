"""Step 4: turn a script into narration with ElevenLabs.

    python -m pipeline voices                      # list the voices in your ElevenLabs account
    python -m pipeline voice-test "Name A" "Name B"  # same sample read by each voice, to compare
    python -m pipeline voice runs/<folder>         # narrate script.md -> narration/

Settings live under `voice:` in config/channel.yaml. The API key goes in .env.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
from pathlib import Path

import requests

from . import config
from .llm import _say

API = "https://api.elevenlabs.io"
CHUNK_CHARS = 2500        # well under every model's per-request limit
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

def narration_chapters(script: str) -> list[tuple[str, str]]:
    """Split script.md into (chapter title, text to speak). Drops markers, headings and sources."""
    script = re.split(r"^##\s+Sources used", script, flags=re.M | re.I)[0]
    chapters: list[tuple[str, list[str]]] = [("Opening", [])]
    for line in script.splitlines():
        s = line.strip()
        m = re.match(r"^##\s+(.*)", s)
        if m:
            chapters.append((m.group(1).strip(), []))
            continue
        if s.startswith("#") or re.match(r"^\[(CHART|DEMO|CLIP|QUOTE|VISUAL|B-ROLL)\b", s, re.I):
            continue
        s = re.sub(r"\*\*|__|\*|`", "", s)          # markdown emphasis
        s = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", s)  # links -> their text
        chapters[-1][1].append(s)
    out = []
    for title, lines in chapters:
        text = re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()
        if text:
            out.append((title, text))
    return out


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

def _speak(voice_id: str, text: str, out: Path, prev: str = "", nxt: str = "") -> None:
    st = _settings()
    body = {"text": text, "model_id": st.get("model", "eleven_multilingual_v2")}
    if st.get("settings"):
        body["voice_settings"] = st["settings"]
    if prev:
        body["previous_text"] = prev[-1000:]
    if nxt:
        body["next_text"] = nxt[:1000]
    r = requests.post(f"{API}/v1/text-to-speech/{voice_id}",
                      headers={"xi-api-key": _key(), "accept": "audio/mpeg"},
                      params={"output_format": st.get("output_format", "mp3_44100_128")},
                      json=body, timeout=300)
    _raise(r)
    out.write_bytes(r.content)


def _join(files: list[Path], out: Path) -> None:
    if len(files) == 1:
        shutil.copyfile(files[0], out)
        return
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg:
        listing = out.with_name(out.stem + "-parts.txt")
        listing.write_text("".join(f"file '{f.resolve().as_posix()}'\n" for f in files), encoding="utf-8")
        subprocess.run([ffmpeg, "-y", "-loglevel", "error", "-f", "concat", "-safe", "0",
                        "-i", str(listing), "-c", "copy", str(out)], check=True)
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


def narrate(run: Path, voice: str = "", yes: bool = False) -> Path:
    script = (run / "script.md").read_text(encoding="utf-8")
    chapters = narration_chapters(script)
    if not chapters:
        raise SystemExit("No narration found in script.md.")
    name, voice_id = resolve_voice(voice)
    total = sum(len(t) for _, t in chapters)
    _confirm(total, yes)

    out = run / "narration"
    out.mkdir(exist_ok=True)
    (out / "narration.txt").write_text(
        "\n\n".join(f"## {t}\n\n{x}" for t, x in chapters), encoding="utf-8")
    chapter_files, manifest = [], []
    for i, (title, text) in enumerate(chapters, 1):
        _say(f"  Voicing part {i} of {len(chapters)}: {title}")
        parts = _chunks(text)
        part_files = []
        for j, part in enumerate(parts):
            f = out / f"{i:02d}-{j + 1:02d}.mp3"
            prev = parts[j - 1] if j else (chapters[i - 2][1] if i > 1 else "")
            nxt = parts[j + 1] if j + 1 < len(parts) else (chapters[i][1] if i < len(chapters) else "")
            _speak(voice_id, part, f, prev, nxt)
            part_files.append(f)
        chapter_file = out / f"chapter-{i:02d}.mp3"
        _join(part_files, chapter_file)
        for f in part_files:
            f.unlink()
        chapter_files.append(chapter_file)
        manifest.append({"chapter": i, "title": title, "file": chapter_file.name, "characters": len(text)})
    full = out / "narration.mp3"
    _join(chapter_files, full)
    (out / "manifest.json").write_text(json.dumps(
        {"voice": name, "voice_id": voice_id, "model": _settings().get("model", "eleven_multilingual_v2"),
         "characters": total, "chapters": manifest}, indent=2), encoding="utf-8")
    return full


def voice_test(names: list[str], yes: bool = False) -> Path:
    """Read the same sample with each voice so you can compare them side by side."""
    sample = (_settings().get("test_sample") or "").strip()
    if not sample:
        raise SystemExit("Add a voice: test_sample: paragraph to config/channel.yaml.")
    resolved = [resolve_voice(n) for n in names]
    _confirm(len(sample) * len(resolved), yes)
    out = config.RUNS / "voice-tests"
    out.mkdir(parents=True, exist_ok=True)
    for name, vid in resolved:
        f = out / f"{config.slugify(name)}.mp3"
        _say(f"  {name} -> {f.name}")
        _speak(vid, sample, f)
    return out
