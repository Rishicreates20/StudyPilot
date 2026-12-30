"""Who gets coding practice suggested: learners whose profile is about computer science.

StudyPilot has no "branch" field, so this reads what the learner already wrote: "Class or course" and the
preparation profile (exam, target role, goals, subjects). Anyone can open practice; this only decides who sees it
suggested on Today and in the menu.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

# Case-insensitive signs of a computer-science profile.
_CS = re.compile(
    r"\b("
    r"computer\s*(science|engineering|applications?)|comp\.?\s*sci|"
    r"cse|cs|cs\s*&\s*e|b\.?\s?tech\s*\(?\s*(cs|it)|bca|mca|"
    r"information\s+technology|artificial\s+intelligence|machine\s+learning|data\s+science|"
    r"software|programm(ing|er)s?|coding|coder|developers?|sde|swe|"
    r"dsa|data\s+structures?|algorithms?|competitive\s+programming|leetcode|codeforces|codechef|"
    r"full[\s-]?stack|back[\s-]?end|front[\s-]?end|web\s+development|"
    r"python|java|javascript|typescript|golang|c\+\+|c\s+programming"
    r")(?![\w+])",
    re.IGNORECASE,
)
# Acronyms that are only CS when written in capitals ("IT", "AI", "ML"), so "it" in a sentence doesn't count.
_CS_CAPS = re.compile(r"\b(IT|AI|ML|AIML|AI&ML|AI\s*/\s*ML)\b")
# "CS" is also India's Company Secretary exam (ICSI): CS Executive, CS Foundation, CS Professional.
_NOT_CS = re.compile(r"\b(company\s+secretary|cs\s+(executive|foundation|professional|final|inter))\b", re.IGNORECASE)


@dataclass(frozen=True)
class Eligibility:
    suggested: bool
    matched: str | None = None  # the words that made it suggest practice
    source: str | None = None   # where they were written ("Class or course", ...)


def _profile_texts(class_label: str | None, preferences: dict[str, Any] | None) -> list[tuple[str, str]]:
    ctx = (preferences or {}).get("learning_context")
    ctx = ctx if isinstance(ctx, dict) else {}
    subjects = ctx.get("preferred_subjects")
    subjects = ", ".join(str(s) for s in subjects[:16]) if isinstance(subjects, list) else ""
    return [
        ("Class or course", class_label or ""),
        ("Target role", str(ctx.get("role_or_apprenticeship") or "")),
        ("Exam or certification", str(ctx.get("exam_or_certification") or "")),
        ("Subjects", subjects),
        ("Goals", str(ctx.get("learning_goals") or "")),
    ]


def check(class_label: str | None, preferences: dict[str, Any] | None) -> Eligibility:
    for source, raw in _profile_texts(class_label, preferences):
        text = _NOT_CS.sub(" ", " ".join(raw.split())[:400])
        m = _CS.search(text) or _CS_CAPS.search(text)
        if m:
            return Eligibility(True, m.group(0), source)
    return Eligibility(False)
