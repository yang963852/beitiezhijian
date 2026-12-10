"""T50 编年契约的无需数据库测试。

验证 T15 §3/§4/§5 的五类判定、响应 chronology 投影、窗口参数校验、
date_kind 筛选与窗口条件的 SQL 接线。真实 PostgreSQL 上的命中集合与
SQL/Python 一致性需要隔离测试库；本文件不把跳过计为通过。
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

from app.chronology import derive_chronology, valid_year  # noqa: E402
from app.db import get_session  # noqa: E402
from app.main import (  # noqa: E402
    _chronology_kind_condition,
    _chronology_window_condition,
    _work_detail,
    _work_summaries,
    app,
)
from app.models import Work  # noqa: E402
from app.schemas import ChronologyBlock, WorkSummary  # noqa: E402

client = TestClient(app)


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
    with TestClient(app) as test_client:
        yield test_client, session
    app.dependency_overrides.clear()


def _sql(statement) -> str:
    return str(
        statement.compile(
            dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}
        )
    )


def _work(work_id: str, composition_date: dict, *, dynasty_id: str = "tang"):
    return Work(
        id=work_id,
        title_zh=f"作品{work_id}",
        title_en=None,
        aliases=[],
        study_category="bei",
        dynasty_id=dynasty_id,
        dynasty_qualifier=None,
        composition_date=composition_date,
        script=None,
        review_state="reviewed",
        notes_zh=[],
        notes_en=[],
        guide_people=[],
        guide_objects=[],
    )


# ── T15 §9 契约向量：五类判定（V1–V12） ───────────────────────────────


@pytest.mark.parametrize(
    ("composition_date", "kind", "start_year", "end_year"),
    [
        ({"kind": "single", "certainty": "documented", "startYear": 758}, "certain", 758, 758),
        ({"kind": "single", "certainty": "approximate", "startYear": 177}, "approximate", 177, 177),
        ({"kind": "approximate", "certainty": "approximate", "startYear": 738, "endYear": 738},
         "approximate", 738, 738),
        # 真实语料 dazi-yinfujing：596–658 是书家褚遂良的生卒范围，不是书写年代。
        # 与 zhao-miaoyansi（约 1309–10 的真实区间）字段结构相同，机器无法区分，
        # 因此起止年不同的旧 approximate 记录一律不给数值锚点。
        ({"kind": "approximate", "certainty": "approximate", "startYear": 596, "endYear": 658},
         "unknown", None, None),
        ({"kind": "range", "certainty": "approximate", "startYear": -219, "endYear": -209},
         "range", -219, -209),
        ({"kind": "range", "certainty": "documented", "startYear": 661}, "range", 661, None),
        ({"kind": "range", "certainty": "documented", "startYear": 700, "endYear": 600},
         "unknown", None, None),
        ({"kind": "single", "certainty": "disputed", "startYear": 185}, "unknown", None, None),
        ({"kind": "era", "eraLabel": "东汉", "certainty": "documented"}, "dynasty", None, None),
        ({"kind": "single", "certainty": "documented", "startYear": "185"}, "unknown", None, None),
        ({"kind": "single", "certainty": "documented", "startYear": 185, "year": None},
         "unknown", None, None),
        ({"kind": "single", "certainty": "approximate", "startYear": 185, "year": 186},
         "approximate", 186, 186),
        (
            {"raw": "示例确年 200", "certainty": "certain", "year": 200, "era": "示例朝代"},
            "certain",
            200,
            200,
        ),
        (
            {"raw": "约 200", "certainty": "approximate", "year": 200, "era": "示例朝代"},
            "approximate",
            200,
            200,
        ),
        (
            {"raw": "700–750", "certainty": "range", "range_start": 700, "range_end": 750},
            "range",
            700,
            750,
        ),
        (
            {"raw": "早于 800", "certainty": "range", "range_start": None, "range_end": 800},
            "range",
            None,
            800,
        ),
        (
            {"raw": "晚于 700", "certainty": "range", "range_start": 700, "range_end": None},
            "range",
            700,
            None,
        ),
        (
            {"raw": "示例朝代", "certainty": "unknown", "era": "示例朝代"},
            "dynasty",
            None,
            None,
        ),
        ({"raw": "待考", "certainty": "unknown"}, "unknown", None, None),
        ({"raw": "示例确年 200", "certainty": "certain", "year": "200"}, "unknown", None, None),
        (
            {"raw": "倒置区间", "certainty": "range", "range_start": 750, "range_end": 700},
            "unknown",
            None,
            None,
        ),
        ({"raw": "示例确年 200", "year": 200}, "unknown", None, None),
        ({"raw": "示例朝代", "era": "示例朝代"}, "dynasty", None, None),
        ({"raw": "示例确年 200", "certainty": "certain", "year": 0}, "unknown", None, None),
    ],
)
def test_t15_vectors_derive_expected_kind(
    composition_date, kind, start_year, end_year
):
    assert derive_chronology(composition_date) == (kind, start_year, end_year)


@pytest.mark.parametrize("meaning", ["publication", "production", "colophon"])
def test_non_composition_dates_are_not_numeric_anchors(meaning):
    date = {"kind": "single", "certainty": "documented", "startYear": 1962, "meaning": meaning}
    assert derive_chronology(date) == ("unknown", None, None)


def test_valid_year_rejects_non_numeric_and_unsafe_values():
    assert valid_year(185) == 185
    assert valid_year(185.0) == 185
    assert valid_year(-221) == -221
    assert valid_year(True) is None
    assert valid_year("185") is None
    assert valid_year(185.5) is None
    assert valid_year(0) is None
    assert valid_year(9_007_199_254_740_992) is None
    assert valid_year(None) is None


def test_derivation_uses_trimmed_era_and_exact_certainty():
    # era 仅空白视为缺失；certainty 不做空白/大小写归一（T15 §3.1）。
    assert derive_chronology({"era": "  "}).kind == "unknown"
    assert derive_chronology({"era": " 东汉 "}).kind == "dynasty"
    assert derive_chronology({"certainty": " certain ", "year": 185}).kind == "unknown"


def test_summary_projects_chronology_and_keeps_composition_date():
    session = _FakeSession(execute_results=[_Rows(rows=[])])
    raw = {"raw": "700–750", "certainty": "range", "range_start": 700, "range_end": 750}
    [summary] = _work_summaries(session, [_work("w1", raw)])

    assert summary.chronology.kind == "range"
    assert summary.chronology.start_year == 700
    assert summary.chronology.end_year == 750
    # 派生块不覆盖或丢失唯一事实源。
    assert summary.composition_date == raw
    assert summary.model_dump()["chronology"] == {
        "kind": "range",
        "start_year": 700,
        "end_year": 750,
    }


def test_work_summary_defaults_chronology_to_unknown():
    summary = WorkSummary.model_validate(_work("w1", {}))
    assert summary.chronology == ChronologyBlock()


@pytest.mark.parametrize("bad", [[], "x", 5, True, None])
def test_non_object_composition_date_normalises_to_unknown(bad):
    """T15 §8：缺失/非对象 composition_date 不得触发 500。"""
    summary = WorkSummary.model_validate(_work("w1", bad))
    assert summary.composition_date == {}
    assert summary.chronology == ChronologyBlock()


def test_non_object_composition_date_returns_200(client_and_session):
    test_client, session = client_and_session
    session.execute_results = [
        _Rows(scalars_values=[_work("w1", [])]),
        _Rows(rows=[]),  # _work_stats
    ]

    response = test_client.get("/api/works")

    assert response.status_code == 200
    item = response.json()[0]
    assert item["composition_date"] == {}
    assert item["chronology"] == {
        "kind": "unknown",
        "start_year": None,
        "end_year": None,
    }


def test_work_detail_copies_chronology_and_keeps_raw():
    raw = {"raw": "示例确年 200", "certainty": "certain", "year": 200}
    session = _FakeSession(
        execute_results=[
            _Rows(rows=[]),  # _work_stats
            _Rows(rows=[]),  # attributions
            _Rows(rows=[]),  # claims
            _Rows(rows=[]),  # claim sources（本测试不构造来源）
            _Rows(rows=[]),  # work sources
            _Rows(rows=[]),  # work-guide sources
        ]
    )
    detail = _work_detail(session, _work("w1", raw))

    assert detail.chronology.kind == "certain"
    assert detail.chronology.start_year == 200
    assert detail.composition_date == raw


# ── OpenAPI：响应块与查询参数 ──────────────────────────────────────────


def test_openapi_exposes_chronology_block_and_window_params():
    spec = app.openapi()
    props = spec["components"]["schemas"]["WorkSummary"]["properties"]
    assert props["chronology"]["$ref"] == "#/components/schemas/ChronologyBlock"
    assert props["chronology"]["default"] == {"kind": "unknown"}

    block = spec["components"]["schemas"]["ChronologyBlock"]["properties"]
    assert block["kind"]["enum"] == [
        "certain",
        "approximate",
        "range",
        "dynasty",
        "unknown",
    ]
    assert block["kind"]["default"] == "unknown"
    assert block["start_year"]["anyOf"] == [
        {"type": "integer"},
        {"type": "null"},
    ]

    params = {
        parameter["name"]: parameter
        for parameter in spec["paths"]["/api/works"]["get"]["parameters"]
    }
    for name in ("year_start", "year_end", "date_kind"):
        assert name in params
    assert params["date_kind"]["schema"]["anyOf"][0]["enum"] == [
        "certain",
        "approximate",
        "range",
        "dynasty",
        "unknown",
    ]
    # 新增参数全部可选，旧请求形态不变。
    assert params["year_start"].get("required", False) is False
    assert params["year_end"].get("required", False) is False


# ── 参数校验（T15 §5.1） ──────────────────────────────────────────────


def test_window_requires_both_endpoints(client_and_session):
    test_client, _session = client_and_session
    for params in ({"year_start": 700}, {"year_end": 750}):
        response = test_client.get("/api/works", params=params)
        assert response.status_code == 400
        assert "year_start" in response.json()["detail"]
        assert "year_end" in response.json()["detail"]


def test_window_rejects_inverted_range(client_and_session):
    test_client, _session = client_and_session
    response = test_client.get(
        "/api/works", params={"year_start": 800, "year_end": 700}
    )
    assert response.status_code == 400
    assert "year_start" in response.json()["detail"]


def test_window_rejects_non_integer_values(client_and_session):
    test_client, _session = client_and_session
    response = test_client.get(
        "/api/works", params={"year_start": "abc", "year_end": 800}
    )
    assert response.status_code == 422


def test_invalid_date_kind_is_rejected(client_and_session):
    test_client, _session = client_and_session
    response = test_client.get("/api/works", params={"date_kind": "dated"})
    assert response.status_code == 422


# ── SQL 接线：窗口与 date_kind ────────────────────────────────────────


def test_window_condition_uses_closed_intersection_and_open_bounds():
    sql = _sql(select(Work.id).where(_chronology_window_condition(700, 750)))
    # 闭区间：窗口端点计入。
    assert ">= 700" in sql
    assert "<= 750" in sql
    # 单边开放区间不因缺失边界被排除。
    assert "IS NULL" in sql
    # 只有带数值锚点的 certain/approximate/range 才参与窗口。
    assert "certainty" in sql
    assert "json_typeof" in sql
    assert "works.composition_date ->> 'range_start'" in sql
    assert "works.composition_date ->> 'range_end'" in sql


def test_kind_conditions_match_the_five_derived_kinds():
    expected = {
        "certain": ["certainty", "= 'certain'", "IS NOT NULL"],
        "approximate": ["certainty", "= 'approximate'", "IS NOT NULL"],
        "range": ["certainty", "= 'range'", "range_start", "range_end"],
        "dynasty": ["IS NOT true", "btrim", "era"],
        "unknown": ["IS NOT true", "btrim", "era"],
    }
    for kind, fragments in expected.items():
        sql = _sql(select(Work.id).where(_chronology_kind_condition(kind)))
        for fragment in fragments:
            assert fragment in sql, (kind, fragment, sql)


def test_kind_conditions_require_json_string_era():
    """非字符串 era 不能被 ->> 文本化成“仅朝代”（T15 §11.7）。"""
    dynasty_sql = _sql(select(Work.id).where(_chronology_kind_condition("dynasty")))
    unknown_sql = _sql(select(Work.id).where(_chronology_kind_condition("unknown")))

    for sql in (dynasty_sql, unknown_sql):
        assert "json_typeof" in sql
        assert "->> 'era'" in sql
        assert "= 'string'" in sql
    assert "NOT (" in unknown_sql
    # date_kind 只由 composition_date 派生，不借用作品编辑分类 dynasty_id。
    assert "dynasty_id" not in dynasty_sql


def test_chronology_conditions_never_reference_object_production_date():
    window_sql = _sql(select(Work.id).where(_chronology_window_condition(700, 800)))
    for kind in ("certain", "approximate", "range", "dynasty", "unknown"):
        kind_sql = _sql(select(Work.id).where(_chronology_kind_condition(kind)))
        assert "production_date" not in kind_sql
    assert "production_date" not in window_sql


def test_default_request_adds_no_chronology_predicates(client_and_session):
    test_client, session = client_and_session
    session.execute_results = [_Rows(scalars_values=[])]

    response = test_client.get("/api/works")

    assert response.status_code == 200
    sql = _sql(session.statements[0])
    assert "WHERE" not in sql


def test_single_year_negative_window_is_accepted(client_and_session):
    test_client, session = client_and_session
    session.execute_results = [_Rows(scalars_values=[])]

    response = test_client.get(
        "/api/works", params={"year_start": -221, "year_end": -221}
    )

    assert response.status_code == 200
    sql = _sql(session.statements[0])
    assert ">= -221" in sql
    assert "<= -221" in sql


def test_unknown_with_window_is_a_valid_empty_result(client_and_session):
    test_client, session = client_and_session
    session.scalar_value = 0
    session.execute_results = [_Rows(scalars_values=[])]

    response = test_client.get(
        "/api/works",
        params={
            "page": 1,
            "date_kind": "unknown",
            "year_start": 100,
            "year_end": 100,
        },
    )

    assert response.status_code == 200
    assert response.json()["items"] == []
    sql = _sql(session.scalar_statements[0])
    assert "IS NOT true" in sql
    assert ">= 100" in sql


def test_date_kind_and_window_apply_to_items_and_total(client_and_session):
    test_client, session = client_and_session
    session.scalar_value = 0
    session.execute_results = [_Rows(scalars_values=[])]

    response = test_client.get(
        "/api/works",
        params={
            "page": 1,
            "limit": 50,
            "year_start": 700,
            "year_end": 750,
            "date_kind": "range",
        },
    )

    assert response.status_code == 200
    assert response.json()["items"] == []
    for statement in (*session.scalar_statements, *session.statements):
        sql = _sql(statement)
        assert ">= 700" in sql
        assert "<= 750" in sql
        assert "date_kind" not in sql  # 参数名不应泄漏为列名
        assert "= 'range'" in sql


def test_window_outside_data_is_a_valid_empty_result(client_and_session):
    test_client, session = client_and_session
    session.scalar_value = 0
    session.execute_results = [_Rows(scalars_values=[])]

    response = test_client.get(
        "/api/works", params={"page": 1, "year_start": 5000, "year_end": 5001}
    )

    assert response.status_code == 200
    assert response.json() == {"items": [], "total": 0, "page": 1, "limit": 100}


# ── 分页：超过 500 条的集合仍可达 ─────────────────────────────────────


def test_works_pagination_reaches_items_beyond_500(client_and_session):
    test_client, session = client_and_session
    session.scalar_value = 501
    session.execute_results = [
        _Rows(scalars_values=[_work("w501", {})]),
        _Rows(rows=[]),  # _work_stats：该作品没有实物
    ]

    response = test_client.get("/api/works", params={"page": 6, "limit": 100})

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 501
    assert body["page"] == 6
    assert body["items"][0]["id"] == "w501"
    sql = _sql(session.statements[0])
    assert "LIMIT 100" in sql
    assert "OFFSET 500" in sql
