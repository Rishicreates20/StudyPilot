import json

import httpx
import pytest
from pydantic import SecretStr

from app.core.config import get_settings
from app.modules.rag.service import cite_web
from app.services import web_search
from app.services.web_search import WebResult

REAL_CLIENT = httpx.AsyncClient


def _w(n: int) -> WebResult:
    return WebResult(f"w{n}", f"Page {n}", f"https://site{n}.example/a", "text")


def test_markers_become_numbers_in_reading_order():
    texts, cited = cite_web(["B is so [w3]. A is so [w1, w3].", None], ["w2"], [_w(1), _w(2), _w(3)])
    assert texts == ["B is so [1]. A is so [2, 1].", None]
    assert [w.ref for w in cited] == ["w3", "w1", "w2"]


def test_invented_markers_and_links_are_removed():
    texts, cited = cite_web(["Real [w1]. Fake [w9]. See https://made-up.example/x, or https://site1.example/a."],
                            ["w9"], [_w(1)])
    assert texts == ["Real [1]. Fake. See , or https://site1.example/a."]
    assert [w.ref for w in cited] == ["w1"]


def test_queries_are_trimmed_and_deduplicated():
    assert web_search.clean_queries([" GATE  2027 dates ", "gate 2027 dates", "", "a" * 500, "x y", "one more"]) == [
        "GATE 2027 dates", "a" * web_search.MAX_QUERY_CHARS, "x y"]


@pytest.fixture
def tavily(monkeypatch):
    """Answers Tavily calls from `reply(query)`; an Exception stands for an outage."""
    monkeypatch.setattr(get_settings(), "tavily_api_key", SecretStr("test-key"))
    sent: list[dict] = []

    def install(reply):
        def handler(request: httpx.Request) -> httpx.Response:
            body = json.loads(request.content)
            sent.append({**body, "auth": request.headers["authorization"], "url": str(request.url)})
            r = reply(body["query"])
            if isinstance(r, Exception):
                raise r
            return r if isinstance(r, httpx.Response) else httpx.Response(200, json={"results": r})

        monkeypatch.setattr(web_search.httpx, "AsyncClient",
                            lambda **kw: REAL_CLIENT(transport=httpx.MockTransport(handler), **kw))
        return sent

    return install


async def test_results_are_merged_without_repeats_or_unsafe_links(tavily):
    sent = tavily(lambda q: [
        {"title": f"{q} 1", "url": f"https://{q}.example/1", "content": "a"},
        {"title": "shared", "url": "https://shared.example", "content": "b", "published_date": "2026-11-10"},
        {"title": "bad", "url": "javascript:alert(1)", "content": "c"},
        {"title": "empty", "url": "https://empty.example", "content": " "}])
    out = await web_search.search(["one", "two"])
    assert out.status == "ok"
    assert [(w.ref, w.url) for w in out.results] == [
        ("w1", "https://one.example/1"), ("w2", "https://two.example/1"), ("w3", "https://shared.example")]
    assert out.results[2].published == "2026-11-10"
    assert {s["query"] for s in sent} == {"one", "two"}
    assert all(s["auth"] == "Bearer test-key" and s["url"] == web_search.ENDPOINT for s in sent)


async def test_one_failed_query_does_not_lose_the_others(tavily):
    row = {"title": "t", "url": "https://t.example", "content": "c"}
    tavily(lambda q: httpx.ReadTimeout("slow") if q == "one" else [row])
    out = await web_search.search(["one", "two"])
    assert out.status == "ok" and len(out.results) == 1


async def test_outages_and_empty_results_are_told_apart(tavily):
    tavily(lambda q: httpx.Response(500))
    assert (await web_search.search(["one"])).status == "unavailable"
    tavily(lambda q: [])
    assert (await web_search.search(["one"])).status == "no_results"


async def test_off_without_a_key():
    assert not web_search.enabled()
    assert (await web_search.search(["one"])).status == "unavailable"


@pytest.mark.parametrize(("message", "topic"), [
    ("Search the web: what is the latest news about GATE 2027?", "what is the latest news about GATE 2027?"),
    ("search the web for GATE 2027 dates", "GATE 2027 dates"),
    ("Can you search online for TCS NQT syllabus?", "TCS NQT syllabus?"),
    ("When is GATE 2027? Please check the internet.", "When is GATE 2027"),
    ("Tell me the GATE dates, search the web", "the GATE dates"),
    ("look up GATE 2027 dates on the web", "GATE 2027 dates"),
    ("Web search: SSC exam dates", "SSC exam dates"),
    ("google it", ""), ("Search the web for it", ""), ("please search that online", ""),
])
def test_an_instruction_to_search_is_recognised(message, topic):
    assert web_search.asked_for(message) == topic


@pytest.mark.parametrize("message", [
    "When is GATE 2027?", "How do search engines search the web?", "Don't search the web, use my notes",
    "What is a web search index?", "How did Google start?", "Search the web page I uploaded", "Explain binary search",
])
def test_talking_about_search_is_not_an_instruction(message):
    assert web_search.asked_for(message) is None
