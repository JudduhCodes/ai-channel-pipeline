"""Quiet background music under the narration.

The channel's tracks live in one folder (set under `music:` in config/channel.yaml). Each video
takes the tracks in turn, starting at a different one per video, crossfaded so the bed never stops.
The bed is levelled so builds and drops don't jump out, set well under the voice, and pushed down
further whenever Dean or a sound effect is playing. It comes in with the title card (so it is already there when the narrator starts) intro and comes up
a little on the closing "Case closed" screen.

Tracks that need a credit (Creative Commons) carry it in the config, and the package step puts
that credit in the description automatically.
"""

from __future__ import annotations

import hashlib
import json
import shutil
import subprocess
from pathlib import Path

from . import config
from .llm import _say

FADE = 4.0  # seconds of crossfade between tracks


def settings() -> dict:
    return config.channel().get("music") or {}


def folder() -> Path | None:
    f = settings().get("folder")
    if not f:
        return None
    p = Path(f)
    return p if p.is_absolute() else (config.ROOT / p).resolve()


def _length(path: Path) -> float:
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                         capture_output=True, text=True, check=True).stdout
    return float(out.strip())


def pick(run: Path, seconds: float) -> list[dict]:
    """Which tracks this video uses, in order, enough to cover `seconds`. Empty if music is off or missing."""
    s, where = settings(), folder()
    tracks = [t for t in (s.get("tracks") or []) if t.get("file")]
    if not tracks or where is None or not shutil.which("ffprobe"):
        return []
    tracks = [dict(t, path=where / t["file"]) for t in tracks]
    missing = [t["file"] for t in tracks if not t["path"].exists()]
    if missing:
        _say(f"  Music: couldn't find {', '.join(missing)} in {where}; using the others.")
    tracks = [t for t in tracks if t["path"].exists()]
    if not tracks:
        return []
    first = int(hashlib.md5(run.name.encode()).hexdigest(), 16) % len(tracks)  # a different start per video
    order, total, i = [], 0.0, first
    while total < seconds + 1:
        t = tracks[i % len(tracks)]
        skip = lead_in(t["path"])
        order.append({"file": t["file"], "credit": t.get("credit", ""), "path": str(t["path"]), "skip": skip})
        total += _length(t["path"]) - skip - FADE
        i += 1
        if i - first > 50:
            break
    return order


def lead_in(path: Path) -> float:
    """Seconds of quiet build-up at the start of a track: where it first gets within 4 dB of its overall level.
    The bed starts there, so the music is present from the first line of narration."""
    out = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-loglevel", "verbose", "-t", "90", "-i", str(path), "-af",
                          "ebur128=framelog=verbose", "-f", "null", "-"], capture_output=True, text=True).stderr
    whole, frames = None, []
    for line in out.splitlines():
        if " t: " in line and " S: " in line:
            try:
                t = float(line.split(" t: ")[1].split()[0])
                st = float(line.split(" S: ")[1].split()[0])
            except (IndexError, ValueError):
                continue
            frames.append((t, st))
        elif line.strip().startswith("I:"):
            whole = float(line.split("I:")[1].split("LUFS")[0])
    if whole is None:
        return 0.0
    for t, st in frames:
        if t >= 3 and st >= whole - 4:
            return max(0.0, round(t - 3, 1))  # short-term loudness looks 3 s back
    return 0.0


def credits(order: list[dict]) -> list[str]:
    seen, out = set(), []
    for t in order:
        c = (t.get("credit") or "").strip()
        if c and c not in seen:
            seen.add(c)
            out.append(c)
    return out


