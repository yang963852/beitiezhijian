"""T30：中英文检索回归测试，不依赖可达的 PostgreSQL。

- SQLite 内存表验证 _search_filter 的实际匹配语义；
- PostgreSQL 方言编译验证四个端点确实同时检索中英文字段；
- FakeSession + TestClient 做端点接线测试，防止漏改调用点。

运行：
    DATABASE_URL=postgresql+psycopg://invalid:invalid@127.0.0.1:9/invalid \
      python -m pytest -q tests/test_search_filter.py
"""

from __future__ import annotations

import os

# app.config 在导入 app.main 时要求 DATABASE_URL。这里的占位仅用于单独运行
# 本文件（pytest tests/test_search_filter.py）；完整套件仍应在命令或 backend/.env
# 中显式提供 DATABASE_URL，否则 tests/test_api.py 会在收集阶段因缺少配置而报错。
# 该地址不可达，但本文件所有测试都通过依赖覆盖/SQLite 完成，不访问数据库。
os.environ.setdefault(
    "DATABASE_URL", "postgresql+psycopg://test:test@127.0.0.1:1/test"
)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import (  # noqa: E402
    Column,
    Integer,
    MetaData,
    String,
    Table,
    create_engine,
    insert,
    select,
)
from sqlalchemy.dialects import postgresql  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.db import get_session  # noqa: E402
from app.main import _search_filter, app  # noqa: E402
from app.models import Object as DbObject  # noqa: E402
from app.models import Person, Place, Work  # noqa: E402

metadata = MetaData()
items = Table(
    "items",
    metadata,
    Column("id", Integer, primary_key=True),
    Column("title_zh", String(128), nullable=True),
    Column("title_en", String(128), nullable=True),
)


@pytest.fixture()
def search_engine():
    engine = create_engine(
        "sqlite://",
        poolclass=StaticPool,
        connect_args={"check_same_thread": False},
    )
    metadata.create_all(engine)
    with engine.begin() as connection:
        connection.execute(
            insert(items),
            [
                {"id": 1, "title_zh": "曹全碑", "title_en": "Cao Quan Bei"},
                {"id": 2, "title_zh": "九成宫醴泉铭", "title_en": None},
                {"id": 3, "title_zh": "石门颂", "title_en": "Shimen Inscription"},
                {"id": 4, "title_zh": "残本 1% 补记", "title_en": None},
                {"id": 5, "title_zh": "甲_b 乙", "title_en": None},
                {"id": 6, "title_zh": "丙\\丁", "title_en": None},
            ],
        )
    yield engine
    engine.dispose()


def _matching_ids(engine, query: str) -> list[int]:
    with engine.connect() as connection:
        rows = connection.execute(
            select(items.c.id).where(
                _search_filter(items.c.title_zh, items.c.title_en, query)
            )
        ).all()
    return [row[0] for row in rows]


def test_chinese_query_matches_chinese_column(search_engine):
    assert _matching_ids(search_engine, "曹全") == [1]


def test_english_query_matches_english_column_case_insensitively(search_engine):
    assert _matching_ids(search_engine, "cao quan") == [1]
    assert _matching_ids(search_engine, "SHIMEN") == [3]


def test_null_english_column_does_not_break_chinese_match(search_engine):
    assert _matching_ids(search_engine, "九成") == [2]


def test_no_match_returns_empty(search_engine):
    assert _matching_ids(search_engine, "不存在") == []


def test_wildcard_characters_in_query_match_literally(search_engine):
    # 检索词按字面匹配：% _ \ 不再是 LIKE 通配符，只命中真的含有这些字符的标题。
    # （T30 曾把 % 和 _ 当通配符；这里改为字面匹配，是检索语义的有意变更。）
    assert _matching_ids(search_engine, "%") == [4]
    assert _matching_ids(search_engine, "1%") == [4]
    assert _matching_ids(search_engine, "_") == [5]
    assert _matching_ids(search_engine, "甲_b") == [5]
    assert _matching_ids(search_engine, "甲Xb") == []
    assert _matching_ids(search_engine, "\\") == [6]
    assert _matching_ids(search_engine, "丙\\丁") == [6]
    assert _matching_ids(search_engine, "%_\\") == []


