"""T44 作品筛选/分页契约的无需数据库测试。

真实 PostgreSQL 上的跨页拼接、人物/地点筛选结果与排序仍需隔离测试库；
本文件验证响应形态、SQL 接线、批量统计与查询次数，避免把跳过当通过。
"""

from __future__ import annotations

import os

os.environ.setdefault(
    "DATABASE_URL", "postgresql+psycopg://test:test@127.0.0.1:1/test"
)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402
from sqlalchemy.dialects import postgresql  # noqa: E402

from app.db import get_session  # noqa: E402
from app.main import (  # noqa: E402
    _WorkStats,
    _work_collections,
    _work_stats,
    _work_summaries,
    app,
)
from app.models import Attribution  # noqa: E402
from app.models import Object as DbObject  # noqa: E402
from app.models import Person, Place, Work  # noqa: E402
from app.schemas import WorkPage, WorkSummary  # noqa: E402


class _Rows:
    """可模拟 scalars().all() 或 all() 的静态结果。"""

    def __init__(self, scalars_values=None, rows=None):
        self._scalars_values = scalars_values
        self._rows = rows

    def scalars(self):
        return self

    def all(self):
        if self._scalars_values is not None:
            return self._scalars_values
        return self._rows or []


class _FakeSession:
    """按顺序返回预设结果，并分别记录 execute / scalar 发出的语句。"""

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
        return self.scalar_value

    def get(self, model, identifier):
        return None


@pytest.fixture()
def client_and_session():
    session = _FakeSession()

    def override_session():
        yield session

    app.dependency_overrides[get_session] = override_session
    with TestClient(app) as client:
        yield client, session
    app.dependency_overrides.clear()


def _sql(statement) -> str:
    return str(
        statement.compile(
            dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}
        )
    )


def _work(work_id: str, *, dynasty_id: str = "tang", **overrides):
    values = dict(
        id=work_id,
        title_zh=f"作品{work_id}",
        title_en=None,
        aliases=[],
        study_category="bei",
        dynasty_id=dynasty_id,
        dynasty_qualifier=None,
        composition_date={},
        script="楷书",
        review_state="reviewed",
        notes_zh=[],
        notes_en=[],
        guide_people=[],
        guide_objects=[],
    )
    values.update(overrides)
    return Work(**values)


def _place(place_id: str, **overrides):
    values = dict(
        id=place_id,
        name_zh=f"地点{place_id}",
        kind="institution",
        province="陕西",
        city=None,
        longitude=None,
        latitude=None,
        coordinate_meta=None,
        notes_zh=[],
        notes_en=[],
    )
    values.update(overrides)
    return Place(**values)


# ── 响应模型与 OpenAPI 契约 ────────────────────────────────────────────


def test_work_summary_defaults_collections_to_empty():
    summary = WorkSummary.model_validate(_work("w1"))
    assert summary.collections == []
    assert summary.object_count == 0


def test_work_page_requires_envelope_fields():
    page = WorkPage(items=[], total=0, page=1, limit=100)
    assert page.model_dump() == {"items": [], "total": 0, "page": 1, "limit": 100}


def test_openapi_works_response_is_dual_form():
    spec = app.openapi()
    responses = spec["paths"]["/api/works"]["get"]["responses"]
    schema = responses["200"]["content"]["application/json"]["schema"]
    refs = [
        item.get("$ref") or item.get("items", {}).get("$ref")
        for item in schema["anyOf"]
    ]
    assert "#/components/schemas/WorkSummary" in refs
    assert "#/components/schemas/WorkPage" in refs

    params = {
        parameter["name"]: parameter
        for parameter in spec["paths"]["/api/works"]["get"]["parameters"]
    }
    for name in ("dynasty", "category", "person", "place", "q", "page", "limit", "sort"):
        assert name in params
    assert params["limit"]["schema"]["default"] == 100
    page_schema = params["page"]["schema"]
    assert params["page"].get("required", False) is False
    assert any(item.get("minimum") == 1 for item in page_schema["anyOf"])
    sort_schema = params["sort"]["schema"]
    assert any(item.get("pattern") == "^id$" for item in sort_schema["anyOf"])

    summary_props = spec["components"]["schemas"]["WorkSummary"]["properties"]
    assert "collections" in summary_props


# ── 分页形态与 SQL ────────────────────────────────────────────────────


def test_paged_request_returns_envelope_and_uses_offset(client_and_session):
    client, session = client_and_session
    session.execute_results = [_Rows(scalars_values=[])]
    session.scalar_value = 0

    response = client.get("/api/works", params={"page": 2, "limit": 50})

    assert response.status_code == 200
    assert response.json() == {"items": [], "total": 0, "page": 2, "limit": 50}
    assert len(session.scalar_statements) == 1
    sql = _sql(session.statements[0])
    assert "LIMIT 50" in sql
    assert "OFFSET 50" in sql


