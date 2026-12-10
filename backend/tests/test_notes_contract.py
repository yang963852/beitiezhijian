"""T62 公开笔记目录的无需数据库测试。

真实 PostgreSQL 上的可见性、日期与排序结果仍需隔离测试库；本文件验证
单一公开谓词、标题检索、最小化响应、分页参数与 stats 公开口径。
"""

from __future__ import annotations

import os
from datetime import date

os.environ.setdefault(
    "DATABASE_URL", "postgresql+psycopg://test:test@127.0.0.1:1/test"
)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402
from sqlalchemy.dialects import postgresql  # noqa: E402

from app.db import get_session  # noqa: E402
from app.main import _note_public_condition, app  # noqa: E402
from app.models import Note  # noqa: E402
from app.schemas import NotePage, NoteSummary  # noqa: E402

client = TestClient(app)


class _Rows:
    def __init__(self, scalars_values=None):
        self._scalars_values = scalars_values or []

    def scalars(self):
        return self

    def all(self):
        return self._scalars_values


class _CountRow:
    """stats 语句的返回行：`.one()` 给出可按列名取值的一行。"""

    _COLUMNS = (
        "works",
        "objects",
        "places",
        "sources",
        "people",
        "events",
        "notes",
        "media",
    )

    def __init__(self, values):
        assert len(values) == len(self._COLUMNS)
        self._row = type("Row", (), dict(zip(self._COLUMNS, values)))()

    def one(self):
        return self._row


class _FakeSession:
    def __init__(self, execute_results=None, scalar_value=0):
        self.execute_results = list(execute_results or [])
        self.scalar_value = scalar_value
        self.statements = []
        self.scalar_statements = []

    def execute(self, statement):
        self.statements.append(statement)
        return self.execute_results.pop(0)

    def scalar(self, statement):
        self.scalar_statements.append(statement)
        if callable(self.scalar_value):
            return self.scalar_value(statement)
        return self.scalar_value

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
        title_en=None,
        category="topic",
        period=None,
        order=1,
        state="reviewed",
        visibility="public",
        published_at=date(2026, 12, 1),
        summary_zh=None,
        summary_en=None,
        zh="## 正文\n\n内容",
        en=None,
        people_ids=[],
        works_ids=[],
        objects_ids=[],
    )
    values.update(overrides)
    return Note(**values)


# ── 单一公开谓词 ────────────────────────────────────────────────────────


def test_public_condition_requires_visibility_reviewed_date_and_not_future():
    sql = _sql(select(Note.id).where(_note_public_condition()))
    assert "notes.visibility = 'public'" in sql
    assert "notes.state = 'reviewed'" in sql
    assert "notes.published_at IS NOT NULL" in sql
    assert "notes.published_at <= CURRENT_DATE" in sql
    # 四个条件必须 AND 组合；改成 OR 会泄露私有记录。
    assert sql.count(" AND ") == 3


# ── 列表响应 ────────────────────────────────────────────────────────────


def test_list_notes_returns_minimal_envelope_in_published_order(client_and_session):
    client, session = client_and_session
    session.scalar_value = 1
    session.execute_results = [_Rows(scalars_values=[_note()])]

    response = client.get("/api/notes")

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 1
    assert body["page"] == 1
    assert body["limit"] == 20
    # 列表不泄露正文、内部状态或关联 ID。
    assert set(body["items"][0]) == {
        "id",
        "title_zh",
        "title_en",
        "published_at",
        "summary_zh",
        "summary_en",
    }
    assert body["items"][0]["published_at"] == "2026-12-01"
    sql = _sql(session.statements[0])
    assert "ORDER BY notes.published_at DESC, notes.id ASC" in sql
    assert "LIMIT 20" in sql
    assert "OFFSET 0" in sql
    # 列表语句必须自身携带完整公开谓词；四个条件以 AND 连接。
    for fragment in (
        "notes.visibility = 'public'",
        "notes.state = 'reviewed'",
        "notes.published_at IS NOT NULL",
        "notes.published_at <= CURRENT_DATE",
    ):
        assert fragment in sql
    assert sql.count(" AND ") >= 3


def test_list_notes_searches_titles_only(client_and_session):
    client, session = client_and_session
    session.scalar_value = 0
    session.execute_results = [_Rows(scalars_values=[])]

    response = client.get("/api/notes", params={"q": "石门"})

    assert response.status_code == 200
    assert response.json()["items"] == []
    search_sql = _sql(session.statements[0])
    assert "notes.title_zh ILIKE" in search_sql
    assert "notes.title_en ILIKE" in search_sql
    assert "notes.zh ILIKE" not in search_sql
    assert "notes.en ILIKE" not in search_sql
    assert "notes.summary_zh ILIKE" not in search_sql
    count_sql = _sql(session.scalar_statements[0])
    assert "notes.visibility = 'public'" in count_sql
    assert "notes.title_zh ILIKE" in count_sql
    assert "%石门%" in count_sql


def test_list_notes_empty_result_is_valid(client_and_session):
    client, session = client_and_session
    session.scalar_value = 0
    session.execute_results = [_Rows(scalars_values=[])]

    response = client.get("/api/notes", params={"page": 2, "limit": 10})

    assert response.status_code == 200
    assert response.json() == {"items": [], "total": 0, "page": 2, "limit": 10}


@pytest.mark.parametrize(
    "params",
    [
        {"limit": 101},
        {"limit": 0},
        {"page": 0},
        {"page": -1},
    ],
)
def test_list_notes_rejects_invalid_pagination(client_and_session, params):
    client, _ = client_and_session
    response = client.get("/api/notes", params=params)
    assert response.status_code == 422


# ── stats ───────────────────────────────────────────────────────────────


def test_stats_notes_counts_only_public_rows(client_and_session):
    client, session = client_and_session
    # 列顺序：works, objects, places, sources, people, events, notes, media。
    session.execute_results = [_CountRow((7, 8, 9, 10, 11, 12, 3, 13))]

    response = client.get("/api/stats")

    assert response.status_code == 200
    body = response.json()
    assert body["notes"] == 3
    assert body["works"] == 7
    assert body["media"] == 13

    # 八个计数在同一条语句里返回，不再逐表往返。
    assert len(session.statements) == 1
    assert session.scalar_statements == []
    sql = _sql(session.statements[0])
    assert sql.count("count(*)") == 7
    notes_sql = sql.split("FROM notes", 1)[1].split(") AS notes", 1)[0]
    assert "notes.visibility = 'public'" in notes_sql
    assert "notes.state = 'reviewed'" in notes_sql
    assert "notes.published_at IS NOT NULL" in notes_sql
    assert "notes.published_at <= CURRENT_DATE" in notes_sql


# ── 响应模型 ────────────────────────────────────────────────────────────


def test_note_summary_schema_has_no_body_or_internal_fields():
    summary = NoteSummary(
        id="note-example",
        title_zh="示例",
        published_at=date(2026, 12, 1),
    )
    dumped = summary.model_dump()
    assert "zh" not in dumped
    assert "en" not in dumped
    assert "state" not in dumped
    assert "visibility" not in dumped
    assert "order" not in dumped
    assert "category" not in dumped
    assert "period" not in dumped
    assert "people_ids" not in dumped


def test_note_page_schema_defaults_to_empty_items():
    page = NotePage(total=0, page=1, limit=20)
    assert page.items == []
