"""增量语料加载器（scripts/load_catalogue.py）的离线回归测试。

这里只用合成小包验证结构、引用、日期归一与修订语义；真实语料留在仓库外，
需由维护者在隔离库按脚本流程另行验收。测试不连接数据库，不依赖空库跳过。
"""

from __future__ import annotations

import os
import sys
from datetime import date
from pathlib import Path

os.environ.setdefault(
    "DATABASE_URL", "postgresql+psycopg://test:test@127.0.0.1:1/test"
)

import pytest  # noqa: E402

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from scripts.load_catalogue import (  # noqa: E402
    Baseline,
    CatalogueError,
    _apply_change,
    validate_package,
)


def _baseline(**overrides) -> Baseline:
    """返回含唐代、一个既有来源和既有作品的基础标识集合。"""
    values = {
        "dynasties": {"tang"},
        "sources": {"src-existing"},
        "places": {"place-old"},
        "people": {"li-bai"},
        "works": {"old-work"},
        "objects": {"old-object"},
        "events": {"ev-old"},
        "source_refs": set(),
        "object_relationships": set(),
        "person_relations": set(),
    }
    values.update(overrides)
    return Baseline(**values)


def _payload() -> dict:
    """最小合成增量包：1 地点、1 来源、1 人物、1 作品、1 实物、1 署名、2 引用。"""
    return {
        "meta": {"title": "合成测试"},
        "insert": {
            "places": [
                {
                    "id": "place-test",
                    "name_zh": "合成博物馆",
                    "name_en": "Synthetic Museum",
                    "kind": "institution",
                    "province": "zhejiang",
                    "city": None,
                    "notes_zh": ["合成地点"],
                }
            ],
            "sources": [
                {
                    "id": "src-test",
                    "kind": "web",
                    "title": "合成馆藏页",
                    "publisher": "合成机构",
                    "url": "https://example.org/item",
                    "locator": "藏品页",
                    "accessed_at": "2026-12-17",
                }
            ],
            "people": [
                {
                    "id": "person-test",
                    "title_zh": "测试书家",
                    "title_en": "Test Calligrapher",
                    "aliases": ["字测试"],
                    "dynasty_id": "tang",
                    "state": "draft",
                    "life_dates": {
                        "birth": {"kind": "certain", "year": 700},
                        "death": {"kind": "approximate", "year": 760},
                    },
                    "zh": "合成小传",
                }
            ],
            "works": [
                {
                    "id": "work-test",
                    "title_zh": "合成帖",
                    "aliases": [],
                    "study_category": "tie",
                    "dynasty_id": "tang",
                    "composition_date": {
                        "kind": "era",
                        "startYear": None,
                        "endYear": None,
                        "startMonth": None,
                        "endMonth": None,
                        "original": "唐",
                        "eraLabel": "唐",
                        "certainty": "documented",
                        "note": None,
                    },
                    "script": "行书",
                    "guide_zh": "合成导读",
                    "guide_people": ["person-test"],
                    "guide_objects": ["object-test"],
                    "review_state": "draft",
                }
            ],
            "objects": [
                {
                    "id": "object-test",
                    "work_id": "work-test",
                    "object_type": "ink-manuscript",
                    "title_zh": "合成墨迹",
                    "production_date": {
                        "kind": "era",
                        "startYear": None,
                        "endYear": None,
                        "startMonth": None,
                        "endMonth": None,
                        "original": "唐",
                        "eraLabel": "唐",
                        "certainty": "documented",
                        "note": None,
                    },
                    "catalog_number": None,
                    "survival_status": "surviving",
                    "collection_kind": "collection-institution",
                    "collection_place_id": "place-test",
                    "collection_source_accessed_at": "2026-12-17",
                    "collection_note_zh": "合成馆藏说明",
                    "review_state": "draft",
                }
            ],
            "attributions": [
                {
                    "owner_type": "work",
                    "work_id": "work-test",
                    "role": "calligrapher",
                    "name_zh": "测试书家",
                    "person_id": "person-test",
                    "certainty": "approximate",
                    "note_zh": "合成署名",
                }
            ],
            "source_refs": [
                {"entity_type": "person", "entity_id": "person-test", "source_id": "src-test"},
                {"entity_type": "work", "entity_id": "work-test", "source_id": "src-existing"},
            ],
        },
        "changes": [],
        "reused_existing_sources": {"src-existing": "合成既有来源"},
    }


def test_validate_package_normalizes_dates_and_accepts_new_places():
    package = validate_package(_payload(), _baseline())

    assert len(package.rows["places"]) == 1
    assert package.rows["sources"][0]["accessed_at"] == date(2026, 12, 17)
    assert package.rows["objects"][0]["collection_source_accessed_at"] == date(2026, 12, 17)
    assert len(package.rows["source_refs"]) == 2
    assert package.rows["source_refs"][1]["source_id"] == "src-existing"
    assert package.reused_sources == {"src-existing": "合成既有来源"}
    assert package.skipped_source_refs == []


