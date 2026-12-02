import pytest
from pydantic import ValidationError

from app.ai.schemas import RoadmapDraft, validate_topic_graph


def test_valid_dag():
    validate_topic_graph([("a", []), ("b", ["a"]), ("c", ["a", "b"])])


@pytest.mark.parametrize("topics,msg", [
    ([("a", ["b"]), ("b", ["a"])], "cycle"),
    ([("a", ["b"]), ("b", ["c"]), ("c", ["a"])], "cycle"),
    ([("a", ["a"])], "itself"),
    ([("a", ["zzz"])], "unknown prerequisite"),
    ([("a", []), ("a", [])], "duplicate"),
])
def test_invalid_graphs(topics, msg):
    with pytest.raises(ValueError, match=msg):
        validate_topic_graph(topics)


def _topic(key, prereqs=()):
    return {"key": key, "title": f"Topic {key}", "objective": "Learn it", "estimated_minutes": 30,
            "prerequisites": list(prereqs)}


def test_draft_rejects_cycle_and_extra_fields():
    with pytest.raises(ValidationError):
        RoadmapDraft.model_validate({"title": "Plan", "modules": [
            {"title": "M1", "topics": [_topic("a", ["b"]), _topic("b", ["a"])]}]})
    with pytest.raises(ValidationError):
        RoadmapDraft.model_validate({"title": "Plan", "user_id": "x", "modules": [
            {"title": "M1", "topics": [_topic("a")]}]})


def test_draft_rejects_bad_minutes_and_empty_modules():
    with pytest.raises(ValidationError):
        RoadmapDraft.model_validate({"title": "Plan", "modules": []})
    bad = _topic("a")
    bad["estimated_minutes"] = 0
    with pytest.raises(ValidationError):
        RoadmapDraft.model_validate({"title": "Plan", "modules": [{"title": "M1", "topics": [bad]}]})


def test_draft_accepts_cross_module_prereqs():
    d = RoadmapDraft.model_validate({"title": "Plan", "modules": [
        {"title": "M1", "topics": [_topic("a")]}, {"title": "M2", "topics": [_topic("b", ["a"])]}]})
    assert d.modules[1].topics[0].prerequisites == ["a"]
