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
