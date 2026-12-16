"""地点/区域契约的无需数据库测试（T31–T34）。

真实 PostgreSQL 的筛选、批量统计与迁移升级/回退仍需隔离测试库；
本文件只验证模型/摘要默认值、纯函数与 SQL 接线，避免把跳过当通过。
"""

from __future__ import annotations

import os

os.environ.setdefault(
    "DATABASE_URL", "postgresql+psycopg://test:test@127.0.0.1:1/test"
)

import pytest  # noqa: E402
from fastapi import HTTPException  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.dialects import postgresql  # noqa: E402

from app.db import get_session  # noqa: E402
from app.main import _coords_state, _object_counts, _validate_bounds, app  # noqa: E402
from app.models import Object as DbObject  # noqa: E402
from app.models import Place  # noqa: E402
from app.schemas import PlaceSummary  # noqa: E402


def test_place_model_has_nullable_city_column():
    column = Place.__table__.c.city
    assert column.nullable is True
    assert "city" in Place.__table__.c


def test_place_summary_defaults_city_to_unknown():
    summary = PlaceSummary(id="p1", name_zh="某地", kind="institution")
    assert summary.city is None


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
    def __init__(self, results):
        self.results = list(results)
        self.statements = []

    def execute(self, statement):
        self.statements.append(statement)
        return self.results.pop(0)

    def scalar(self, statement):
        return 0

    def get(self, model, identifier):
        return None


@pytest.fixture()
def client_and_session():
    session = _FakeSession([])

    def override_session():
        yield session

    app.dependency_overrides[get_session] = override_session
    with TestClient(app) as client:
        yield client, session
    app.dependency_overrides.clear()


def test_regions_endpoint_derives_sorted_options(client_and_session):
    client, session = client_and_session
    session.results = [
        _Rows(scalars_values=["陕西", "北京", None, "陕西"]),
        _Rows(rows=[("陕西", "西安"), ("陕西", "宝鸡"), ("北京", "北京"), ("陕西", None)]),
    ]

    response = client.get("/api/regions")

    assert response.status_code == 200
    assert response.json() == {
        "provinces": ["北京", "陕西"],
        "cities": {"北京": ["北京"], "陕西": ["宝鸡", "西安"]},
    }


def test_regions_endpoint_returns_empty_cities_without_city_data(client_and_session):
    client, session = client_and_session
    session.results = [
        _Rows(scalars_values=["陕西"]),
        _Rows(rows=[]),
    ]

    response = client.get("/api/regions")

    assert response.status_code == 200
    assert response.json() == {"provinces": ["陕西"], "cities": {}}


def test_places_city_filter_wiring(client_and_session):
    client, session = client_and_session
    session.results = [_Rows(scalars_values=[])]

    response = client.get("/api/places", params={"province": "陕西", "city": "西安"})

    assert response.status_code == 200
    assert response.json() == []
    sql = str(
        session.statements[0].compile(
            dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}
        )
    )
    assert "places.province = " in sql
    assert "places.city = " in sql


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
    )
    values.update(overrides)
    return Place(**values)


def test_coords_state_is_conservative():
    assert _coords_state(_place("none")) == "unknown"
    assert _coords_state(_place("secondary", longitude=108.9, latitude=34.3)) == "secondary"
    assert (
        _coords_state(
            _place(
                "institution",
                longitude=108.9,
                latitude=34.3,
                coordinate_meta={"verification": "institution"},
            )
        )
        == "institution"
    )
    assert (
        _coords_state(
            _place(
                "unknown-verification",
                longitude=108.9,
                latitude=34.3,
                coordinate_meta={"verification": "field-note"},
            )
        )
        == "secondary"
    )
    assert (
        _coords_state(
            _place(
                "non-dict-meta",
                longitude=108.9,
                latitude=34.3,
                coordinate_meta=["src-1"],
            )
        )
        == "secondary"
    )


def test_object_counts_counts_rows_not_works(client_and_session):
    # 同一作品两件实物在 COUNT(*) 中计 2；计数不涉及 work_id 去重。
    client, session = client_and_session
    session.results = [_Rows(rows=[("p1", 2), ("p2", 1)])]

    counts = _object_counts(session)

    assert counts == {"p1": 2, "p2": 1}
    sql = str(
        session.statements[0].compile(
            dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}
        )
    )
    assert "GROUP BY objects.collection_place_id" in sql
    assert "count(objects.id)" in sql.lower()


def test_object_counts_can_be_narrowed_to_given_places(client_and_session):
    session = _FakeSession([_Rows(rows=[("p2", 1)])])

    counts = _object_counts(session, ["p1", "p2", "p2", None])

    assert counts == {"p2": 1}
    sql = str(
        session.statements[0].compile(
            dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}
        )
    )
    # 重复与空 ID 被去掉，IN 列表里只剩地点。
    assert "objects.collection_place_id IN ('p1', 'p2')" in sql


