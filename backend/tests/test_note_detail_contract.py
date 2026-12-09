"""T63 公开笔记详情的无需数据库测试。

验证详情复用公开谓词、统一 404、双语 Markdown 源文本与最小响应字段；
真实 PostgreSQL 上的可见性结果仍需隔离测试库。
"""

from __future__ import annotations

import os
import re
from datetime import date

os.environ.setdefault(
    "DATABASE_URL", "postgresql+psycopg://test:test@127.0.0.1:1/test"
)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.dialects import postgresql  # noqa: E402

from app.db import get_session  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Note  # noqa: E402
from app.schemas import NoteDetail  # noqa: E402

client = TestClient(app)


class _Rows:
    def __init__(self, scalars_values=None):
        self._scalars_values = scalars_values or []

    def scalars(self):
        return self

    def all(self):
        return self._scalars_values

    def first(self):
        return self._scalars_values[0] if self._scalars_values else None


class _FakeSession:
    def __init__(self, execute_results=None):
        self.execute_results = list(execute_results or [])
        self.statements = []

    def execute(self, statement):
        self.statements.append(statement)
        return self.execute_results.pop(0)

    def scalar(self, statement):
        return 0

    def get(self, model, identifier):
        return None


@pytest.fixture()
def client_and_session():
    session = _FakeSession()

    def override_session():
        yield session

    app.dependency_overrides[get_session] = override_session
    with TestClient(app) as test_client:
        yield test_client, session
    app.dependency_overrides.clear()


def _sql(statement) -> str:
    return str(
        statement.compile(
            dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}
        )
    )


def _note(note_id: str = "note-example", **overrides):
    values = dict(
        id=note_id,
        title_zh="示例笔记",
        title_en="Example note",
        category="topic",
        period=None,
        order=1,
        state="reviewed",
        visibility="public",
        published_at=date(2026, 12, 1),
        summary_zh="摘要",
        summary_en="Summary",
        zh="## 小标题\n\n中文正文",
        en="## Heading\n\nEnglish body",
        people_ids=["p1"],
        works_ids=["w1"],
        objects_ids=[],
    )
    values.update(overrides)
    return Note(**values)


def test_public_note_detail_returns_only_contract_fields(client_and_session):
    client, session = client_and_session
    session.execute_results = [_Rows(scalars_values=[_note()])]

    response = client.get("/api/notes/note-example")

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"id", "title_zh", "title_en", "published_at", "zh", "en"}
    assert body["zh"] == "## 小标题\n\n中文正文"
    assert body["en"] == "## Heading\n\nEnglish body"
    assert body["published_at"] == "2026-12-01"
    assert "summary_zh" not in body
    assert "visibility" not in body
    assert "state" not in body
    assert "order" not in body


def test_detail_query_reuses_public_predicate_and_stable_id(client_and_session):
    client, session = client_and_session
    session.execute_results = [_Rows(scalars_values=[_note()])]

    client.get("/api/notes/note-example")

    sql = _sql(session.statements[0])
    assert "notes.id = 'note-example'" in sql
    assert "notes.visibility = 'public'" in sql
    assert "notes.state = 'reviewed'" in sql
    assert "notes.published_at IS NOT NULL" in sql
    assert "notes.published_at <= CURRENT_DATE" in sql


class _PublicFilteringSession(_FakeSession):
    """模拟数据库：只有同时携带完整公开谓词时才过滤私有行。

    若端点删掉/改坏公开谓词，私有笔记会被返回，测试随即失败；
    这弥补了“空结果 fake 永远 404、无法发现泄露”的空转问题。
    """

    PUBLIC_FRAGMENTS = (
        "notes.visibility = 'public'",
        "notes.state = 'reviewed'",
        "notes.published_at IS NOT NULL",
        "notes.published_at <= CURRENT_DATE",
    )

    def __init__(self, notes):
        super().__init__()
        self.notes = notes

    def execute(self, statement):
        self.statements.append(statement)
        sql = _sql(statement)
        match = re.search(r"notes\.id = '([^']+)'", sql)
        note = self.notes.get(match.group(1)) if match else None
        if note is None:
            return _Rows(scalars_values=[])
        # 谓词缺失：模拟真实数据库会返回该行（包含私有内容）。
        if not all(fragment in sql for fragment in self.PUBLIC_FRAGMENTS):
            return _Rows(scalars_values=[note])
        public = (
            note.visibility == "public"
            and note.state == "reviewed"
            and note.published_at is not None
            and note.published_at <= date.today()
        )
        return _Rows(scalars_values=[note] if public else [])


@pytest.mark.parametrize("note_id", ["private-note", "missing-note"])
def test_private_and_missing_notes_share_the_same_404(note_id):
    private_note = _note("private-note", visibility="private")
    private_note.zh = "私有正文不得泄露"
    session = _PublicFilteringSession({"private-note": private_note})

    def override_session():
        yield session

    app.dependency_overrides[get_session] = override_session
    try:
        with TestClient(app) as test_client:
            response = test_client.get(f"/api/notes/{note_id}")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 404
    assert response.json() == {"detail": "note not found"}
    assert "私有正文不得泄露" not in response.text


def test_public_note_with_only_chinese_body_is_valid(client_and_session):
    client, session = client_and_session
    session.execute_results = [_Rows(scalars_values=[_note(en=None)])]

    response = client.get("/api/notes/note-example")

    assert response.status_code == 200
    body = response.json()
    assert body["zh"] == "## 小标题\n\n中文正文"
    assert body["en"] is None


def test_public_note_without_body_returns_null_bodies(client_and_session):
    client, session = client_and_session
    session.execute_results = [_Rows(scalars_values=[_note(zh=None, en=None)])]

    response = client.get("/api/notes/note-example")

    assert response.status_code == 200
    assert response.json()["zh"] is None
    assert response.json()["en"] is None


def test_note_detail_schema_omits_summary_and_internal_fields():
    detail = NoteDetail(
        id="note-example",
        title_zh="示例",
        published_at=date(2026, 12, 1),
        zh=None,
        en=None,
    )
    dumped = detail.model_dump()
    assert set(dumped) == {"id", "title_zh", "title_en", "published_at", "zh", "en"}
