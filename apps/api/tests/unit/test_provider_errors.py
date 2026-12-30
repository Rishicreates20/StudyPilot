from types import SimpleNamespace as NS

import pytest

from app.ai.provider import _wrap_gemini, _wrap_openai


class FakeGeminiClientError(Exception):
    def __init__(self) -> None:
        super().__init__("404 NOT_FOUND")
        self.code = 404
        self.message = "models/gemini-old is not found for API version v1beta. url?key=AIzaSECRET123"


class FakeOpenAIError(Exception):
    def __init__(self, status: int) -> None:
        super().__init__("boom")
        self.status_code = status
        self.message = "Rate limit reached. Authorization: Bearer sk-SECRET"


def test_gemini_error_keeps_status_and_message_without_the_key(caplog):
    err = _wrap_gemini(FakeGeminiClientError())
    text = str(err)
    assert "HTTP 404" in text and "gemini-old is not found" in text
    assert "AIzaSECRET123" not in text and "[redacted]" in text
    assert err.status == 404 and err.retryable is False
    assert "HTTP 404" in caplog.text


def test_openai_error_keeps_status_and_redacts_bearer():
    err = _wrap_openai(FakeOpenAIError(429))
    assert "HTTP 429" in str(err) and "sk-SECRET" not in str(err)
    assert err.status == 429 and err.retryable is True
    assert len(str(_wrap_openai(type("E", (Exception,), {"message": "x" * 5000})()))) < 400


class _Flaky:
    name = "flaky"

    def __init__(self, err):
        self.err, self.calls = err, 0

    async def complete_json(self, req):
        self.calls += 1
        raise self.err


def _req():
    from app.ai.provider import LLMRequest
    return LLMRequest(system="s", user="u", model="m", schema_name="x", max_output_tokens=10, temperature=0,
                      context={})


async def test_timeouts_are_not_retried_but_overload_is():
    import time

    import pytest

    from app.ai.provider import ProviderError
    from app.ai.validators import _call_with_retry

    timeout = _Flaky(ProviderError("504", retryable=True, status=504, timed_out=True))
    with pytest.raises(ProviderError):
        await _call_with_retry(timeout, _req())
    assert timeout.calls == 1
    busy = _Flaky(ProviderError("503", retryable=True, status=503))
    with pytest.raises(ProviderError):
        await _call_with_retry(busy, _req())
    assert busy.calls == 3
    late = _Flaky(ProviderError("503", retryable=True, status=503))
    with pytest.raises(ProviderError):
        await _call_with_retry(late, _req(), deadline=time.monotonic())
    assert late.calls == 1


def test_gemini_504_is_flagged_as_timeout():
    class E(Exception):
        code, message = 504, "Deadline Exceeded"
    assert _wrap_gemini(E()).timed_out and not _wrap_gemini(FakeGeminiClientError()).timed_out


@pytest.mark.parametrize(("name", "ending", "complete"), [
    ("gemini", "STOP", True), ("gemini", "MAX_TOKENS", False), ("gemini", "SAFETY", False),
    ("gemini", None, False), ("openai", None, False),
    ("openai", "stop", True), ("openai", "length", False), ("openai", "content_filter", False)])
async def test_a_stream_cut_off_early_is_not_a_finished_reply(name, ending, complete):
    from google.genai import types

    from app.ai.provider import GeminiProvider, OpenAIProvider, ProviderError

    async def chunks():
        if name == "gemini":
            yield types.GenerateContentResponse(candidates=[types.Candidate(
                content=types.Content(parts=[types.Part(text="Half")]),
                finish_reason=types.FinishReason[ending] if ending else None)])
        else:
            yield NS(choices=[NS(delta=NS(content="Half"), finish_reason=None)])
            yield NS(choices=[NS(delta=NS(content=None), finish_reason=ending)])

    async def start(**_):
        return chunks()

    provider = object.__new__(GeminiProvider if name == "gemini" else OpenAIProvider)
    provider._types = types
    provider._client = NS(aio=NS(models=NS(generate_content_stream=start)),
                          chat=NS(completions=NS(create=start)))
    got = []

    async def read():
        async for piece in provider.stream_text(_req()):
            got.append(piece)

    if complete:
        await read()
    else:
        with pytest.raises(ProviderError) as err:
            await read()
        assert err.value.code == "INCOMPLETE_RESPONSE"
    assert got == ["Half"]
