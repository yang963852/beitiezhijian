"""T73 实物与作品详情中文献来源回填的无需数据库测试。

Claim.sources 与 ProvenanceEvent.sources 一直在响应契约里，但此前没有任何
查询给它们赋值，两条字段恒为空数组。本文件验证事件与考证主张的来源按
source_refs 的 entity_type（'event' / 'claim'）批量回填，且不逐条查询。

真实 PostgreSQL 上的 join 结果需隔离测试库；本文件不把跳过计为通过。
"""

from __future__ import annotations

import os
from datetime import date

os.environ.setdefault(
    "DATABASE_URL", "postgresql+psycopg://test:test@127.0.0.1:1/test"
)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.dialects import postgresql  # noqa: E402

from app.db import get_session  # noqa: E402
from app.main import _object_detail, _sources_map, _work_detail, app  # noqa: E402
from app.models import (  # noqa: E402
    Claim,
    Object as DbObject,
    Place,
    ProvenanceEvent,
    Source,
    Work,
)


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
    """按顺序返回预设结果；结果用尽后再有查询即报错，防止多余的隐式查询。"""

    def __init__(self, execute_results=None, get_value=None):
        self.execute_results = list(execute_results or [])
        self.get_value = get_value
        self.statements = []

    def execute(self, statement):
        self.statements.append(statement)
        return self.execute_results.pop(0)

    def scalar(self, statement):
        return 0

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


def _source(source_id: str, title: str | None = None) -> Source:
    return Source(
        id=source_id,
        kind="book",
        title=title or f"文献{source_id}",
        publisher=None,
        url=None,
        publication_date=None,
        accessed_at=date(2026, 1, 1),
        locator=None,
        note=None,
    )


def _object(object_id: str = "o1") -> DbObject:
    return DbObject(
        id=object_id,
        work_id="w1",
        object_type="rubbing",
        title_zh="拓本",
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
        review_note_en=None,
        review_note_zh=None,
        notes_zh=[],
        notes_en=[],
    )


def _event(event_id: str, object_id: str = "o1") -> ProvenanceEvent:
    return ProvenanceEvent(
        id=event_id,
        object_id=object_id,
        type="出土",
        date={},
        place_id=None,
        place_wording=None,
        reference_note=None,
        short_label=None,
        summary_en=None,
        summary_zh=None,
        certainty="documented",
    )


def _claim(claim_id: str, owner_type: str = "object") -> Claim:
    return Claim(
        id=claim_id,
        owner_type=owner_type,
        work_id="w1" if owner_type == "work" else None,
        object_id="o1" if owner_type == "object" else None,
        kind="source-report",
        predicate="作者",
        value="待考",
        voice=None,
        person_id=None,
        stance="neutral",
        certainty="documented",
        locator="卷一",
        note_en=None,
        note_zh=None,
    )


