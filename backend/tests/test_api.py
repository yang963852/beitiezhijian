"""API 测试：在已导入数据的 PostgreSQL 上运行。

前置条件（见 README）：
    alembic upgrade head
    （初始数据已一次性导入；数据库不可达或为空时自动跳过测试，
    确保裸仓库仍能通过 `pytest -q` 收集。）
"""

from __future__ import annotations

import os

import pytest
from fastapi.testclient import TestClient  # FastAPI 测试客户端（基于 httpx）
from sqlalchemy import func, select

from app.db import SessionLocal    # 数据库会话工厂
from app.main import app           # FastAPI 应用实例
from app.models import Object as DbObject, Work  # ORM 模型

# 创建测试客户端，模拟 HTTP 请求
client = TestClient(app)


@pytest.fixture(scope="module", autouse=True)
def database_ready():
    try:
        with SessionLocal() as session:
            count = session.scalar(select(func.count()).select_from(Work.__table__))
    except Exception:
        count = 0
    if not count:
        pytest.skip("database empty — run the migration tool first")


def test_health():
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_dynasties_ordered():
    res = client.get("/api/dynasties")
    assert res.status_code == 200
    dynasties = res.json()
    assert len(dynasties) == 21
    orders = [d["sort_order"] for d in dynasties]
    assert orders == sorted(orders)
    assert dynasties[0]["id"] == "pre-qin"


def test_stats():
    res = client.get("/api/stats")
    assert res.status_code == 200
    stats = res.json()
    assert stats["works"] >= 180
    assert stats["objects"] >= 200
    assert stats["sources"] >= 400
    assert stats["events"] >= 100


def test_work_detail_and_sources():
    res = client.get("/api/works/cao-quan-bei")
    assert res.status_code == 200
    work = res.json()
    assert work["title_zh"] == "曹全碑"
    assert work["study_category"] == "bei"
    assert work["object_count"] >= 1
    assert len(work["sources"]) >= 2
    # fallback: en title exists for this well-documented work
    assert work["title_en"]


def test_work_not_found():
    res = client.get("/api/works/does-not-exist")
    assert res.status_code == 404


def test_works_filter_by_dynasty_and_category():
    res = client.get("/api/works", params={"dynasty": "eastern-han", "category": "bei"})
    assert res.status_code == 200
    for w in res.json():
        assert w["dynasty_id"] == "eastern-han"
        assert w["study_category"] == "bei"

    only_tie = client.get("/api/works", params={"category": "tie"}).json()
    assert only_tie
    assert all(w["study_category"] == "tie" for w in only_tie)


def test_works_search():
    res = client.get("/api/works", params={"q": "曹全"})
    assert res.status_code == 200
    hits = res.json()
    assert any(w["id"] == "cao-quan-bei" for w in hits)


def test_object_detail_with_collection_and_events():
    res = client.get("/api/objects/stele-cao-quan")
    assert res.status_code == 200
    obj = res.json()
    assert obj["work_id"] == "cao-quan-bei"
    assert obj["survival_status"] == "surviving"
    assert obj["collection_place"]["id"] == "place-xian-beilin-museum"
    assert obj["collection_place"]["name_zh"]


def test_objects_filter_by_place():
    res = client.get("/api/objects", params={"place_id": "place-xian-beilin-museum"})
    assert res.status_code == 200
    for o in res.json():
        assert o["collection_place"]["id"] == "place-xian-beilin-museum"


def test_place_detail_with_objects():
    res = client.get("/api/places/place-xian-beilin-museum")
    assert res.status_code == 200
    place = res.json()
    assert place["object_count"] >= 1
    assert len(place["objects"]) == place["object_count"]
    assert place["sources"]


def test_place_list_map_data():
    res = client.get("/api/places")
    assert res.status_code == 200
    places = res.json()
    assert len(places) >= 60
    with_coords = [p for p in places if p["longitude"] is not None]
    assert len(with_coords) == 39  # matches the migrated corpus


def test_place_objects_endpoint():
    res = client.get("/api/places/place-xian-beilin-museum/objects")
    assert res.status_code == 200
    assert res.json()


def test_source_detail():
    res = client.get("/api/sources/src-beilin-caoquan")
    assert res.status_code == 200
    src = res.json()
    assert src["title"]
    assert src["accessed_at"]


def test_person_detail():
    res = client.get("/api/people/cai-xiang")
    assert res.status_code == 200
    person = res.json()
    assert person["title_zh"] == "蔡襄"
    assert person["works"]  # attributed works derived via attributions


# ── T30：中英文检索（需已导入语料的数据库；否则本模块整体跳过） ──────────


def _first_english(records: list[dict], field: str) -> tuple[dict, str]:
    """返回第一条具有非空英文字段的记录。

    字段缺失说明响应契约回归，应失败；字段存在但全为空才跳过（语料缺英译）。
    """
    if not records:
        pytest.skip("corpus empty")
    if field not in records[0]:
        pytest.fail(f"response contract no longer exposes {field}")
    for record in records:
        value = record.get(field)
        if isinstance(value, str) and value.strip():
            return record, value
    pytest.skip(f"corpus has no non-empty {field} to test English search")


def test_search_works_by_english_title():
    work = client.get("/api/works/cao-quan-bei").json()
    assert work["title_en"]
    unfiltered = client.get("/api/works").json()
    res = client.get("/api/works", params={"q": work["title_en"]})
    assert res.status_code == 200
    hits = res.json()
    assert any(w["id"] == "cao-quan-bei" for w in hits)
    assert len(hits) < len(unfiltered)


