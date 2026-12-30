"""Deterministic outputs for the `fake` provider (tests and keyless local development only).

The content is generated from the request context so flows are exercised end to end; it is clearly labelled
as offline sample content and the provider is refused outside local/test environments."""

from __future__ import annotations

import json
import re
from collections.abc import Iterator
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from app.ai.provider import LLMRequest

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
    base = {"grounded": False, "citations": [], "general_explanation": None, "coverage_note": None,
            "follow_up_questions": []}
    if web := ctx.get("web_results"):  # w99 and the bare link are what a model might invent
        return {**base, "answer": f"From the web: {web[0]['content'][:80]} [w1]. Also this [w99] "
                                  "and https://made-up.example/x.", "web_refs": ["w1", "w99"]}
    if ctx.get("web_offered") and not chunks:
        return {**base, "answer": "Checking the web.", "web_queries": [ctx["question"], ctx["question"]]}
    if (past := ctx.get("past_questions")) is not None:
        return {**base, "answer": "; ".join(p["question"] for p in past) or "There is no saved question for that.",
                "past_question_refs": [*(p["ref"] for p in past), "q99"]}
    if not chunks:
        return {"answer": "Your selected material doesn't cover this question.", "grounded": False,
                "citations": [], "general_explanation": "Offline sample general explanation.",
                "coverage_note": None,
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


def _study_q(topic: str, i: int, level: int) -> dict[str, Any]:
    return {"level": level, "prompt": f"{topic}: practice question {i + 1}?",
            "options": [f"Right answer {i + 1}", f"Wrong A{i + 1}", f"Wrong B{i + 1}", f"Wrong C{i + 1}"],
            "answer_index": 0, "explanation": "Offline sample explanation.", "page": None}


def _study_section(ctx: dict[str, Any]) -> dict[str, Any]:
    topic = ctx.get("section_title") or "This section"
    return {
        "title": topic, "summary": f"{topic} in brief: an offline sample summary for local development.",
        "key_points": [{"text": f"{topic}: key point {i + 1}.", "page": None, "exam_likely": i == 0} for i in range(4)],
        "terms": [{"term": f"Term {i + 1}", "definition": f"Definition {i + 1}.", "page": None} for i in range(2)],
        "values": [{"label": "Sample value", "value": "42 mm", "page": None}],
        "steps": [{"title": "Sample procedure", "steps": ["First step", "Second step"]}],
        "traps": ["Don't confuse the two sample terms."], "memory_hooks": [{"remember": "the steps", "hook": "F-S"}],
        "questions": [_study_q(topic, i, i + 1) for i in range(3)],
    }


def _study_questions(ctx: dict[str, Any]) -> dict[str, Any]:
    topic = ctx.get("section_title") or "This section"
    start = int(ctx.get("start") or 0)
    return {"questions": [_study_q(topic, start + i, (i % 3) + 1) for i in range(int(ctx.get("count") or 3))]}


def tutor_reply(req: LLMRequest) -> Iterator[str]:
    """A chat reply in small pieces, citing the first excerpt with a marker split across two of them."""
    web = req.context.get("web")
    if web == "asked" or web == "offer" and not req.context.get("excerpts"):
        yield "SEA"
        yield f"RCH: {req.context['question']} | {req.context['question']}"
        return
    if req.context.get("web") == "results":  # w99 and the bare link are what a model might invent
        yield from ("From the web [", "w1]. Also this [w99] and http", "s://made-up.example/x.")
        return
    yield f"Offline sample reply to: {req.context.get('question', '')} "
    yield f"(earlier turns: {len(req.history) // 2})"
    if req.context.get("excerpts"):
        yield " [S"
        yield "1]"
    yield "."


_RENDERERS = {
    "roadmap.1": _roadmap,
    "lesson.2": _lesson,
    "quiz.2": _quiz,
    "short_answer_grade.1": _grade,
    "rag_answer.4": _rag,
    "flashcards.3": _flashcards,
    "study_section.2": _study_section,
    "study_questions.2": _study_questions,
}