def graph(n: int, intro: float, outro: float, length: float, voice: float, skips: list[float] | None = None) -> str:
    """The ffmpeg filter: input 0 is the video, inputs 1..n the tracks in order. Output label [out]."""
    s = settings()
    level = float(s.get("level_db", -20))   # bed loudness compared with the video's own sound
    duck = float(s.get("duck_db", 8))       # extra dip while there's voice or a sound effect
    skips = skips or [0.0] * n
    trim = lambda k: f"atrim=start={skips[k - 1]:.2f},asetpts=PTS-STARTPTS," if skips[k - 1] else ""
    chain = f"[1:a]{trim(1)}aresample=48000,aformat=channel_layouts=stereo[m1];"
    last = "m1"
    for k in range(2, n + 1):
        chain += f"[{k}:a]{trim(k)}aresample=48000,aformat=channel_layouts=stereo[r{k}];"
        chain += f"[{last}][r{k}]acrossfade=d={FADE}:c1=tri:c2=tri[m{k}];"
        last = f"m{k}"
    body_end = max(intro + 1, length - outro)
    lift = min(6.0, duck * 0.75)
    # Speech sits about 13 dB above this threshold, so this ratio takes about `duck` dB off the bed.
    threshold = 10 ** ((voice - 10) / 20)
    ratio = 1 / max(0.05, 1 - min(duck, 12) / 13)
    # Level the bed (so swells and drops even out), set it under the voice, fade in after the intro,
    # lift it on the outro (no voice there), fade out at the very end, and dip it under speech.
    chain += (f"[{last}]atrim=0:{length:.3f},loudnorm=I={voice + level:.1f}:LRA=5:TP=-6,aresample=48000,"
              f"volume='if(gte(t,{body_end:.3f}),{10 ** (lift / 20):.4f},1)':eval=frame,"
              f"afade=t=in:st=0:d=1,afade=t=out:st={max(0, length - 4):.3f}:d=4[bed];"
              f"[0:a]aresample=48000,aformat=channel_layouts=stereo,asplit[v][sc];"
              f"[bed][sc]sidechaincompress=threshold={threshold:.5f}:ratio={ratio:.2f}:attack=40:release=700:makeup=1[ducked];"
              f"[v][ducked]amix=inputs=2:duration=first:normalize=0[out]")
    return chain


def mix(video: Path, order: list[dict], intro: float, outro: float) -> bool:
    """Lay the music bed under the finished video's sound. Returns False (video untouched) if anything fails."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg or not order:
        return False
    length = _length(video)
    voice = _measure(ffmpeg, video)
    inputs = []
    for t in order:
        inputs += ["-i", t["path"]]
    tmp = video.with_name(video.stem + ".music.mp4")
    cmd = [ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-i", str(video), *inputs,
           "-filter_complex", graph(len(order), intro, outro, length, voice, [t.get("skip", 0.0) for t in order]), "-map", "0:v", "-map", "[out]",
           "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", str(tmp)]
    try:
        subprocess.run(cmd, check=True)
    except (OSError, subprocess.CalledProcessError) as e:
        _say(f"  Couldn't add the music ({e}); the video is fine, just without it.")
        tmp.unlink(missing_ok=True)
        return False
    tmp.replace(video)
    return True


def _measure(ffmpeg: str, video: Path) -> float:
    """Integrated loudness (LUFS) of the video's sound as rendered: voice plus sound effects."""
    out = subprocess.run([ffmpeg, "-hide_banner", "-nostats", "-i", str(video), "-vn", "-af", "ebur128", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    vals = [l.split("I:")[1].split("LUFS")[0] for l in out.splitlines() if l.strip().startswith("I:")]
    try:
        return float(vals[-1])
    except (IndexError, ValueError):
        return -16.0


def save_credits(run: Path, order: list[dict]) -> None:
    (run / "video" / "music.json").write_text(json.dumps(
        [{"file": t["file"], "credit": t.get("credit", "")} for t in order], indent=2), encoding="utf-8")


def add_to_finished(run: Path) -> Path:
    """Put music under a video that's already rendered, without rendering it again (about a minute).
    The original is kept as <name>-no-music.mp4, so running this twice never stacks two music beds."""
    import shutil as _sh
    from . import visuals
    out_dir = run / "video"
    plan = json.loads((out_dir / "scenes.json").read_text(encoding="utf-8"))
    videos = [p for p in out_dir.glob("*.mp4") if not p.stem.endswith(("-draft", "-no-music", ".music", ".loud"))]
    if not videos:
        raise SystemExit(f"No finished video in {out_dir}. Render it first: python -m pipeline visuals {run}")
    video = max(videos, key=lambda p: p.stat().st_mtime)
    clean = video.with_name(video.stem + "-no-music.mp4")
    if not clean.exists():
        _sh.copyfile(video, clean)
    _sh.copyfile(clean, video)
    total = plan["duration"] + plan.get("intro", 0) + plan.get("outro", 0)
    tracks = pick(run, total)
    if not tracks:
        raise SystemExit("No music tracks found. Check the music: section in config/channel.yaml and the Music folder.")
    _say("Adding the background music: " + ", ".join(dict.fromkeys(t["file"].rsplit(".", 1)[0] for t in tracks)))
    if not mix(video, tracks, plan.get("intro", 0), plan.get("outro", 0)):
        raise SystemExit("The music couldn't be added; the video is unchanged.")
    save_credits(run, tracks)
    visuals._loudness(video)
    return video
