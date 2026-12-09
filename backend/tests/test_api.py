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


# ── T44：作品筛选与分页（需已导入语料；否则本模块整体跳过） ──────────────


def _valid_year(value: object) -> int | None:
    """与后端排序一致的有效年份：整数或整数值浮点，0 无效。"""
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        year = value
    elif isinstance(value, float) and value.is_integer():
        year = int(value)
    else:
        return None
    return None if year == 0 else year


def _works_total() -> int:
    res = client.get("/api/works", params={"page": 1, "limit": 1})
    assert res.status_code == 200
    return res.json()["total"]


def test_works_paged_cross_page_is_stable_and_complete():
    total = _works_total()
    if total > 500:
        pytest.skip("corpus exceeds the single-request limit; page comparison needs all ids")
    expected = [w["id"] for w in client.get("/api/works", params={"limit": 500}).json()]
    assert len(expected) == total

    ids: list[str] = []
    page = 1
    while True:
        body = client.get("/api/works", params={"page": page, "limit": 50}).json()
        assert body["page"] == page
        assert body["limit"] == 50
        assert body["total"] == total
        if not body["items"]:
            break
        ids.extend(item["id"] for item in body["items"])
        page += 1
        assert page <= total // 50 + 2, "pagination did not terminate"

    assert len(ids) == total
    assert len(set(ids)) == total
    assert ids == expected


def test_works_person_filter_dedupes_works():
    candidate = None
    for person in client.get("/api/people").json():
        detail = client.get(f"/api/people/{person['id']}").json()
        if detail["works"]:
            candidate = detail
            break
    if candidate is None:
        pytest.skip("corpus has no person with attributed works")

    expected = {work["id"] for work in candidate["works"]}
    if len(expected) > 500:
        pytest.skip("attributed works exceed the single-request limit")
    items = client.get(
        "/api/works", params={"person": candidate["id"], "limit": 500}
    ).json()
    assert {work["id"] for work in items} == expected
    assert len(items) == len(expected)  # 多角色署名不得让作品重复


def test_works_place_filter_matches_objects_at_place():
    place = next(
        (p for p in client.get("/api/places").json() if p["object_count"] > 0), None
    )
    if place is None:
        pytest.skip("corpus has no place with objects")

    objects = client.get("/api/objects", params={"place_id": place["id"]}).json()
    expected = {obj["work_id"] for obj in objects}
    if len(expected) > 500:
        pytest.skip("works at place exceed the single-request limit")
    items = client.get("/api/works", params={"place": place["id"], "limit": 500}).json()
    assert {work["id"] for work in items} == expected
    assert len(items) == len(expected)  # 一作多物只出现一次


def test_works_place_filter_does_not_narrow_work_statistics():
    place = next(
        (p for p in client.get("/api/places").json() if p["object_count"] > 0), None
    )
    if place is None:
        pytest.skip("corpus has no place with objects")
    works = client.get("/api/works", params={"place": place["id"], "limit": 500}).json()
    if not works:
        pytest.skip("place objects do not map to works")

    filtered = next((w for w in works if w["object_count"] > 0), None)
    if filtered is None:
        pytest.skip("filtered works have no object statistics")
    detail = client.get(f"/api/works/{filtered['id']}").json()
    assert filtered["object_count"] == detail["object_count"]
    assert filtered["surviving_object_count"] == detail["surviving_object_count"]
    assert filtered["collections"] == detail["collections"]
    assert any(collection["id"] == place["id"] for collection in filtered["collections"])


def _chronology_key(work: dict) -> tuple[int, int | None, str]:
    """T15 §6.1 的排序键：类型等级、数值锚点、raw 码点。"""
    date = work["composition_date"]
    certainty = date.get("certainty")
    year = _valid_year(date.get("year"))
    start = _valid_year(date.get("range_start"))
    end = _valid_year(date.get("range_end"))
    if certainty in ("certain", "approximate") and year is not None:
        return 0, year, ""
    if certainty == "range" and (start is not None or end is not None):
        if start is None or end is None or start <= end:
            return 0, start if start is not None else end, ""
    era = date.get("era")
    raw = date.get("raw") if isinstance(date.get("raw"), str) else ""
    return (1 if isinstance(era, str) and era.strip() else 2), None, raw