def test_bare_request_keeps_array_form_without_count(client_and_session):
    client, session = client_and_session
    session.execute_results = [_Rows(scalars_values=[])]

    response = client.get("/api/works")

    assert response.status_code == 200
    assert response.json() == []
    assert session.scalar_statements == []
    sql = _sql(session.statements[0])
    assert "LIMIT 100" in sql
    assert "OFFSET" not in sql


def test_page_overflow_returns_empty_items_with_correct_total(client_and_session):
    client, session = client_and_session
    session.execute_results = [_Rows(scalars_values=[])]
    session.scalar_value = 3

    response = client.get("/api/works", params={"page": 9, "limit": 50})

    assert response.status_code == 200
    assert response.json() == {"items": [], "total": 3, "page": 9, "limit": 50}


def test_works_filters_use_exists_and_do_not_join_detail_tables(client_and_session):
    client, session = client_and_session
    session.execute_results = [_Rows(scalars_values=[])]

    response = client.get(
        "/api/works",
        params={"person": "cai-xiang", "place": "place-xian-beilin-museum", "q": "曹"},
    )

    assert response.status_code == 200
    sql = _sql(session.statements[0])
    assert "EXISTS (SELECT attributions.id" in sql
    assert "attributions.person_id = 'cai-xiang'" in sql
    assert "EXISTS (SELECT objects.id" in sql
    assert "objects.collection_place_id = 'place-xian-beilin-museum'" in sql
    # 作品行只从 works/dynasties 取数；EXISTS 子查询不会放大行数。
    assert "FROM works JOIN dynasties" in sql
    assert "JOIN attributions" not in sql
    assert "JOIN objects" not in sql
    assert "works.title_zh ILIKE" in sql
    assert "works.title_en ILIKE" in sql


def test_total_count_applies_every_filter(client_and_session):
    client, session = client_and_session
    session.execute_results = [_Rows(scalars_values=[])]

    response = client.get(
        "/api/works",
        params={
            "page": 1,
            "limit": 50,
            "dynasty": "tang",
            "category": "bei",
            "person": "cai-xiang",
            "place": "place-xian-beilin-museum",
            "q": "曹",
        },
    )

    assert response.status_code == 200
    assert len(session.scalar_statements) == 1
    sql = _sql(session.scalar_statements[0])
    assert "works.dynasty_id = 'tang'" in sql
    assert "works.study_category = 'bei'" in sql
    assert "attributions.person_id = 'cai-xiang'" in sql
    assert "objects.collection_place_id = 'place-xian-beilin-museum'" in sql
    assert "works.title_zh ILIKE" in sql
    assert "works.title_en ILIKE" in sql


def test_person_works_query_dedupes_via_ids_without_distinct(client_and_session):
    """T16 §5.4：同一作品多条署名按作品 ID 合并。

    PostgreSQL 的 json 列没有等值运算符，SELECT DISTINCT 会直接 500；
    新实现先取署名的作品 ID，再用 ``work.id IN (...)`` 批量加载。
    """
    client, session = client_and_session
    person = Person(
        id="p1",
        title_zh="蔡襄",
        title_en=None,
        aliases=[],
        state="reviewed",
        dynasty_id=None,
        zh=None,
        en=None,
        notes_zh=[],
        notes_en=[],
    )
    attribution = Attribution(
        id=1,
        owner_type="work",
        work_id="w1",
        object_id=None,
        role="calligrapher",
        name_zh="蔡襄",
        name_en=None,
        person_id="p1",
        certainty="documented",
        note_zh=None,
        note_en=None,
    )
    session.get = lambda model, identifier: person if model is Person else None
    session.execute_results = [
        _Rows(scalars_values=[attribution]),
        _Rows(scalars_values=[]),
        _Rows(scalars_values=[]),
    ]

    response = client.get("/api/people/p1")

    assert response.status_code == 200
    attribution_sql = _sql(session.statements[0])
    assert "attributions.person_id = 'p1'" in attribution_sql
    works_sql = _sql(session.statements[1])
    assert "works.id IN (" in works_sql
    for statement in session.statements:
        assert "DISTINCT" not in _sql(statement)


def test_default_order_uses_t15_rank_anchor_and_raw_fallback(client_and_session):
    client, session = client_and_session
    session.execute_results = [_Rows(scalars_values=[])]

    client.get("/api/works")

    sql = _sql(session.statements[0])
    order_by = sql.split("ORDER BY", 1)[1].split("LIMIT", 1)[0]
    assert "dynasties.sort_order" in order_by
    # 只接受 JSON number；字符串年份与 0 不得成为锚点。
    assert "json_typeof" in order_by
    # T50 审查修正：先转 double precision，与前端 JSON float 语义一致。
    assert "AS DOUBLE PRECISION" in order_by
    assert "!= 0" in order_by
    # T15 §6.1：certain/approximate 用 year，range 用 start/end。
    assert "certainty" in order_by
    assert "range_start" in order_by
    assert "range_end" in order_by
    # 非数值组使用 raw 的 Unicode 码点序（COLLATE "C"），缺失按空串。
    assert "works.composition_date ->> 'raw'" in order_by
    assert 'COLLATE "C"' in order_by
    # 与前端保持一致：仅空白的 era/raw 不作为有效值/原文。
    assert "btrim" in order_by
    assert order_by.count("NULLS LAST") == 2
    assert order_by.rstrip().endswith("works.id")