def test_pattern_escapes_like_special_characters():
    from app.main import _like_pattern

    assert _like_pattern("Cao") == "%Cao%"
    assert _like_pattern("100%") == "%100\\%%"
    assert _like_pattern("a_b") == "%a\\_b%"
    assert _like_pattern("丙\\丁") == "%丙\\\\丁%"
    assert _like_pattern("%_\\") == "%\\%\\_\\\\%"


def test_compiled_filter_targets_both_work_columns():
    statement = select(Work.id).where(
        _search_filter(Work.title_zh, Work.title_en, "Cao")
    )
    sql = str(
        statement.compile(
            dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}
        )
    )
    assert "works.title_zh ILIKE" in sql
    assert "works.title_en ILIKE" in sql
    assert sql.count("ILIKE") == 2
    # 转义符随模式一起下发；没有 ESCAPE 子句时反斜杠会被当作普通字符。
    assert sql.count("ESCAPE '\\'") == 2


def test_person_search_escapes_wildcards_too():
    from app.main import _person_search_filter

    sql = str(
        _person_search_filter("a_b").compile(
            dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}
        )
    )
    assert "a\\_b" in sql
    assert sql.count("ESCAPE '\\'") == 3


class _EmptyResult:
    def scalars(self):
        return self

    def all(self):
        return []


class _FakeSession:
    """只记录语句并返回空结果；足够让四个列表端点完成响应构建。"""

    def __init__(self):
        self.statements = []

    def execute(self, statement):
        self.statements.append(statement)
        return _EmptyResult()

    def scalar(self, statement):
        return 0

    def get(self, model, identifier):
        return None


@pytest.fixture()
def client_and_sessions():
    sessions: list[_FakeSession] = []

    def override_session():
        session = _FakeSession()
        sessions.append(session)
        yield session

    app.dependency_overrides[get_session] = override_session
    with TestClient(app) as client:
        yield client, sessions
    app.dependency_overrides.clear()


@pytest.mark.parametrize(
    "path,column_zh,column_en",
    [
        ("/api/works", "works.title_zh", "works.title_en"),
        ("/api/objects", "objects.title_zh", "objects.title_en"),
        ("/api/places", "places.name_zh", "places.name_en"),
        ("/api/people", "people.title_zh", "people.title_en"),
    ],
)
def test_endpoint_wires_both_language_columns(
    client_and_sessions, path, column_zh, column_en
):
    client, sessions = client_and_sessions
    response = client.get(path, params={"q": "Cao"})

    assert response.status_code == 200
    assert response.json() == []
    assert sessions, "endpoint must execute exactly one query"
    sql = str(
        sessions[-1].statements[0].compile(
            dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}
        )
    )
    assert f"{column_zh} ILIKE" in sql
    assert f"{column_en} ILIKE" in sql
    # T16 §3.1：人物检索还必须覆盖 aliases 数组；其它栏目只查中英标题。
    if path == "/api/people":
        assert "array_to_string(people.aliases" in sql
        assert sql.count("ILIKE") == 3
    else:
        assert sql.count("ILIKE") == 2
    # 模式必须来自请求的 q，而不是空串/常量。
    assert "%Cao%" in sql


@pytest.mark.parametrize(
    "path", ["/api/works", "/api/objects", "/api/places", "/api/people"]
)
def test_empty_query_does_not_filter(client_and_sessions, path):
    client, sessions = client_and_sessions
    response = client.get(path, params={"q": ""})

    assert response.status_code == 200
    sql = str(
        sessions[-1].statements[0].compile(
            dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}
        )
    )
    assert "ILIKE" not in sql


_SEARCH_PATHS = ["/api/works", "/api/objects", "/api/places", "/api/people", "/api/notes"]


@pytest.mark.parametrize("path", _SEARCH_PATHS)
def test_query_at_length_limit_is_accepted(client_and_sessions, path):
    client, _ = client_and_sessions

    assert client.get(path, params={"q": "字" * 100}).status_code == 200


@pytest.mark.parametrize("path", _SEARCH_PATHS)
def test_over_long_query_is_rejected_without_querying(client_and_sessions, path):
    client, sessions = client_and_sessions

    response = client.get(path, params={"q": "字" * 101})

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["query", "q"]
    assert sessions[-1].statements == []


def test_column_models_expose_english_fields():
    assert Work.title_en is not None
    assert DbObject.title_en is not None
    assert Place.name_en is not None
    assert Person.title_en is not None
