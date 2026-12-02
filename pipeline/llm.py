"""Thin wrapper around the Claude API used by every step.

- Model: Claude Opus 5.5, with server-side refusal fallbacks enabled ("default").
- Long calls stream, so they don't hit HTTP timeouts.
- Web research uses Anthropic's server-side web search and web fetch tools.
"""

from __future__ import annotations

import sys
from typing import TypeVar

import anthropic
from pydantic import BaseModel

MODEL = "claude-opus-5-5"
FALLBACK_BETA = "server-side-fallback-2026-07-01"
WEB_TOOLS = [
    {"type": "web_search_20260209", "name": "web_search", "max_uses": 15},
    {"type": "web_fetch_20260209", "name": "web_fetch", "max_uses": 15},
]
MAX_CONTINUATIONS = 5

T = TypeVar("T", bound=BaseModel)

_client: anthropic.Anthropic | None = None


def client() -> anthropic.Anthropic:
    global _client
    if _client is None:
        _client = anthropic.Anthropic()  # reads ANTHROPIC_API_KEY from .env / environment
    return _client


class RefusedError(RuntimeError):
    pass


def _text(message) -> str:
    return "".join(b.text for b in message.content if b.type == "text")


def _check(message) -> None:
    if message.stop_reason == "refusal":
        details = getattr(message, "stop_details", None)
        raise RefusedError(f"Claude declined this request: {details}")
    if message.stop_reason == "max_tokens":
        raise RuntimeError("Output hit max_tokens; raise the limit or narrow the request.")


def _say(text: str) -> None:
    print(text, file=sys.stderr, flush=True)


def _show_progress(stream) -> None:
    """Print a line as Claude starts each stage, so a long run never looks frozen."""
    last = None
    for event in stream:
        if event.type != "content_block_start":
            continue
        block = event.content_block
        if block.type == "server_tool_use":
            label = "Searching the web..." if block.name == "web_search" else "Reading a page..."
        elif block.type == "thinking":
            label = "Thinking..."
        elif block.type == "text":
            label = "Writing..."
        else:
            continue
        if label != last or block.type == "server_tool_use":
            _say("  " + label)
        last = label


def write(system: str, user: str, *, effort: str = "high", web: bool = False,
          max_tokens: int = 64000) -> str:
    """Run one task and return the text. With web=True, Claude can search and read pages."""
    messages: list = [{"role": "user", "content": user}]
    for _ in range(MAX_CONTINUATIONS + 1):
        with client().beta.messages.stream(
            model=MODEL,
            max_tokens=max_tokens,
            system=system,
            messages=messages,
            **({"tools": WEB_TOOLS} if web else {}),
            thinking={"type": "adaptive"},
            output_config={"effort": effort},
            betas=[FALLBACK_BETA],
            fallbacks="default",
        ) as stream:
            _show_progress(stream)
            message = stream.get_final_message()
        if message.stop_reason == "pause_turn":
            # A long server-side tool turn paused; send it back so the server continues.
            messages.append({"role": "assistant", "content": message.content})
            continue
        _check(message)
        return _text(message)
    raise RuntimeError("Web research kept pausing; try again or narrow the topic.")


def extract(schema: type[T], system: str, user: str, *, effort: str = "medium") -> T:
    """Turn free text into a validated pydantic object (structured output, no tools)."""
    response = client().beta.messages.parse(
        model=MODEL,
        max_tokens=16000,
        system=system,
        messages=[{"role": "user", "content": user}],
        thinking={"type": "adaptive"},
        output_config={"effort": effort},
        output_format=schema,
        betas=[FALLBACK_BETA],
        fallbacks="default",
    )
    _check(response)
    return response.parsed_output