def test_sort_id_keeps_legacy_dynasty_id_order(client_and_session):
    client, session = client_and_session
    session.execute_results = [_Rows(scalars_values=[])]

    client.get("/api/works", params={"sort": "id"})

    sql = _sql(session.statements[0])
    assert "ORDER BY dynasties.sort_order, works.id" in sql
    assert "->> 'year'" not in sql


def test_invalid_sort_is_rejected(client_and_session):
    client, _session = client_and_session
    response = client.get("/api/works", params={"sort": "year"})
    assert response.status_code == 422


# ── 统计与馆藏地点 ────────────────────────────────────────────────────


def test_work_stats_aggregates_rows_per_work():
    session = _FakeSession(
        execute_results=[
            _Rows(rows=[("w1", "p2", 1, 1), ("w1", "p1", 2, 1), ("w2", None, 1, 0)])
        ]
    )

    stats = _work_stats(session, ["w1", "w2"])

    assert stats["w1"].object_count == 3
    assert stats["w1"].surviving_object_count == 2
    assert stats["w1"].collection_place_ids == ["p1", "p2"]
    assert stats["w2"].object_count == 1
    assert stats["w2"].surviving_object_count == 0
    assert stats["w2"].collection_place_ids == []
    sql = _sql(session.statements[0])
    assert "GROUP BY objects.work_id, objects.collection_place_id" in sql
    assert "FILTER (WHERE objects.survival_status = 'surviving')" in sql
    # 只有明确 surviving 才计入存世数；unknown 不是存世证据。
    assert "objects.survival_status = 'surviving'" in sql
    assert "unknown" not in sql


def test_work_stats_without_ids_skips_query():
    session = _FakeSession()
    assert _work_stats(session, []) == {}
    assert session.statements == []


def test_work_collections_reuses_batched_place_counts():
    session = _FakeSession(
        execute_results=[
            _Rows(scalars_values=[_place("p1", city="西安")]),
            _Rows(rows=[("p1", 2)]),
        ]
    )
    stats = {
        "w1": _WorkStats(
            object_count=2, surviving_object_count=2, collection_place_ids=["p1"]
        ),
        "w2": _WorkStats(),
    }

    collections = _work_collections(session, stats)

    assert [place.id for place in collections["w1"]] == ["p1"]
    assert collections["w1"][0].object_count == 2
    assert collections["w1"][0].city == "西安"
    assert collections["w2"] == []
    assert len(session.statements) == 2


def test_paged_list_query_count_is_bounded(client_and_session):
    client, session = client_and_session
    work = _work("w1")
    session.scalar_value = 1
    session.execute_results = [
        _Rows(scalars_values=[work]),
        _Rows(rows=[("w1", "p1", 2, 1)]),
        _Rows(scalars_values=[_place("p1")]),
        _Rows(rows=[("p1", 5)]),
    ]

    response = client.get("/api/works", params={"page": 1, "limit": 50})

    assert response.status_code == 200
    item = response.json()["items"][0]
    assert item["object_count"] == 2
    assert item["surviving_object_count"] == 1
    assert item["collections"][0]["object_count"] == 5
    # 一次 count + 作品页 + 统计 + 地点 + 地点计数 = 5 条语句。
    assert len(session.scalar_statements) == 1
    assert len(session.statements) == 4


def test_bare_list_skips_count_query(client_and_session):
    client, session = client_and_session
    work = _work("w1")
    session.execute_results = [
        _Rows(scalars_values=[work]),
        _Rows(rows=[]),
    ]

    response = client.get("/api/works")

    assert response.status_code == 200
    assert response.json()[0]["collections"] == []
    assert session.scalar_statements == []
    assert len(session.statements) == 2


def test_work_summaries_batch_statistics_once():
    """两件作品也只查一次统计，不按作品逐条 count。"""
    session = _FakeSession(
        execute_results=[
            _Rows(rows=[("w1", None, 2, 2), ("w2", None, 1, 0)]),
        ]
    )
    works = [_work("w1"), _work("w2")]

    summaries = _work_summaries(session, works)

    assert [summary.object_count for summary in summaries] == [2, 1]
    assert len(session.statements) == 1
    sql = _sql(session.statements[0])
    assert "objects.work_id IN ('w1', 'w2')" in sql
