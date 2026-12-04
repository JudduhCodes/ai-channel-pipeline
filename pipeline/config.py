"""Loads channel settings, prompts and paths."""

from __future__ import annotations

import re
from datetime import date
from pathlib import Path

import yaml
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
PROMPTS = ROOT / "prompts"
RUNS = ROOT / "runs"

load_dotenv(ROOT / ".env")


def channel() -> dict:
    return yaml.safe_load((ROOT / "config" / "channel.yaml").read_text(encoding="utf-8"))


def channel_brief() -> str:
    """The channel settings as plain text, for system prompts."""
    c = channel()
    lanes = "\n".join(f"- {l['label']}: {l['description']}" for l in c["lanes"])
    rules = "\n".join(f"- {r}" for r in c["guardrails"])
    avoid = "\n".join(f"- {a}" for a in c.get("avoid", []))
    lo, hi = c["format"]["target_minutes"]
    return (
        f"Channel promise: {c['promise']}\n\n"
        f"Lanes:\n{lanes}\n\n"
        f"Videos run {lo} to {hi} minutes, narrated by an AI voice.\n\n"
        f"Rules:\n{rules}\n\n"
        f"Avoid:\n{avoid}"
    )


def prompt(name: str) -> str:
    return (PROMPTS / f"{name}.md").read_text(encoding="utf-8")


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:60]


def new_run_dir(title: str) -> Path:
    d = RUNS / f"{date.today().isoformat()}-{slugify(title)}"
    d.mkdir(parents=True, exist_ok=True)
    return d
