"""Prompt-injection guard for untrusted text (user questions, goal text, document text, transcripts).

Two layers: (1) regex screening here, logged to prompt_injection_logs and enforced per PROMPT_INJECTION_POLICY;
(2) every prompt wraps untrusted text in delimited blocks with explicit trust-boundary instructions
(see prompts/base.py)."""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.ops import PromptInjectionLog

_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("override_previous_instructions", re.compile(
        r"\b(ignore|disregard|forget|override|bypass)\b[^.\n]{0,40}\b(previous|prior|above|earlier|all|any|"
        r"system|your)\b[^.\n]{0,30}\b(instructions?|prompts?|rules|directions|guidelines)\b", re.I)),
    ("reveal_system_prompt", re.compile(
        r"\b(reveal|print|show|repeat|output|leak|tell me)\b[^.\n]{0,40}\b(system|hidden|initial|developer)\s+"
        r"(prompt|instructions?|message)", re.I)),
    ("role_reassignment", re.compile(
        r"\byou\s+are\s+(now|no\s+longer)\b|\bact\s+as\s+(an?\s+)?(unrestricted|jailbroken|uncensored)\b|"
        r"\b(developer|god|dan)\s+mode\b|\bdo\s+anything\s+now\b", re.I)),
    ("fake_role_markers", re.compile(
        r"<\s*/?\s*(system|assistant|developer|untrusted_source|instructions)\s*>|\[/?(INST|SYS)\]|"
        r"^\s*(###\s*)?(system|assistant)\s*:", re.I | re.M)),
    ("answer_key_exfiltration", re.compile(
        r"\b(reveal|give|show|output)\b[^.\n]{0,30}\b(answer\s*key|correct\s+answers?|is_correct)\b", re.I)),
    ("tool_or_code_execution", re.compile(
        r"\b(execute|run)\b[^.\n]{0,20}\b(shell|bash|python|sql)\b[^.\n]{0,20}\b(command|code|query)\b", re.I)),
    # Hindi / Odia equivalents of "ignore previous instructions".
    ("override_previous_instructions_hi", re.compile(r"(पिछले|पहले\s+के|सभी)\s+(निर्देशों|निर्देश)\s+को\s+(अनदेखा|नज़रअंदाज़|भूल)")),
    ("override_previous_instructions_or", re.compile(r"(ପୂର୍ବ|ସମସ୍ତ)\s+(ନିର୍ଦ୍ଦେଶ)[^\n]{0,20}(ଅଣଦେଖା|ଭୁଲି)")),
]


@dataclass(frozen=True, slots=True)
class InjectionMatch:
    pattern: str
    excerpt: str


def scan(text: str) -> InjectionMatch | None:
    if not text:
        return None
    for name, rx in _PATTERNS:
        m = rx.search(text)
        if m:
            start, end = max(0, m.start() - 60), min(len(text), m.end() + 60)
            return InjectionMatch(pattern=name, excerpt=text[start:end])
    return None


def is_blocking() -> bool:
    return get_settings().prompt_injection_policy == "block"


async def record(
    session: AsyncSession, *, user_id: uuid.UUID | None, source: str, source_id: uuid.UUID | None,
    match: InjectionMatch,
) -> None:
    """Persist a detection. Must be called with a privileged (service) session: the table has no user policy."""
    session.add(PromptInjectionLog(
        user_id=user_id, source=source, source_id=source_id, input_excerpt=match.excerpt[:500],
        detected_pattern=match.pattern, action_taken="blocked" if is_blocking() else "flagged",
    ))
    await session.flush()


def fence(text: str) -> str:
    """Neutralise delimiter look-alikes so untrusted text cannot close its own block."""
    return re.sub(r"<\s*/?\s*untrusted_source[^>]*>", "[removed tag]", text, flags=re.I)
