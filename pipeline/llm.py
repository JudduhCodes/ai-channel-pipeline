"""Thin wrapper around the Claude API used by every step.

- Model: set under `ai:` in config/channel.yaml (Claude Opus 5.5 by default), with server-side
  refusal fallbacks enabled ("default").
- Prompt caching is on, so the long web-research turns don't pay full price to re-read
  everything they've already read.
- Long calls stream, so they don't hit HTTP timeouts.
- Web research uses Anthropic's server-side web search and web fetch tools.
"""

from __future__ import annotations

import sys
from typing import TypeVar

import anthropic
from pydantic import BaseModel

MODEL = "claude-opus-5-5"  # default when channel.yaml doesn't say
FALLBACK_BETA = "server-side-fallback-2026-07-01"
MAX_CONTINUATIONS = 5

# Prices in US dollars, used only to print an estimate after each run.
# Check console.anthropic.com for the real bill.
PRICES = {  # per million tokens
    "claude-opus-5-5": {"input": 4.00, "output": 20.00, "cache_write": 5.00, "cache_read": 0.20},
    "claude-sonnet-5-5": {"input": 2.00, "output": 10.00, "cache_write": 2.50, "cache_read": 0.10},
    "claude-haiku-5-5": {"input": 0.10, "output": 0.50, "cache_write": 0.125, "cache_read": 0.01},
}
PRICE_PER_SEARCH = 0.01  # $10 per 1,000 web searches


def web_tools(searches: int, pages: int, page_tokens: int) -> list[dict]:
    """Web search and fetch, capped so a run can't read an unlimited amount.

    page_tokens limits how much of each page Claude reads (about 750 words per 1,000).
    """
    return [
        {"type": "web_search_20260209", "name": "web_search", "max_uses": searches},
        {"type": "web_fetch_20260209", "name": "web_fetch", "max_uses": pages,
         "max_content_tokens": page_tokens},
    ]


class Spend:
    """Adds up token use across every call in one pipeline run."""

    def __init__(self) -> None:
        self.input = self.output = self.cache_write = self.cache_read = self.searches = 0
        self.cost = 0.0
        self.models: set[str] = set()

    def add(self, usage, model: str = MODEL) -> None:
        p = PRICES.get(model, PRICES[MODEL])
        n = {"input": usage.input_tokens or 0, "output": usage.output_tokens or 0,
             "cache_write": getattr(usage, "cache_creation_input_tokens", 0) or 0,
             "cache_read": getattr(usage, "cache_read_input_tokens", 0) or 0}
        tools = getattr(usage, "server_tool_use", None)
        searches = (getattr(tools, "web_search_requests", 0) or 0) if tools else 0
        self.input += n["input"]
        self.output += n["output"]
        self.cache_write += n["cache_write"]
        self.cache_read += n["cache_read"]
        self.searches += searches
        self.cost += sum(n[k] * p[k] for k in n) / 1e6 + searches * PRICE_PER_SEARCH
        self.models.add(model)

    def dollars(self) -> float:
        return self.cost

    def report(self) -> str:
        read = self.input + self.cache_write + self.cache_read
        cached = f", {self.cache_read / read:.0%} of it from cache" if read else ""
        return (f"Estimated cost of this run: ${self.dollars():.2f} with {', '.join(sorted(self.models)) or MODEL} "
                f"({read:,} tokens read{cached}, {self.output:,} written, {self.searches} web searches)")


spend = Spend()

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
    """The final answer: text after the last tool call, so "I'll start by searching..." notes are left out."""
    parts: list[str] = []
    for b in message.content:
        if b.type == "text":
            parts.append(b.text)
        elif b.type != "thinking" and b.type != "redacted_thinking":
            parts = []  # a tool call or result: anything before it was a progress note
    return "".join(parts) or "".join(b.text for b in message.content if b.type == "text")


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


def model_for(step: str = "") -> str:
    """The model for a step, from `ai:` in config/channel.yaml (e.g. research_model, model)."""
    from . import config
    ai = config.channel().get("ai") or {}
    return ai.get(f"{step}_model") or ai.get("model") or MODEL


def write(system: str, user: str, *, effort: str = "high", web: list[dict] | None = None,
          max_tokens: int = 64000, step: str = "") -> str:
    """Run one task and return the text. Pass web=web_tools(...) to let Claude search and read pages."""
    model = model_for(step)
    messages: list = [{"role": "user", "content": user}]
    for _ in range(MAX_CONTINUATIONS + 1):
        with client().beta.messages.stream(
            model=model,
            cache_control={"type": "ephemeral"},
            max_tokens=max_tokens,
            system=system,
            messages=messages,
            **({"tools": web} if web else {}),
            thinking={"type": "adaptive"},
            output_config={"effort": effort},
            betas=[FALLBACK_BETA],
            fallbacks="default",
        ) as stream:
            _show_progress(stream)
            message = stream.get_final_message()
        spend.add(message.usage, model)
        if message.stop_reason == "pause_turn":
            # A long server-side tool turn paused; send it back so the server continues.
            messages.append({"role": "assistant", "content": message.content})
            continue
        _check(message)
        return _text(message)
    raise RuntimeError("Web research kept pausing; try again or narrow the topic.")


def extract(schema: type[T], system: str, user: str, *, effort: str = "medium", max_tokens: int = 16000) -> T:
    """Turn free text into a validated pydantic object (structured output, no tools)."""
    model = model_for()
    response = client().beta.messages.parse(
        model=model,
        max_tokens=max_tokens,
        system=system,
        messages=[{"role": "user", "content": user}],
        thinking={"type": "adaptive"},
        output_config={"effort": effort},
        output_format=schema,
        betas=[FALLBACK_BETA],
        fallbacks="default",
    )
    spend.add(response.usage, model)
    _check(response)
    return response.parsed_output
