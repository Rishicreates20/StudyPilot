"""Structured generation: call the provider, parse JSON, validate against the schema, and run a bounded
repair/retry loop. Transient provider failures retry with backoff, then fall back to the configured fallback
provider. Every call is recorded in ai_generations (provider, model, prompt version, tokens, latency,
correlation id)."""

from __future__ import annotations

import asyncio
import json
import logging
import random
import re
import time
import uuid
from dataclasses import dataclass
from typing import Any, TypeVar

from pydantic import BaseModel, ValidationError

from app.ai.prompts.base import RenderedPrompt
from app.ai.provider import LLMProvider, LLMRequest, LLMResult, ProviderError, get_fallback_llm, get_llm
from app.core.config import get_settings
from app.core.context import get_request_id
from app.core.database import service_session
from app.core.errors import AIGenerationError
from app.models.ops import AIGeneration

log = logging.getLogger("studypilot.ai")
T = TypeVar("T", bound=BaseModel)
_FENCE = re.compile(r"^\s*```(?:json)?\s*|\s*```\s*$", re.I)


@dataclass(slots=True)
class Generated[T: BaseModel]:
    data: T
    metadata: dict[str, Any]


def parse_json_object(text: str) -> Any:
    cleaned = _FENCE.sub("", text.strip())
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        start, end = cleaned.find("{"), cleaned.rfind("}")
        if start != -1 and end > start:
            return json.loads(cleaned[start: end + 1])
        raise


async def _call_with_retry(provider: LLMProvider, req: LLMRequest, attempts: int = 3,
                           deadline: float | None = None) -> LLMResult:
    """Retry transient failures with jittered backoff, but never retry a timeout and never start a retry
    past `deadline` (monotonic seconds): both hand over to the fallback model instead."""
    delay = 0.5
    for i in range(attempts):
        try:
            return await provider.complete_json(req)
        except ProviderError as exc:
            if not exc.retryable or exc.timed_out or i == attempts - 1:
                raise
            if deadline is not None and time.monotonic() + delay >= deadline:
                raise
            await asyncio.sleep(delay + random.uniform(0, delay))  # noqa: S311 - jitter
            delay *= 2
    raise AssertionError("unreachable")


async def generate_structured(
    prompt: RenderedPrompt,
    schema: type[T],
    *,
    user_id: uuid.UUID | None,
    context: dict[str, Any] | None = None,
    temperature: float | None = 0.4,
    extra_validate: Any = None,
) -> Generated[T]:
    settings = get_settings()
    candidates: list[tuple[LLMProvider, str]] = [(get_llm(), settings.ai_text_model)]
    fb = get_fallback_llm()
    if fb:
        candidates.append(fb)

    last_error: Exception | None = None
    deadline = time.monotonic() + settings.ai_retry_budget_seconds
    for provider, model in candidates:
        messages_user = prompt.user
        repairs = 0
        tokens_in = tokens_out = 0
        latency = 0
        while True:
            req = LLMRequest(
                system=prompt.system, user=messages_user, model=model, schema_name=prompt.schema_name,
                max_output_tokens=settings.ai_max_output_tokens, temperature=temperature, context=context or {},
            )
            try:
                res = await _call_with_retry(provider, req, deadline=deadline)
            except ProviderError as exc:
                last_error = exc
                await record_call(user_id, prompt, provider.name, model, None, None, latency, False, repairs, exc.code)
                log.warning("provider %s (model %s) failed for %s: %s", provider.name, model, prompt.version_tag, exc)
                break  # try fallback provider
            tokens_in += res.input_tokens or 0
            tokens_out += res.output_tokens or 0
            latency += res.latency_ms
            try:
                data = schema.model_validate(parse_json_object(res.text))
                if extra_validate is not None:
                    extra_validate(data)
            except (ValidationError, ValueError, json.JSONDecodeError) as exc:
                last_error = exc
                if repairs >= settings.ai_max_repair_attempts:
                    await record_call(user_id, prompt, provider.name, model, tokens_in, tokens_out, latency, False,
                                  repairs, "SCHEMA_INVALID")
                    break
                repairs += 1
                messages_user = (
                    f"{prompt.user}\n\nYOUR PREVIOUS OUTPUT WAS INVALID\n{_summarize_error(exc)}\n"
                    "Return a corrected JSON object that satisfies the output contract."
                )
                continue
            await record_call(user_id, prompt, provider.name, model, tokens_in, tokens_out, latency, True, repairs,
                          None)
            return Generated(
                data=data,
                metadata={
                    "provider": provider.name, "model": model, "prompt_version": prompt.version_tag,
                    "schema_version": prompt.schema_name, "input_tokens": tokens_in, "output_tokens": tokens_out,
                    "latency_ms": latency, "repair_attempts": repairs, "correlation_id": get_request_id(),
                },
            )

    retryable = isinstance(last_error, ProviderError) and last_error.retryable
    if isinstance(last_error, ProviderError) and not last_error.retryable and last_error.code == "AI_NOT_CONFIGURED":
        retryable = False
    raise AIGenerationError(
        code=f"{prompt.name.upper()}_GENERATION_FAILED",
        message="We couldn't generate this right now. Your input is saved, so you can try again.",
        retryable=retryable or not isinstance(last_error, ProviderError),
    )


def _summarize_error(exc: Exception) -> str:
    if isinstance(exc, ValidationError):
        return "\n".join(f"- {'.'.join(map(str, e['loc']))}: {e['msg']}" for e in exc.errors()[:15])
    return f"- {str(exc)[:500]}"


async def record_call(
    user_id: uuid.UUID | None, prompt: RenderedPrompt, provider: str, model: str, tin: int | None,
    tout: int | None, latency: int, ok: bool, repairs: int, error_code: str | None,
) -> None:
    try:
        async with service_session() as s:
            s.add(AIGeneration(
                user_id=user_id, workflow=prompt.name, provider=provider, model=model,
                prompt_version=prompt.version_tag, input_tokens=tin, output_tokens=tout, latency_ms=latency,
                success=ok, repair_attempts=repairs, error_code=error_code, correlation_id=get_request_id(),
            ))
    except Exception as exc:  # noqa: BLE001 - observability must not break generation
        log.warning("could not record ai_generation: %s", exc)