def test_works_default_sort_follows_t15_ranks_within_dynasty():
    total = _works_total()
    if total > 500:
        pytest.skip("corpus exceeds the single-request limit")
    works = client.get("/api/works", params={"limit": 500}).json()

    compared = 0
    for previous, current in zip(works, works[1:]):
        if previous["dynasty_id"] != current["dynasty_id"]:
            continue
        previous_key = _chronology_key(previous)
        current_key = _chronology_key(current)
        assert previous_key[0] <= current_key[0]
        if previous_key[0] != current_key[0]:
            continue
        if previous_key[0] == 0:
            assert previous_key[1] <= current_key[1]
            if previous_key[1] == current_key[1]:
                assert previous["id"] <= current["id"]
        else:
            # PostgreSQL COLLATE "C" 的 UTF-8 字节序与 Python 码点序一致。
            assert previous_key[2] <= current_key[2]
            if previous_key[2] == current_key[2]:
                assert previous["id"] <= current["id"]
        compared += 1
    if compared == 0:
        pytest.skip("no adjacent comparable pair within a dynasty")


def test_works_page_overflow_returns_empty_items():
    total = _works_total()
    body = client.get("/api/works", params={"page": 9999, "limit": 50}).json()
    assert body["total"] == total
    assert body["items"] == []


# ── T50：年代窗口与 date_kind（需已导入语料；否则本模块整体跳过） ──────


def _all_works_for_chronology() -> list[dict]:
    total = _works_total()
    if total > 500:
        pytest.skip("corpus exceeds the single-request limit; window comparison needs all works")
    return client.get("/api/works", params={"limit": 500}).json()


def test_works_window_hits_each_numeric_anchor():
    works = _all_works_for_chronology()
    checked = 0
    for work in works:
        chronology = work["chronology"]
        if chronology["kind"] in ("certain", "approximate"):
            year = chronology["start_year"]
            body = client.get(
                "/api/works",
                params={"year_start": year, "year_end": year, "limit": 500},
            ).json()
            assert any(item["id"] == work["id"] for item in body)
            checked += 1
        elif chronology["kind"] == "range":
            start = chronology["start_year"]
            end = chronology["end_year"]
            # 单年窗口在区间内（取任一端点）必须命中。
            anchor = start if start is not None else end
            body = client.get(
                "/api/works",
                params={"year_start": anchor, "year_end": anchor, "limit": 500},
            ).json()
            assert any(item["id"] == work["id"] for item in body)
            checked += 1
        if checked >= 25:
            break
    if checked == 0:
        pytest.skip("corpus has no numeric chronology anchors")


def test_works_window_never_returns_dynasty_or_unknown():
    works = _all_works_for_chronology()
    pending = {
        work["id"]
        for work in works
        if work["chronology"]["kind"] in ("dynasty", "unknown")
    }
    if not pending:
        pytest.skip("corpus has no dynasty/unknown chronology")
    body = client.get(
        "/api/works",
        params={"year_start": -10000, "year_end": 10000, "limit": 500},
    ).json()
    returned = {item["id"] for item in body}
    assert pending.isdisjoint(returned)


def test_works_date_kind_matches_chronology_projection():
    works = _all_works_for_chronology()
    for kind in ("certain", "approximate", "range", "dynasty", "unknown"):
        expected = {
            work["id"] for work in works if work["chronology"]["kind"] == kind
        }
        body = client.get(
            "/api/works", params={"date_kind": kind, "limit": 500}
        ).json()
        assert {item["id"] for item in body} == expected


def test_works_range_appears_once_per_intersecting_window():
    works = _all_works_for_chronology()
    ranged = next(
        (
            work
            for work in works
            if work["chronology"]["kind"] == "range"
            and work["chronology"]["start_year"] is not None
            and work["chronology"]["end_year"] is not None
            and work["chronology"]["start_year"] < work["chronology"]["end_year"]
        ),
        None,
    )
    if ranged is None:
        pytest.skip("corpus has no two-sided range chronology")
    start = ranged["chronology"]["start_year"]
    end = ranged["chronology"]["end_year"]
    midpoint = (start + end) // 2
    for year_start, year_end in ((start, midpoint), (midpoint + 1, end)):
        body = client.get(
            "/api/works",
            params={"year_start": year_start, "year_end": year_end, "limit": 500},
        ).json()
        hits = [item["id"] for item in body if item["id"] == ranged["id"]]
        assert hits == [ranged["id"]]


@pytest.mark.parametrize(
    "params",
    [
        {"year_start": 1},
        {"year_end": 1},
        {"year_start": 2, "year_end": 1},
    ],
)
def test_works_window_invalid_combinations_return_400(params):
    assert client.get("/api/works", params=params).status_code == 400