def test_object_counts_without_places_issues_no_statement(client_and_session):
    client, session = client_and_session
    session.results = []

    assert _object_counts(session, []) == {}
    assert session.statements == []


def test_places_endpoint_counts_only_returned_places(client_and_session):
    client, session = client_and_session
    session.results = [
        _Rows(scalars_values=[_place("p1")]),
        _Rows(rows=[("p1", 5)]),
    ]

    response = client.get("/api/places")

    assert response.status_code == 200
    assert response.json()[0]["object_count"] == 5
    sql = str(
        session.statements[1].compile(
            dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}
        )
    )
    assert "objects.collection_place_id IN ('p1')" in sql


def test_places_endpoint_returns_batched_counts_and_coords_state(client_and_session):
    client, session = client_and_session
    p1 = _place(
        "p1",
        city="西安",
        longitude=108.9,
        latitude=34.3,
        coordinate_meta={"verification": "institution"},
    )
    p2 = _place("p2")
    session.results = [
        _Rows(scalars_values=[p1, p2]),
        _Rows(rows=[("p1", 2)]),
    ]

    response = client.get("/api/places")

    assert response.status_code == 200
    body = {item["id"]: item for item in response.json()}
    assert body["p1"]["object_count"] == 2
    assert body["p1"]["coords_state"] == "institution"
    assert body["p1"]["city"] == "西安"
    assert body["p2"]["object_count"] == 0
    assert body["p2"]["coords_state"] == "unknown"


def test_validate_bounds_accepts_all_or_none():
    assert _validate_bounds(None, None, None, None) is None
    assert _validate_bounds(108.0, 30.0, 110.0, 35.0) == (108.0, 30.0, 110.0, 35.0)


@pytest.mark.parametrize(
    "values",
    [
        (108.0, None, 110.0, 35.0),
        (None, 30.0, None, None),
    ],
)
def test_validate_bounds_requires_all_four(values):
    with pytest.raises(HTTPException) as error:
        _validate_bounds(*values)
    assert error.value.status_code == 400


@pytest.mark.parametrize(
    "values",
    [
        (-181.0, 30.0, 110.0, 35.0),
        (108.0, -91.0, 110.0, 35.0),
        (110.0, 30.0, 108.0, 35.0),
        (108.0, 36.0, 110.0, 35.0),
    ],
)
def test_validate_bounds_rejects_out_of_range_or_reversed(values):
    with pytest.raises(HTTPException) as error:
        _validate_bounds(*values)
    assert error.value.status_code == 400


def test_partial_bounds_return_400_without_query(client_and_session):
    client, session = client_and_session

    response = client.get("/api/places", params={"west": 108.0, "south": 30.0})

    assert response.status_code == 400
    assert session.statements == []


def test_bounds_filter_wiring_is_closed_interval(client_and_session):
    client, session = client_and_session
    session.results = [_Rows(scalars_values=[])]

    response = client.get(
        "/api/places",
        params={"west": 108.0, "south": 30.0, "east": 110.0, "north": 35.0},
    )

    assert response.status_code == 200
    assert response.json() == []
    sql = str(
        session.statements[0].compile(
            dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}
        )
    )
    assert "places.longitude >= 108.0" in sql
    assert "places.longitude <= 110.0" in sql
    assert "places.latitude >= 30.0" in sql
    assert "places.latitude <= 35.0" in sql
    assert "places.longitude IS NOT NULL" in sql
    assert "places.latitude IS NOT NULL" in sql


def test_object_response_embeds_place_summary_with_derived_fields(client_and_session):
    client, session = client_and_session
    place = _place(
        "p1",
        longitude=108.9,
        latitude=34.3,
        coordinate_meta={"verification": "institution"},
    )
    obj = DbObject(
        id="o1",
        work_id="w1",
        object_type="rubbing",
        title_zh="拓本",
        production_date={},
        survival_status="surviving",
        collection_kind="collection-institution",
        collection_place_id="p1",
    )
    session.results = [
        _Rows(scalars_values=[obj]),
        _Rows(scalars_values=[place]),
        _Rows(rows=[("p1", 2)]),
    ]

    response = client.get("/api/objects")

    assert response.status_code == 200
    body = response.json()
    assert body[0]["collection_place"]["object_count"] == 2
    assert body[0]["collection_place"]["coords_state"] == "institution"
    # 对象、关联地点、地点计数各一次查询，地点不按实物逐条 session.get。
    assert len(session.statements) == 3
    place_sql = str(
        session.statements[1].compile(
            dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}
        )
    )
    assert "places.id IN ('p1')" in place_sql