def _with_note(**fields):
    payload = _payload()
    payload["insert"]["notes"] = [{
        "id": "note-test", "title_zh": "合成笔记", "category": "close-reading",
        "order": 1, "state": "reviewed", "people_ids": ["person-test", "li-bai"],
        "works_ids": ["work-test", "old-work"], "objects_ids": ["object-test", "old-object"],
        **fields,
    }]
    payload["insert"]["source_refs"].append(
        {"entity_type": "note", "entity_id": "note-test", "source_id": "src-test"}
    )
    return payload


def test_notes_default_private_and_resolve_new_and_existing_links():
    payload = _with_note()
    payload["insert"]["source_refs"].append(
        {"entity_type": "note", "entity_id": "earlier", "source_id": "src-test"}
    )
    package = validate_package(payload, _baseline(notes={"earlier"}))
    assert package.rows["notes"][0]["visibility"] == "private"
    assert len(package.rows["source_refs"]) == 4
    public = _with_note(visibility="public", published_at="2026-12-17")
    note = validate_package(public, _baseline()).rows["notes"][0]
    assert note["published_at"] == date(2026, 12, 17)
    assert note["visibility"] == "public"


@pytest.mark.parametrize("fields, error", [
    ({"visibility": "public"}, "公开笔记"),
    ({"visibility": "public", "state": "draft", "published_at": "2026-12-17"}, "公开笔记"),
    ({"published_at": "2026-02-30"}, "published_at"),
    ({"visibility": "all"}, "公开状态"),
    ({"order": True}, "order"),
    ({"category": "other"}, "笔记类别"),
    ({"people_ids": ["missing"]}, "people_ids"),
    ({"objects_ids": ["missing"]}, "objects_ids"),
    ({"works_ids": ["missing"]}, "works_ids"),
])
def test_reject_invalid_notes(fields, error):
    with pytest.raises(CatalogueError, match=error):
        validate_package(_with_note(**fields), _baseline())


def test_note_collision_and_orphaned_citation():
    payload = _with_note()
    with pytest.raises(CatalogueError, match="与目标库已有 ID 冲突"):
        validate_package(payload, _baseline(notes={"note-test"}))
    del payload["insert"]["notes"]
    with pytest.raises(CatalogueError, match="未知笔记"):
        validate_package(payload, _baseline())


def test_validate_package_rejects_unknown_field_and_id_collision():
    payload = _payload()
    payload["insert"]["people"][0]["unknown_field"] = "x"
    with pytest.raises(CatalogueError, match="未知字段"):
        validate_package(payload, _baseline())

    payload = _payload()
    payload["insert"]["people"][0]["id"] = "li-bai"
    with pytest.raises(CatalogueError, match="与目标库已有 ID 冲突"):
        validate_package(payload, _baseline())

    payload = _payload()
    payload["insert"]["sources"].append(dict(payload["insert"]["sources"][0]))
    with pytest.raises(CatalogueError, match="包内 ID 重复"):
        validate_package(payload, _baseline())

    payload = _payload()
    payload["insert"]["attributions"][0]["id"] = 1
    with pytest.raises(CatalogueError, match="不应写入"):
        validate_package(payload, _baseline())


def test_validate_package_rejects_dangling_references():
    payload = _payload()
    payload["insert"]["objects"][0]["work_id"] = "missing-work"
    with pytest.raises(CatalogueError, match="未知作品"):
        validate_package(payload, _baseline())

    payload = _payload()
    payload["insert"]["works"][0]["guide_people"] = ["missing-person"]
    with pytest.raises(CatalogueError, match="guide_people"):
        validate_package(payload, _baseline())

    payload = _payload()
    payload["insert"]["source_refs"].append(
        {"entity_type": "work", "entity_id": "work-test", "source_id": "src-missing"}
    )
    with pytest.raises(CatalogueError, match="未知来源"):
        validate_package(payload, _baseline())

    payload = _payload()
    payload["reused_existing_sources"] = {"src-missing": "不存在"}
    with pytest.raises(CatalogueError, match="reused_existing_sources"):
        validate_package(payload, _baseline())


def test_validate_package_skips_duplicate_source_refs():
    existing = _baseline(
        source_refs={("person", "person-test", "src-existing")}
    )
    payload = _payload()
    payload["insert"]["source_refs"] = [
        {"entity_type": "person", "entity_id": "person-test", "source_id": "src-existing"},
        {"entity_type": "person", "entity_id": "person-test", "source_id": "src-existing"},
        {"entity_type": "work", "entity_id": "work-test", "source_id": "src-test"},
    ]

    package = validate_package(payload, existing)

    assert len(package.rows["source_refs"]) == 1
    assert len(package.skipped_source_refs) == 2