def _work(work_id: str = "w1") -> Work:
    return Work(
        id=work_id,
        title_zh="作品",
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


# ── 批量查询本体 ──────────────────────────────────────────────────────────


def test_sources_map_groups_by_entity_and_filters_entity_type():
    src_a, src_b = _source("src-a"), _source("src-b")
    session = _FakeSession(
        execute_results=[_Rows(rows=[("e2", src_b), ("e1", src_a), ("e1", src_b)])]
    )

    grouped = _sources_map(session, "event", ["e1", "e2", "e1"])

    assert list(grouped) == ["e2", "e1"]
    assert [source.id for source in grouped["e1"]] == ["src-a", "src-b"]
    assert [source.id for source in grouped["e2"]] == ["src-b"]
    assert len(session.statements) == 1
    sql = _sql(session.statements[0])
    assert "source_refs.entity_type = 'event'" in sql
    assert "source_refs.entity_id IN ('e1', 'e2')" in sql
    assert "JOIN sources ON sources.id = source_refs.source_id" in sql


def test_sources_map_deduplicates_ids_and_skips_empty_input():
    session = _FakeSession(execute_results=[_Rows(rows=[])])

    _sources_map(session, "claim", ["c1", "c1", "c2"])

    assert "IN ('c1', 'c2')" in _sql(session.statements[0])

    assert _sources_map(session, "claim", []) == {}
    assert len(session.statements) == 1


# ── 实物详情 ─────────────────────────────────────────────────────────────


def test_object_detail_counts_objects_of_its_place_only():
    obj = _object()
    obj.collection_place_id = "p1"
    session = _FakeSession(
        execute_results=[
            _Rows(rows=[("p1", 4)]),  # _object_counts：只统计 p1
            _Rows(scalars_values=[]),  # events
            _Rows(scalars_values=[]),  # relationships
            _Rows(scalars_values=[]),  # incoming relationships
            _Rows(scalars_values=[]),  # media
            _Rows(scalars_values=[]),  # claims
            _Rows(scalars_values=[]),  # 实物自身来源
        ],
        get_value=Place(id="p1", name_zh="地点p1", kind="institution"),
    )

    detail = _object_detail(session, obj)

    assert detail.collection_place is not None
    assert detail.collection_place.object_count == 4
    assert "objects.collection_place_id IN ('p1')" in _sql(session.statements[0])
    assert not session.execute_results, "every prepared result must be consumed"


def test_object_detail_fills_event_and_claim_sources_with_one_query_each():
    src_1, src_2 = _source("src-1"), _source("src-2")
    session = _FakeSession(
        execute_results=[
            _Rows(scalars_values=[_event("ev-1"), _event("ev-2")]),
            _Rows(rows=[("ev-1", src_1)]),  # event 来源
            _Rows(scalars_values=[]),  # relationships（本实物指向其它实物）
            _Rows(scalars_values=[]),  # incoming_relationships
            _Rows(scalars_values=[]),  # media
            _Rows(scalars_values=[_claim("cl-1"), _claim("cl-2")]),
            _Rows(rows=[("cl-2", src_2)]),  # claim 来源
            _Rows(scalars_values=[]),  # 实物自身来源
        ]
    )

    detail = _object_detail(session, _object())

    assert [event.id for event in detail.provenance_events] == ["ev-1", "ev-2"]
    assert [source.id for source in detail.provenance_events[0].sources] == ["src-1"]
    assert detail.provenance_events[1].sources == []
    assert [source.id for source in detail.claims[0].sources] == []
    assert [source.id for source in detail.claims[1].sources] == ["src-2"]
    event_sources_sql = _sql(session.statements[1])
    claim_sources_sql = _sql(session.statements[6])
    assert "source_refs.entity_type = 'event'" in event_sources_sql
    assert "source_refs.entity_type = 'claim'" in claim_sources_sql
    assert len(session.statements) == 8
    assert not session.execute_results, "every prepared result must be consumed"


def test_object_detail_skips_source_queries_without_events_or_claims():
    session = _FakeSession(
        execute_results=[
            _Rows(scalars_values=[]),  # events
            _Rows(scalars_values=[]),  # relationships
            _Rows(scalars_values=[]),  # incoming_relationships
            _Rows(scalars_values=[]),  # media
            _Rows(scalars_values=[]),  # claims
            _Rows(scalars_values=[]),  # 实物自身来源
        ]
    )

    detail = _object_detail(session, _object())

    assert detail.provenance_events == []
    assert detail.claims == []
    assert len(session.statements) == 6
    assert not session.execute_results


def test_object_endpoint_returns_sources_on_events_and_claims(client_and_session):
    client, session = client_and_session
    session.get_value = _object()
    session.execute_results = [
        _Rows(scalars_values=[_event("ev-1")]),
        _Rows(rows=[("ev-1", _source("src-1"))]),
        _Rows(scalars_values=[]),  # relationships
        _Rows(scalars_values=[]),  # incoming_relationships
        _Rows(scalars_values=[]),  # media
        _Rows(scalars_values=[_claim("cl-1")]),
        _Rows(rows=[("cl-1", _source("src-2"))]),
        _Rows(scalars_values=[]),  # 实物自身来源
    ]

    response = client.get("/api/objects/o1")

    assert response.status_code == 200
    body = response.json()
    assert body["provenance_events"][0]["sources"][0]["id"] == "src-1"
    assert body["claims"][0]["sources"][0]["id"] == "src-2"
    # 来源只暴露 Source 契约字段，不泄漏 source_refs 的实体关联列。
    assert set(body["claims"][0]["sources"][0]) == {
        "id", "kind", "title", "publisher", "url",
        "publication_date", "accessed_at", "locator", "note",
    }


# ── 作品详情 ─────────────────────────────────────────────────────────────


def test_work_detail_fills_claim_sources():
    session = _FakeSession(
        execute_results=[
            _Rows(rows=[]),  # _work_stats
            _Rows(scalars_values=[]),  # attributions
            _Rows(scalars_values=[_claim("cl-1", "work")]),
            _Rows(rows=[("cl-1", _source("src-1"))]),
            _Rows(scalars_values=[]),  # work sources
            _Rows(scalars_values=[]),  # work-guide sources
        ]
    )

    detail = _work_detail(session, _work())

    assert [source.id for source in detail.claims[0].sources] == ["src-1"]
    assert not session.execute_results


def test_work_endpoint_returns_claim_sources(client_and_session):
    client, session = client_and_session
    session.get_value = _work()
    session.execute_results = [
        _Rows(rows=[]),  # _work_stats
        _Rows(scalars_values=[]),  # attributions
        _Rows(scalars_values=[_claim("cl-1", "work")]),
        _Rows(rows=[("cl-1", _source("src-1"))]),
        _Rows(scalars_values=[]),  # work sources
        _Rows(scalars_values=[]),  # work-guide sources
    ]

    response = client.get("/api/works/w1")

    assert response.status_code == 200
    assert response.json()["claims"][0]["sources"][0]["id"] == "src-1"