def test_search_objects_by_english_title():
    records = client.get("/api/objects").json()
    record, value = _first_english(records, "title_en")
    res = client.get("/api/objects", params={"q": value})
    assert res.status_code == 200
    hits = res.json()
    assert any(o["id"] == record["id"] for o in hits)
    assert len(hits) < len(records)


def test_search_places_by_english_name():
    records = client.get("/api/places").json()
    record, value = _first_english(records, "name_en")
    res = client.get("/api/places", params={"q": value})
    assert res.status_code == 200
    hits = res.json()
    assert any(p["id"] == record["id"] for p in hits)
    assert len(hits) < len(records)


def test_search_people_by_english_name():
    records = client.get("/api/people").json()
    record, value = _first_english(records, "title_en")
    res = client.get("/api/people", params={"q": value})
    assert res.status_code == 200
    hits = res.json()
    assert any(p["id"] == record["id"] for p in hits)
    assert len(hits) < len(records)


# ── T32：区域选项与城市筛选（需已导入语料与 city 数据） ──────────────────


def test_regions_options_are_derived_and_sorted():
    res = client.get("/api/regions")
    assert res.status_code == 200
    data = res.json()
    assert data["provinces"] == sorted(data["provinces"])
    assert len(data["provinces"]) >= 1
    for province, cities in data["cities"].items():
        assert province in data["provinces"]
        assert cities == sorted(cities)


def test_places_filter_by_city():
    regions = client.get("/api/regions").json()
    candidates = [
        (province, city)
        for province, cities in regions["cities"].items()
        for city in cities
    ]
    if not candidates:
        pytest.skip("city data not backfilled yet (T31)")

    province, city = candidates[0]
    res = client.get("/api/places", params={"province": province, "city": city})
    assert res.status_code == 200
    places = res.json()
    assert places
    for place in places:
        assert place["province"] == province
        assert place["city"] == city

    wrong = client.get("/api/places", params={"province": province, "city": "不存在市"})
    assert wrong.status_code == 200
    assert wrong.json() == []


# ── T33：地点摘要实物数与坐标核实状态（需已导入语料） ──────────────────


def test_place_summary_object_count_matches_detail():
    # 候选地点从数据库独立确定，避免用被测接口自身作为前提。
    with SessionLocal() as session:
        place_id = session.scalar(
            select(DbObject.collection_place_id)
            .where(DbObject.collection_place_id.is_not(None))
            .limit(1)
        )
    if not place_id:
        pytest.skip("corpus has no object assigned to a place")

    places = client.get("/api/places").json()
    summary = next((place for place in places if place["id"] == place_id), None)
    assert summary is not None
    assert summary["object_count"] > 0
    detail = client.get(f"/api/places/{place_id}").json()
    assert summary["object_count"] == detail["object_count"]
    assert summary["object_count"] == len(detail["objects"])

    # 内嵌在实物响应中的地点摘要必须与 /api/places 同源同值。
    if detail["objects"]:
        obj = client.get(f"/api/objects/{detail['objects'][0]['id']}").json()
        embedded = obj["collection_place"]
        assert embedded["object_count"] == summary["object_count"]
        assert embedded["coords_state"] == summary["coords_state"]

    # 计数单位是实物行，不是作品数；无重复作品时由无库测试覆盖同一作品两件实物。
    work_ids = [obj["work_id"] for obj in detail["objects"]]
    if len(work_ids) != len(set(work_ids)):
        assert summary["object_count"] > len(set(work_ids))


def test_place_summary_coords_state_is_consistent():
    places = client.get("/api/places").json()
    for place in places:
        if place["longitude"] is None or place["latitude"] is None:
            assert place["coords_state"] == "unknown"
        else:
            assert place["coords_state"] in {"institution", "secondary"}


# ── T34：矩形范围查询（需已导入语料） ──────────────────────────────────


def _bounds_around(place: dict) -> dict:
    return {
        "west": place["longitude"],
        "south": place["latitude"],
        "east": place["longitude"],
        "north": place["latitude"],
    }


def test_bounds_include_boundary_and_exclude_unlocated():
    places = client.get("/api/places").json()
    located = [place for place in places if place["longitude"] is not None]
    if not located:
        pytest.skip("corpus has no located place")

    target = located[0]
    res = client.get("/api/places", params=_bounds_around(target))
    assert res.status_code == 200
    hits = res.json()
    assert any(place["id"] == target["id"] for place in hits)
    assert all(place["longitude"] is not None for place in hits)


def test_bounds_exclude_outside_point():
    places = client.get("/api/places").json()
    located = [place for place in places if place["longitude"] is not None]
    if not located:
        pytest.skip("corpus has no located place")

    target = located[0]
    west = target["longitude"] + 1
    if west > 180:
        west = target["longitude"] - 3
    res = client.get(
        "/api/places",
        params={
            "west": west,
            "south": target["latitude"] + 1,
            "east": west + 1,
            "north": target["latitude"] + 2,
        },
    )
    assert res.status_code == 200
    assert all(place["id"] != target["id"] for place in res.json())


@pytest.mark.parametrize(
    "params",
    [
        {"west": 108.0},
        {"west": 108.0, "south": 30.0, "east": 110.0},
        {"west": 110.0, "south": 30.0, "east": 108.0, "north": 35.0},
        {"west": 108.0, "south": 36.0, "east": 110.0, "north": 35.0},
        {"west": -181.0, "south": 30.0, "east": 110.0, "north": 35.0},
    ],
)
def test_bounds_invalid_combinations_return_400(params):
    res = client.get("/api/places", params=params)
    assert res.status_code == 400
