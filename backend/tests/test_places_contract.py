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
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.dialects import postgresql  # noqa: E402

from app.db import get_session  # noqa: E402
from app.main import app  # noqa: E402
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
