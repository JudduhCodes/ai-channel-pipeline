"""Make the channel's sound effects from scratch (no samples, so no licensing questions).

    python tools/make_sfx.py      # writes video/public/sfx/*.wav

Needs numpy. The .wav files are committed, so you only run this to change a sound.
Every sound is short, soft and "interface-like" to match the calm Evidence look.
"""

from __future__ import annotations

import wave
from pathlib import Path

import numpy as np

SR = 48000
OUT = Path(__file__).resolve().parent.parent / "video" / "public" / "sfx"
rng = np.random.default_rng(7)


def t(sec: float) -> np.ndarray:
    return np.arange(int(SR * sec)) / SR


def env(n: int, attack: float, decay: float) -> np.ndarray:
    """Fast attack, exponential decay, in seconds."""
    x = np.arange(n) / SR
    a = np.clip(x / max(attack, 1e-4), 0, 1)
    return a * np.exp(-np.maximum(x - attack, 0) / decay)


def lowpass(x: np.ndarray, cutoff: np.ndarray | float) -> np.ndarray:
    """One-pole low-pass; cutoff can change over time (for sweeps)."""
    c = np.broadcast_to(np.asarray(cutoff, dtype=float), x.shape)
    a = 1 - np.exp(-2 * np.pi * c / SR)
    y = np.zeros_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc += a[i] * (x[i] - acc)
        y[i] = acc
    return y


def highpass(x: np.ndarray, cutoff: float) -> np.ndarray:
    return x - lowpass(x, cutoff)


def save(name: str, x: np.ndarray, peak: float = 0.8) -> None:
    x = x / (np.abs(x).max() + 1e-9) * peak
    fade = min(len(x), int(SR * 0.01))
    x[-fade:] *= np.linspace(1, 0, fade)
    data = (np.clip(x, -1, 1) * 32767).astype(np.int16)
    with wave.open(str(OUT / f"{name}.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())


def click(sec=0.03, freq=2400.0, decay=0.004) -> np.ndarray:
    n = int(SR * sec)
    noise = highpass(rng.standard_normal(n), 1500)
    tone = np.sin(2 * np.pi * freq * t(sec)[:n])
    return (0.6 * noise + 0.5 * tone) * env(n, 0.0005, decay)


def whoosh(sec=0.45, start=300.0, end=4000.0, rising=True) -> np.ndarray:
    n = int(SR * sec)
    sweep = np.geomspace(start, end, n) if rising else np.geomspace(end, start, n)
    x = lowpass(highpass(rng.standard_normal(n), 150), sweep)
    shape = np.sin(np.linspace(0, np.pi, n)) ** 2
    return x * shape


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)

    # A window or card slides in.
    save("whoosh", whoosh(0.42), 0.7)
    # A window leaves (quieter, falling).
    save("swish-out", whoosh(0.3, 200, 2500, rising=False), 0.45)

    # One key press, for labels typing out.
    save("type", click(0.035, 3200, 0.005), 0.55)

    # Typing, as a 3-second loop of uneven key presses (played for as long as text is typing).
    total = int(SR * 3.0)
    x = np.zeros(total)
    at = 0.0
    while at < 2.95:
        c = click(0.03, rng.uniform(2600, 3800), 0.004) * rng.uniform(0.5, 1.0)
        i = int(at * SR)
        x[i:i + len(c)] += c[: total - i]
        at += rng.uniform(0.05, 0.11)
    save("typing", x, 0.5)

    # Numbers counting up: a run of ticks that slows down, like the count's easing (1.5 s).
    total = int(SR * 1.5)
    x = np.zeros(total)
    times = 1.45 * (1 - (1 - np.linspace(0, 1, 22)) ** 2.2)
    for k, s in enumerate(times):
        c = click(0.025, 2000 + 40 * k, 0.003) * (0.55 + 0.45 * k / 21)
        i = int(s * SR)
        x[i:i + len(c)] += c[: total - i]
    save("count", x, 0.6)

    # A bar grows or a row appears: a soft rising blip.
    n = int(SR * 0.16)
    f = np.linspace(700, 1100, n)
    save("blip", np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, 0.004, 0.05), 0.5)

    # A marker pen sweeping over a phrase: a short, scratchy, slightly rising stroke.
    n = int(SR * 0.4)
    stroke = highpass(lowpass(rng.standard_normal(n), np.geomspace(2500, 4500, n)), 900)
    stroke *= np.sin(np.linspace(0, np.pi, n)) ** 0.6 * (1 + 0.25 * np.sin(2 * np.pi * 38 * t(0.4)[:n]))
    save("highlight", stroke, 0.45)

    # A checklist tick.
    n = int(SR * 0.22)
    tt = t(0.22)[:n]
    tick = (np.sin(2 * np.pi * 1320 * tt) + 0.4 * np.sin(2 * np.pi * 1980 * tt)) * env(n, 0.002, 0.06)
    save("check", tick, 0.5)

    # A miss: two low, short notes.
    n1, n = int(SR * 0.13), int(SR * 0.3)
    miss = np.zeros(n)
    miss[:n1] = np.sin(2 * np.pi * 420 * t(0.13)[:n1]) * env(n1, 0.003, 0.05)
    miss[n1:] = np.sin(2 * np.pi * 330 * t(0.3)[: n - n1]) * env(n - n1, 0.003, 0.07)
    save("miss", miss, 0.45)

    # The red item lands, or a stamp: a low, soft thud with a bit of paper.
    n = int(SR * 0.6)
    tt = t(0.6)[:n]
    body = np.sin(2 * np.pi * (55 + 40 * np.exp(-tt / 0.05)) * tt) * env(n, 0.002, 0.18)
    grit = lowpass(rng.standard_normal(n), 1800) * env(n, 0.001, 0.03)
    save("thud", body + 0.5 * grit, 0.85)

    # Chapter card: a low hit with a faint high shimmer.
    n = int(SR * 1.6)
    tt = t(1.6)[:n]
    low = np.sin(2 * np.pi * 73.4 * tt) * env(n, 0.005, 0.5)
    shimmer = (np.sin(2 * np.pi * 1468 * tt) + np.sin(2 * np.pi * 2202 * tt)) * env(n, 0.01, 0.35) * 0.12
    save("chapter", low + shimmer + 0.4 * whoosh(1.6, 200, 1500)[:n] * 0.3, 0.8)

    # Title intro: a slow, low swell that settles (3 s).
    n = int(SR * 3.0)
    tt = t(3.0)[:n]
    swell = np.clip(tt / 1.2, 0, 1) ** 2 * np.exp(-np.maximum(tt - 1.2, 0) / 0.9)
    drone = (np.sin(2 * np.pi * 55 * tt) + 0.5 * np.sin(2 * np.pi * 110.3 * tt) + 0.2 * np.sin(2 * np.pi * 164.8 * tt))
    air = lowpass(rng.standard_normal(n), np.geomspace(300, 2500, n)) * 0.25
    save("intro", (drone + air) * swell, 0.7)


if __name__ == "__main__":
    main()
