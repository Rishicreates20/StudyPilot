"""Revision ids must fit the alembic_version column that migrations/env.py makes."""

import re
from pathlib import Path

VERSIONS = Path(__file__).resolve().parents[2] / "migrations" / "versions"
ENV = Path(__file__).resolve().parents[2] / "migrations" / "env.py"


def test_revision_ids_fit_the_version_column() -> None:
    limit = int(re.search(r"VERSION_NUM_LENGTH = (\d+)", ENV.read_text(encoding="utf-8")).group(1))
    ids = [re.search(r'^revision = "([^"]+)"', p.read_text(encoding="utf-8"), re.M).group(1)
           for p in sorted(VERSIONS.glob("*.py"))]
    assert ids, "no revisions found"
    too_long = [i for i in ids if len(i) > limit]
    assert not too_long, f"revision ids longer than {limit} characters: {too_long}"