@pytest.mark.parametrize(
    "life_dates",
    [
        {"birth": {"kind": "unknown", "year": 700}},
        {"birth": {"kind": "range", "year": 800, "end_year": 700}},
        {"birth": {"kind": "certain"}, "death": {"kind": "approximate", "year": 760}},
        {"birth": {"kind": "approximate", "year": 760}, "death": {"kind": "certain", "year": 700}},
        {"birth": {"kind": "certain", "year": 0}},
        {"birth": {"kind": "certain", "year": 700, "unexpected": True}},
    ],
)
def test_validate_package_rejects_invalid_life_dates(life_dates):
    payload = _payload()
    payload["insert"]["people"][0]["life_dates"] = life_dates
    with pytest.raises(CatalogueError):
        validate_package(payload, _baseline())


def test_validate_package_rejects_invalid_date_block_and_enums():
    payload = _payload()
    payload["insert"]["works"][0]["composition_date"] = {
        "kind": "single",
        "startYear": "700",
        "certainty": "documented",
    }
    with pytest.raises(CatalogueError, match="startYear"):
        validate_package(payload, _baseline())

    payload = _payload()
    payload["insert"]["objects"][0]["object_type"] = "unknown-type"
    with pytest.raises(CatalogueError, match="未知实物类型"):
        validate_package(payload, _baseline())

    payload = _payload()
    payload["insert"]["attributions"][0]["owner_type"] = "place"
    with pytest.raises(CatalogueError, match="owner_type"):
        validate_package(payload, _baseline())


def test_validate_package_checks_relation_duplicates():
    payload = _payload()
    payload["insert"]["object_relationships"] = [
        {"from_object_id": "object-test", "to_object_id": "old-object", "type": "rubbing-of"},
        {"from_object_id": "object-test", "to_object_id": "old-object", "type": "rubbing-of"},
    ]
    with pytest.raises(CatalogueError, match="实物关系重复"):
        validate_package(payload, _baseline())

    payload = _payload()
    payload["insert"]["person_relations"] = [
        {"from_id": "person-test", "to_id": "li-bai", "type": "model", "state": "draft"}
    ]
    existing = _baseline(person_relations={("person-test", "li-bai", "model")})
    with pytest.raises(CatalogueError, match="人物关系重复"):
        validate_package(payload, existing)


def test_validate_package_validates_changes_shape():
    payload = _payload()
    payload["changes"] = [
        {
            "table": "source_refs",
            "where": {"entity_type": "work"},
            "before": {"source_id": "src-old"},
            "after": {"source_id": "src-new"},
        }
    ]
    with pytest.raises(CatalogueError, match="不支持修订表"):
        validate_package(payload, _baseline())

    payload = _payload()
    payload["changes"] = [
        {
            "table": "attributions",
            "where": {"work_id": "old-work"},
            "before": {"person_id": None},
            "after": {"id": "changed"},
        }
    ]
    with pytest.raises(CatalogueError, match="不允许修改主键"):
        validate_package(payload, _baseline())

    payload = _payload()
    payload["changes"] = [
        {
            "table": "attributions",
            "where": {"work_id": "old-work"},
            "before": {"person_id": None},
            "after": {"person_id": "li-bai"},
        }
    ]
    package = validate_package(payload, _baseline())
    assert len(package.changes) == 1


class _Scalars:
    def __init__(self, rows):
        self._rows = rows

    def all(self):
        return self._rows


class _FakeSession:
    def __init__(self, rows):
        self.rows = rows

    def scalars(self, statement):
        return _Scalars(self.rows)


def _attribution():
    from app.models import Attribution

    return Attribution(
        owner_type="work",
        work_id="old-work",
        object_id=None,
        role="calligrapher",
        name_zh="测试书家",
        person_id=None,
        certainty="disputed",
    )


def test_apply_change_checks_where_and_before_then_updates():
    row = _attribution()
    change = {
        "table": "attributions",
        "where": {"work_id": "old-work", "owner_type": "work"},
        "before": {"person_id": None},
        "after": {"person_id": "person-test"},
    }

    _apply_change(_FakeSession([row]), change)

    assert row.person_id == "person-test"
    assert row.certainty == "disputed"

    stale = _attribution()
    stale.person_id = "someone-else"
    with pytest.raises(CatalogueError, match="before 不一致"):
        _apply_change(_FakeSession([stale]), change)
    assert stale.person_id == "someone-else"

    with pytest.raises(CatalogueError, match="匹配到 0 行"):
        _apply_change(_FakeSession([]), change)
    with pytest.raises(CatalogueError, match="匹配到 2 行"):
        _apply_change(_FakeSession([_attribution(), _attribution()]), change)
