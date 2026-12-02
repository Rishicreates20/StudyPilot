"""Deterministic outputs for the `fake` provider (tests and keyless local development only).

The content is generated from the request context so flows are exercised end to end; it is clearly labelled
as offline sample content and the provider is refused outside local/test environments."""

from __future__ import annotations

import json
import re
from typing import Any

_WORD = re.compile(r"\w+", re.UNICODE)


def _slug(text: str, i: int) -> str:
    words = [w.lower() for w in _WORD.findall(text)][:3] or ["topic"]
    return re.sub(r"[^a-z0-9_\-]", "", "-".join(words))[:30].strip("-") + f"-{i}" or f"topic-{i}"


def render(schema_name: str, ctx: dict[str, Any]) -> str:
    fn = _RENDERERS.get(schema_name)
    if fn is None:
        raise ValueError(f"fake provider has no renderer for {schema_name}")
    return json.dumps(fn(ctx), ensure_ascii=False)


def _roadmap(ctx: dict[str, Any]) -> dict[str, Any]:
    title = ctx.get("title") or "Your goal"
    modules = []
    prev_key: str | None = None
    n = 0
    for m in range(1, 3):
        topics = []
        for t in range(1, 3):
            n += 1
            key = _slug(f"{title} part {n}", n)
            topics.append({
                "key": key,
                "title": f"{title}: part {n}",
                "objective": f"Explain and apply the ideas in part {n} of {title}.",
                "difficulty": "easy" if n == 1 else "medium",
                "estimated_minutes": 30,
                "prerequisites": [prev_key] if prev_key else [],
                "milestone": f"Module {m} complete" if t == 2 else None,
            })
            prev_key = key
        modules.append({"title": f"Module {m}", "description": "Offline sample module.", "topics": topics})
    return {"title": f"{title} roadmap", "summary": "Offline sample roadmap.", "modules": modules}


def _lesson(ctx: dict[str, Any]) -> dict[str, Any]:
    topic = ctx.get("topic_title") or "this topic"
    chunk_ids = ctx.get("chunk_ids") or []
    return {
        "title": topic,
        "objectives": [f"Understand the core idea of {topic}."],
        "sections": [{"heading": "Overview", "body": f"An offline sample explanation of {topic} "
                                                     f"({ctx.get('mode', 'standard')} mode)."}],
        "key_terms": [{"term": topic, "definition": f"The subject of this lesson: {topic}."}],
        "examples": [],
        "common_mistakes": ["Memorising without practising."],
        "summary": f"{topic} in one line.",
        "quick_check": [{"question": f"What is {topic}?", "answer": f"{topic} is the subject of this lesson."}],
        "citations": [{"chunk_id": c} for c in chunk_ids[:2]],
    }


def _quiz(ctx: dict[str, Any]) -> dict[str, Any]:
    topic = ctx.get("topic_title") or "this topic"
    count = int(ctx.get("count") or 3)
    types = ctx.get("types") or ["mcq"]
    qs = []
    for i in range(count):
        kind = types[i % len(types)]
        tag = f"concept-{i % 3 + 1}"
        if kind == "mcq":
            qs.append({
                "type": "mcq", "prompt": f"Question {i + 1} about {topic}: which option is correct?",
                "options": [{"id": x, "text": f"Option {x.upper()} for question {i + 1}"} for x in "abcd"],
                "correct_option_id": "b", "explanation": "Option B is the offline sample answer.",
                "concept_tags": [tag],
            })
        elif kind == "true_false":
            qs.append({"type": "true_false", "prompt": f"Statement {i + 1} about {topic} is true.",
                       "correct_value": True, "explanation": "The offline sample statement is true.",
                       "concept_tags": [tag]})
        else:
            qs.append({"type": "short_answer", "prompt": f"Name the key idea of {topic}.",
                       "accepted_answers": ["key idea"], "rubric": "Mentions the key idea.",
                       "explanation": "The key idea is the offline sample answer.", "concept_tags": [tag]})
    return {"title": f"{topic} quiz", "questions": qs}


def _grade(ctx: dict[str, Any]) -> dict[str, Any]:
    answer = str(ctx.get("answer", "")).casefold()
    accepted = [str(a).casefold() for a in ctx.get("accepted_answers", [])]
    ok = any(a and a in answer for a in accepted)
    return {"score": 1.0 if ok else 0.0, "is_correct": ok,
            "feedback": "Correct." if ok else "Not quite: review the key idea."}


def _rag(ctx: dict[str, Any]) -> dict[str, Any]:
    chunks = ctx.get("chunks") or []
    if not chunks:
        return {"answer": "Your selected material doesn't cover this question.", "grounded": False,
                "citations": [], "general_explanation": None,
                "coverage_note": "No relevant passages were found in the selected documents.",
                "follow_up_questions": []}
    top = chunks[0]
    return {"answer": f"According to your material: {top['content'][:200]}", "grounded": True,
            "citations": [{"chunk_id": top["id"], "quote": top["content"][:120]}],
            "general_explanation": None, "coverage_note": None, "follow_up_questions": []}


def _flashcards(ctx: dict[str, Any]) -> dict[str, Any]:
    topic = ctx.get("topic_title") or "this topic"
    count = int(ctx.get("count") or 5)
    return {"cards": [{"front": f"{topic}: key point {i + 1}?", "back": f"Offline sample answer {i + 1}."}
                      for i in range(count)]}


_RENDERERS = {
    "roadmap.1": _roadmap,
    "lesson.1": _lesson,
    "quiz.1": _quiz,
    "short_answer_grade.1": _grade,
    "rag_answer.1": _rag,
    "flashcards.1": _flashcards,
}
