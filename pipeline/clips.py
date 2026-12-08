"""Cut a soundbite out of a screen recording, so no video editor is needed."""
from __future__ import annotations

import subprocess
from pathlib import Path


def seconds(text: str) -> float:
    """'7', '7.5', '1:02.5' or '0:01:02' -> seconds."""
    total = 0.0
    for part in str(text).strip().split(":"):
        total = total * 60 + float(part)
    return total


def next_number(folder: Path) -> int:
    used = [int(p.stem.split("-")[-1]) for p in folder.glob("soundbite-*.mp4") if p.stem.split("-")[-1].isdigit()]
    return max(used, default=0) + 1


def cut(run: Path, recording: Path, start: str, end: str, number: int = 0) -> Path:
    """Copy start..end of the recording to <run>/clips/soundbite-N.mp4, with tiny fades so it doesn't click."""
    if not recording.exists():
        raise SystemExit(f"Can't find the recording: {recording}")
    a, b = seconds(start), seconds(end)
    if b <= a:
        raise SystemExit("--end must be later than --start.")
    length = b - a
    if length > 12:
        print(f"Note: that's {length:.1f} seconds. Soundbites work best at 3-6 seconds.")
    folder = run / "clips"
    folder.mkdir(parents=True, exist_ok=True)
    out = folder / f"soundbite-{number or next_number(folder)}.mp4"
    fade = min(0.08, length / 4)
    subprocess.run([
        "ffmpeg", "-y", "-loglevel", "error", "-ss", f"{a:.3f}", "-i", str(recording), "-t", f"{length:.3f}",
        "-vf", "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,fps=30",
        "-af", f"afade=t=in:d={fade:.3f},afade=t=out:st={length - fade:.3f}:d={fade:.3f}",
        "-c:v", "libx264", "-crf", "18", "-preset", "fast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k",
        str(out)], check=True)
    return out
