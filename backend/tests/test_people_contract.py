"""T57/T58 人物契约的无需数据库测试。

真实 PostgreSQL 上的 collation、分页拼接、批量聚合与迁移升级仍需隔离测试库；
本文件验证五档书家状态、角色/确定度排序、作品预览、列表/详情响应形态与
SQL 接线，避免把跳过计为通过。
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
    _attribution_ref,
    _calligrapher_state,
    _ordered_roles,
    _person_order,
    _person_scope_condition,
    _person_search_filter,
    _person_summaries,
    _work_previews,
    app,
)
from app.models import Attribution, Dynasty, Object as DbObject, Person, Work  # noqa: E402
from app.schemas import (  # noqa: E402
    AttributionRef,
    PersonDetail,
    PersonPage,
    PersonSummary,
    WorkPreview,
    WorkSummary,
)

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

    def __init__(self, execute_results=None, scalar_value=0, get_value=None):
        self.execute_results = list(execute_results or [])
        self.scalar_value = scalar_value
        self.get_value = get_value
        self.statements = []
        self.scalar_statements = []

    def execute(self, statement):
        self.statements.append(statement)
        return self.execute_results.pop(0)

    def scalar(self, statement):
        self.scalar_statements.append(statement)
        return self.scalar_value

    def get(self, model, identifier):
        return self.get_value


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


def _person(person_id: str, **overrides):
    values = dict(
        id=person_id,
        title_zh=f"人物{person_id}",
        title_en=None,
        aliases=[],
        state="reviewed",
        dynasty_id=None,
        dynasty_source=None,
        zh=None,
        en=None,
        notes_zh=[],
        notes_en=[],
    )
    values.update(overrides)
    return Person(**values)


def _work(work_id: str, **overrides):
    values = dict(
        id=work_id,
        title_zh=f"作品{work_id}",
        title_en=None,
        aliases=[],
        study_category="bei",
        dynasty_id="tang",
        dynasty_qualifier=None,
        composition_date={},
        script=None,
        review_state="reviewed",
        notes_zh=[],
        notes_en=[],
        guide_people=[],
        guide_objects=[],
    )
    values.update(overrides)
    return Work(**values)


def _obj(object_id: str, work_id: str = "w1", **overrides):
    values = dict(
        id=object_id,
        work_id=work_id,
        object_type="rubbing",
        title_zh=f"实物{object_id}",
        title_en=None,
        production_date={},
        catalog_number=None,
        dimensions_raw=None,
        dimensions_note=None,
        survival_status="surviving",
        collection_kind="unknown",
        collection_place_id=None,
        collection_source_accessed_at=None,
        collection_assertion_as_of=None,
        collection_note_en=None,
        collection_note_zh=None,
        review_state="reviewed",
        notes_zh=[],
        notes_en=[],
    )
    values.update(overrides)
    return DbObject(**values)


def _attribution(
    attribution_id: int,
    role: str,
    certainty: str,
    *,
    person_id: str = "p1",
    work_id: str | None = None,
    object_id: str | None = None,
    name_zh: str = "示例",
):
    owner_type = "work" if work_id else "object"
    return Attribution(
        id=attribution_id,
        owner_type=owner_type,
        work_id=work_id,
        object_id=object_id,
        role=role,
        name_zh=name_zh,
        name_en=None,
        person_id=person_id,
        certainty=certainty,
        note_zh=None,
        note_en=None,
    )


# ── T16 §2.3：五档书家状态（契约向量 P1–P9） ────────────────────────────


def test_calligrapher_state_documented():
    attrs = [_attribution(1, "calligrapher", "documented", work_id="w1")]
    assert _calligrapher_state(attrs) == "documented"


def test_calligrapher_state_approximate():
    attrs = [_attribution(1, "calligrapher", "approximate", work_id="w1")]
    assert _calligrapher_state(attrs) == "approximate"


def test_calligrapher_state_disputed_and_unknown_certainty():
    assert (
        _calligrapher_state([_attribution(1, "calligrapher", "disputed", work_id="w1")])
        == "disputed"
    )
    assert (
        _calligrapher_state([_attribution(1, "calligrapher", "unknown", work_id="w1")])
        == "disputed"
    )


def test_calligrapher_state_related_for_non_writer_roles():
    assert _calligrapher_state([_attribution(1, "author", "documented", work_id="w1")]) == "related"
    assert _calligrapher_state([_attribution(1, "copyist", "documented", work_id="w1")]) == "related"
    assert _calligrapher_state([]) == "none"


def test_calligrapher_state_keeps_disputed_writer_in_scope_and_uses_strongest():
    attrs = [
        _attribution(1, "calligrapher", "disputed", work_id="w1"),
        _attribution(2, "author", "documented", work_id="w1"),
    ]
    assert _calligrapher_state(attrs) == "disputed"


# ── 角色与确定度排序 ────────────────────────────────────────────────────


def test_ordered_roles_uses_t16_order_and_keeps_unknown_values():
    attrs = [
        _attribution(1, "sponsor", "documented", work_id="w1"),
        _attribution(2, "calligrapher", "documented", work_id="w1"),
        _attribution(3, "custom-role", "documented", work_id="w1"),
        _attribution(4, "author", "documented", work_id="w1"),
        _attribution(5, "calligrapher", "disputed", work_id="w2"),
    ]
    assert _ordered_roles(attrs) == ["calligrapher", "author", "sponsor", "custom-role"]


def test_attribution_ref_keeps_raw_values_and_notes():
    ref = _attribution_ref(
        Attribution(
            id=1,
            owner_type="work",
            work_id="w1",
            object_id=None,
            role="calligrapher",
            name_zh="示例",
            name_en="Example",
            person_id="p1",
            certainty="disputed",
            note_zh="待考",
            note_en="Uncertain",
        )
    )
    assert ref == AttributionRef(
        role="calligrapher",
        certainty="disputed",
        name_zh="示例",
        name_en="Example",
        note_zh="待考",
        note_en="Uncertain",
    )


# ── T16 §4.2：作品预览选择 ──────────────────────────────────────────────


def test_work_previews_prefer_documented_writer_then_other_roles():
    work_map = {
        "w1": [_attribution(1, "author", "documented", work_id="w1")],
        "w2": [_attribution(2, "calligrapher", "approximate", work_id="w2")],
        "w3": [_attribution(3, "calligrapher", "documented", work_id="w3")],
        "w4": [_attribution(4, "calligrapher", "disputed", work_id="w4")],
    }
    works = {work_id: _work(work_id) for work_id in work_map}
    previews = _work_previews(work_map, works)
    assert [preview.id for preview in previews] == ["w3", "w2", "w4"]
    assert all(isinstance(preview, WorkPreview) for preview in previews)
    assert previews[0].role == "calligrapher"
    assert previews[0].certainty == "documented"


def test_work_previews_cap_three_and_skip_missing_work_rows():
    work_map = {
        f"w{index}": [_attribution(index, "calligrapher", "documented", work_id=f"w{index}")]
        for index in range(1, 6)
    }
    works = {f"w{index}": _work(f"w{index}") for index in range(1, 3)}
    previews = _work_previews(work_map, works)
    assert [preview.id for preview in previews] == ["w1", "w2"]


def test_work_previews_empty_for_object_only_person():
    assert _work_previews({}, {}) == []


# ── SQL 接线 ────────────────────────────────────────────────────────────


def test_person_search_filter_matches_names_and_aliases_only():
    sql = _sql(_person_search_filter("示例"))
    assert "people.title_zh ILIKE" in sql
    assert "people.title_en ILIKE" in sql
    assert "array_to_string(people.aliases" in sql
    assert "people.zh" not in sql
    assert "people.en" not in sql


def test_person_scope_condition_requires_explicit_writer_roles():
    sql = _sql(select(Person.id).where(_person_scope_condition()))
    assert "EXISTS (SELECT" in sql
    assert "NOT EXISTS" not in sql
    assert "attributions.role IN" in sql
    assert "author-and-calligrapher" in sql
    assert "calligrapher" in sql
    assert "attributions.person_id = people.id" in sql


def test_person_order_sorts_by_dynasty_then_name_then_id_with_nulls_last():
    sql = _sql(
        select(Person.id)
        .outerjoin(Dynasty, Dynasty.id == Person.dynasty_id)
        .order_by(*_person_order())
    )
    assert "dynasties.sort_order ASC NULLS LAST" in sql
    assert "people.title_zh ASC" in sql
    assert "people.id ASC" in sql


# ── 列表响应形态 ────────────────────────────────────────────────────────


def test_person_summary_defaults_preserve_old_clients():
    summary = PersonSummary(id="p1", title_zh="示例", state="reviewed")
    assert summary.calligrapher_state == "none"
    assert summary.roles == []
    assert summary.attributed_work_count == 0
    assert summary.attributed_object_count == 0
    assert summary.works_preview == []


def test_bare_people_list_keeps_array_shape(client_and_session):
    client, session = client_and_session
    person = _person("p1", title_zh="蔡襄")
    session.execute_results = [
        _Rows(scalars_values=[person]),
        _Rows(scalars_values=[]),
    ]

    response = client.get("/api/people")

    assert response.status_code == 200
    body = response.json()
    assert isinstance(body, list)
    assert body[0]["id"] == "p1"
    assert body[0]["calligrapher_state"] == "none"
    # scope=all（默认）不得误加 calligrapher 范围条件。
    sql = _sql(session.statements[0])
    assert "attributions.role IN" not in sql


def test_paginated_people_list_returns_envelope_and_batched_preview(client_and_session):
    client, session = client_and_session
    person = _person("p1", title_zh="蔡襄")
    attribution = _attribution(1, "calligrapher", "documented", work_id="w1")
    session.scalar_value = 1
    session.execute_results = [
        _Rows(scalars_values=[person]),
        _Rows(scalars_values=[attribution]),
        _Rows(scalars_values=[_work("w1", title_zh="万安桥记")]),
    ]

    response = client.get("/api/people", params={"scope": "calligrapher", "page": 1, "limit": 50})

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 1
    assert body["page"] == 1
    assert body["limit"] == 50
    item = body["items"][0]
    assert item["calligrapher_state"] == "documented"
    assert item["roles"] == ["calligrapher"]
    assert item["attributed_work_count"] == 1
    assert item["works_preview"] == [
        {
            "id": "w1",
            "title_zh": "万安桥记",
            "title_en": None,
            "role": "calligrapher",
            "certainty": "documented",
        }
    ]
    # 人物列表、合同一批署名、一批预览作品；不逐人请求详情。
    assert len(session.statements) == 3
    assert "attributions.role IN" in _sql(session.statements[0])


def test_people_dynasty_filter_is_wired_and_unknown_returns_empty(client_and_session):
    client, session = client_and_session
    session.execute_results = [
        _Rows(scalars_values=[]),
        _Rows(scalars_values=[]),
    ]

    response = client.get("/api/people", params={"dynasty": "missing"})

    assert response.status_code == 200
    assert response.json() == []
    assert "people.dynasty_id = 'missing'" in _sql(session.statements[0])


def test_person_summaries_batches_attributions_without_detail_queries():
    session = _FakeSession(
        execute_results=[
            _Rows(scalars_values=[_attribution(1, "calligrapher", "documented", work_id="w1")]),
            _Rows(scalars_values=[_work("w1")]),
        ]
    )
    summaries = _person_summaries(session, [_person("p1")])
    assert summaries[0].calligrapher_state == "documented"
    assert len(session.statements) == 2


# ── 详情响应 ────────────────────────────────────────────────────────────


def test_person_detail_returns_work_links_sources_and_legacy_works(client_and_session):
    client, session = client_and_session
    person = _person("p1", title_zh="蔡襄", zh="简介")
    session.get_value = person
    session.execute_results = [
        _Rows(
            scalars_values=[
                _attribution(1, "calligrapher", "documented", work_id="w1"),
                _attribution(2, "author", "documented", work_id="w1"),
                _attribution(3, "engraver", "disputed", work_id="w2"),
            ]
        ),
        _Rows(scalars_values=[_work("w1"), _work("w2")]),
        _Rows(rows=[]),  # _work_stats：本测试不构造实物
        _Rows(scalars_values=[]),  # 人物级来源
    ]

    response = client.get("/api/people/p1")

    assert response.status_code == 200
    body = response.json()
    assert body["calligrapher_state"] == "documented"
    assert body["roles"] == ["calligrapher", "author", "engraver"]
    assert body["attributed_work_count"] == 2
    assert [link["work"]["id"] for link in body["work_links"]] == ["w1", "w2"]
    first = body["work_links"][0]
    assert first["primary_attribution"] is True
    assert [item["role"] for item in first["attributions"]] == ["calligrapher", "author"]
    assert [work["id"] for work in body["works"]] == ["w1", "w2"]
    assert body["objects"] == []
    assert body["object_links"] == []
    assert body["sources"] == []


def test_person_detail_object_only_person_keeps_object_links(client_and_session):
    client, session = client_and_session
    person = _person("p1", title_zh="蔡襄")
    session.get_value = person
    session.execute_results = [
        _Rows(scalars_values=[_attribution(1, "calligrapher", "documented", object_id="o1")]),
        _Rows(scalars_values=[_obj("o1")]),
        _Rows(scalars_values=[]),  # 人物级来源
    ]

    response = client.get("/api/people/p1")

    assert response.status_code == 200
    body = response.json()
    assert body["works"] == []
    assert body["work_links"] == []
    assert body["attributed_object_count"] == 1
    assert [link["object"]["id"] for link in body["object_links"]] == ["o1"]
    assert body["object_links"][0]["primary_attribution"] is True


def test_person_detail_not_found(client_and_session):
    client, session = client_and_session
    session.get_value = None

    response = client.get("/api/people/missing")

    assert response.status_code == 404
    assert "not found" in response.json()["detail"]


def test_person_page_schema_shape():
    page = PersonPage(
        items=[PersonSummary(id="p1", title_zh="示例", state="reviewed")],
        total=1,
        page=1,
        limit=100,
    )
    assert page.model_dump()["items"][0]["calligrapher_state"] == "none"


def test_person_detail_inherits_summary_fields():
    detail = PersonDetail(id="p1", title_zh="示例", state="reviewed")
    assert isinstance(detail, PersonSummary)
    assert detail.work_links == []
    assert detail.sources == []
    assert isinstance(WorkSummary.model_validate(_work("w1")), WorkSummary)
