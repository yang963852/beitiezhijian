"""T73 实物关系双向可见性的无需数据库测试。

关系行只存一次（from → to）。此前实物详情只查“本实物指向其它实物”的
关系，拓本能看到原石，原石却看不到指向自己的拓本。现在详情另返回
incoming_relationships（其它实物指向本实物），原有 relationships 不变。

真实 PostgreSQL 上的查询结果需隔离测试库；本文件不把跳过计为通过。
"""

from __future__ import annotations

import os

os.environ.setdefault(
    "DATABASE_URL", "postgresql+psycopg://test:test@127.0.0.1:1/test"
)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.dialects import postgresql  # noqa: E402

from app.db import get_session  # noqa: E402
from app.main import (  # noqa: E402
    _incoming_relationships,
    _object_detail,
    _relationships,
    app,
)
from app.models import Object as DbObject  # noqa: E402
from app.models import ObjectRelationship  # noqa: E402


class _Rows:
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


def _object(object_id: str) -> DbObject:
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


def _relationship(from_id: str, to_id: str, type_: str = "rubbing-of"):
    return ObjectRelationship(
        id=1,
        from_object_id=from_id,
        to_object_id=to_id,
        type=type_,
        note_en=None,
    )


# 关系行只存一次：拓本 → 原石。
STELE, RUBBING = "stele-cao-quan", "rubbing-cao-quan"


def _detail_with(session, obj, relationships, incoming):
    session.execute_results = [
        _Rows(scalars_values=[]),  # events
        _Rows(scalars_values=relationships),
        _Rows(scalars_values=incoming),
        _Rows(scalars_values=[]),  # media
        _Rows(scalars_values=[]),  # claims
        _Rows(scalars_values=[]),  # 实物自身来源
    ]
    return _object_detail(session, obj)


def test_outgoing_and_incoming_queries_read_opposite_ends():
    session = _FakeSession([_Rows(scalars_values=[]), _Rows(scalars_values=[])])

    assert _relationships(session, STELE) == []
    assert _incoming_relationships(session, STELE) == []

    outgoing_sql = _sql(session.statements[0])
    incoming_sql = _sql(session.statements[1])
    assert "WHERE object_relationships.from_object_id = 'stele-cao-quan'" in outgoing_sql
    assert "WHERE object_relationships.to_object_id = 'stele-cao-quan'" in incoming_sql
    # 各自的 WHERE 只按一端过滤（ORDER BY 也会出现另一端的列名，故只看 WHERE 段）。
    outgoing_where = outgoing_sql.split("WHERE", 1)[1].split("ORDER BY", 1)[0]
    incoming_where = incoming_sql.split("WHERE", 1)[1].split("ORDER BY", 1)[0]
    assert "to_object_id" not in outgoing_where
    assert "from_object_id" not in incoming_where
    assert incoming_sql.rstrip().endswith("ORDER BY object_relationships.from_object_id")


def test_source_object_sees_the_relationship_as_outgoing():
    session = _FakeSession()
    session.execute_results = [
        _Rows(scalars_values=[]),  # events
        _Rows(scalars_values=[_relationship(RUBBING, STELE)]),
        _Rows(scalars_values=[]),
        _Rows(scalars_values=[]),  # media
        _Rows(scalars_values=[]),  # claims
        _Rows(scalars_values=[]),  # 实物自身来源
    ]

    detail = _object_detail(session, _object(RUBBING))

    assert [(item.type, item.to_object_id) for item in detail.relationships] == [
        ("rubbing-of", STELE)
    ]
    assert detail.incoming_relationships == []
    assert not session.execute_results


def test_target_object_sees_the_same_relationship_as_incoming():
    session = _FakeSession()

    detail = _detail_with(
        session,
        _object(STELE),
        relationships=[],
        incoming=[_relationship(RUBBING, STELE)],
    )

    assert detail.relationships == []
    assert [
        (item.type, item.from_object_id, item.note_en)
        for item in detail.incoming_relationships
    ] == [("rubbing-of", RUBBING, None)]
    assert not session.execute_results


def test_each_direction_keeps_its_own_rows():
    session = _FakeSession()

    detail = _detail_with(
        session,
        _object(STELE),
        relationships=[_relationship(STELE, "fragment-a", "has-fragment")],
        incoming=[
            _relationship(RUBBING, STELE),
            _relationship("recarving-b", STELE, "recarving-of"),
        ],
    )

    assert [item.to_object_id for item in detail.relationships] == ["fragment-a"]
    assert [item.from_object_id for item in detail.incoming_relationships] == [
        RUBBING,
        "recarving-b",
    ]


def test_endpoint_exposes_both_directions(client_and_session):
    client, session = client_and_session
    session.get_value = _object(STELE)
    session.execute_results = [
        _Rows(scalars_values=[]),  # events
        _Rows(scalars_values=[]),  # relationships
        _Rows(scalars_values=[_relationship(RUBBING, STELE)]),
        _Rows(scalars_values=[]),  # media
        _Rows(scalars_values=[]),  # claims
        _Rows(scalars_values=[]),  # 实物自身来源
    ]

    response = client.get(f"/api/objects/{STELE}")

    assert response.status_code == 200
    body = response.json()
    assert body["relationships"] == []
    assert body["incoming_relationships"] == [
        {"type": "rubbing-of", "from_object_id": RUBBING, "note_en": None}
    ]


def test_incoming_relationship_schema_fields():
    from app.schemas import IncomingObjectRelationship

    item = IncomingObjectRelationship(type="rubbing-of", from_object_id=RUBBING)
    assert set(item.model_dump()) == {"type", "from_object_id", "note_en"}
