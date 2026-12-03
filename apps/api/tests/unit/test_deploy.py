import tomllib
from pathlib import Path

import pytest

from app.core.config import Settings

ROOT = Path(__file__).resolve().parents[2]


def test_requirements_txt_matches_pyproject():
    deps = tomllib.loads((ROOT / "pyproject.toml").read_text())["project"]["dependencies"]
    reqs = [ln for ln in (ROOT / "requirements.txt").read_text().splitlines() if ln and not ln.startswith("#")]
    assert reqs == deps


@pytest.mark.parametrize("raw", [
    "postgresql://postgres.abcd:secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres",
    "postgres://postgres.abcd:secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require",
])
def test_supabase_transaction_pooler_url_is_accepted_as_pasted(raw):
    s = Settings(database_url=raw, _env_file=None)
    assert s.database_url == "postgresql+asyncpg://postgres.abcd:secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres"
    assert s.db_pooled and s.db_tls


def test_local_url_is_unpooled_and_plaintext():
    s = Settings(database_url="postgresql://postgres:postgres@localhost:5432/studypilot", _env_file=None)
    assert s.database_url.startswith("postgresql+asyncpg://") and not s.db_pooled and not s.db_tls
    assert Settings(database_url="postgresql://u:p@db:5432/x", db_ssl="require", _env_file=None).db_tls


def test_vercel_entrypoint_exposes_the_app():
    import index

    assert index.app.title
