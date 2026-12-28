"""把「增量语料包」导入已有数据的 PostgreSQL 数据库。

仓库不保存真实语料，本脚本只提供可复用的加载逻辑；语料包由维护者放在仓库外
（如 ``.private/``）并显式传入。包结构与历史「访碑与书家」增量包同构：

    {
      "meta": {...},                       # 可选，人类说明，不写库
      "insert": {                          # 只含需要新增的行
        "places": [...], "sources": [...], "people": [...], "works": [...],
        "objects": [...], "attributions": [...], "provenance_events": [...],
        "object_relationships": [...], "person_relations": [...],
        "notes": [...], "source_refs": [...]
      },
      "changes": [                         # 可选，对既有行做字段级修订
        {"table": "attributions", "where": {...}, "before": {...}, "after": {...}}
      ],
      "reused_existing_sources": {"src-id": "说明"}  # 可选，引用库中已有来源
    }

用法（在 backend 目录，DATABASE_URL 指向已按 Alembic 建表并载有基线的隔离库；
生产库写入属于维护者另行授权的发布操作）：

    .venv\\Scripts\\python scripts/load_catalogue.py \\
        --catalogue /path/to/catalogue.json --database beitiezhijian
    .venv\\Scripts\\python scripts/load_catalogue.py \\
        --catalogue /path/to/catalogue.json --database beitiezhijian --apply

安全约束：
- ``--database`` 必须与 ``DATABASE_URL`` 的库名完全一致，避免误连其他库；
- 默认试运行：在事务内完成全部插入与修订并 flush，随后回滚；
- ``--apply`` 才提交，全部操作在同一事务中完成，失败整体回滚；
- ``insert`` 中各表主键若已存在即中止，不覆盖、不清空；
- ``changes`` 的 ``where`` 必须恰好匹配一行，且 ``before`` 与当前值一致，
  再写入 ``after``，避免覆盖人工校订；
- ``source_refs`` 按三元组去重，已存在或包内重复的关联跳过并统计；
- ``reused_existing_sources`` 必须已在库中存在，不重复插入来源。
- ``notes`` 仅新增，默认私有。公开需明确指定 public、reviewed 和发布日期。
"""

from __future__ import annotations

import argparse
import json
import sys
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Any

# 与 import_legacy_knowledge.py / models.py 保持一致的枚举与约束
DATE_KINDS = {"single", "era", "range", "approximate", "unknown"}
CERTAINTIES = {"documented", "approximate", "disputed", "unknown"}
WORK_CATEGORIES = {"bei", "tie"}
REVIEW_STATES = {"draft", "reviewed"}
NOTE_CATEGORIES = {"topic", "path", "close-reading", "books", "shulun"}
OBJECT_TYPES = {
    "ink-manuscript", "manuscript-copy", "original-stele", "cliff-inscription",
    "bronze-vessel", "recarving", "fragment", "rubbing",
}
SURVIVAL_STATES = {"surviving", "lost", "unknown"}
COLLECTION_KINDS = {"collection-institution", "in-situ", "last-known", "unknown"}
PLACE_KINDS = {"institution", "historical-site", "district", "city", "region"}
SOURCE_KINDS = {"web", "book"}
PERSON_STATES = {"draft", "reviewed"}
RELATION_STATES = {"draft", "reviewed"}
ATTRIBUTION_ROLES = {
    "author-and-calligrapher", "author", "calligrapher", "copyist",
    "colophon-author", "engraver", "title-writer", "compiler", "sponsor", "unknown",
}
SOURCE_REF_TYPES = {
    "dynasty", "work", "work-guide", "object", "place", "person", "note",
    "relation", "claim", "event", "media", "attribution", "relationship", "coords",
}
TABLE_ORDER = (
    "sources", "places", "people", "works", "objects", "attributions",
    "provenance_events", "object_relationships", "person_relations", "notes", "source_refs",
)
TABLE_FIELDS: dict[str, set[str]] = {
    "sources": {
        "id", "kind", "title", "publisher", "url", "publication_date",
        "accessed_at", "locator", "note",
    },
    "places": {
        "id", "name_zh", "name_en", "historical_name", "kind", "province",
        "city", "longitude", "latitude", "coordinate_meta", "notes_zh", "notes_en",
    },
    "people": {
        "id", "title_zh", "title_en", "aliases", "state", "dynasty_id",
        "dynasty_source", "zh", "en", "life_dates", "notes_zh", "notes_en",
    },
    "works": {
        "id", "title_zh", "title_en", "aliases", "study_category", "dynasty_id",
        "dynasty_qualifier", "composition_date", "script", "background_zh",
        "background_en", "guide_zh", "guide_en", "guide_people", "guide_objects",
        "review_state", "review_note_en", "review_note_zh", "notes_zh", "notes_en",
    },
    "objects": {
        "id", "work_id", "object_type", "title_zh", "title_en", "production_date",
        "catalog_number", "dimensions_raw", "dimensions_note", "survival_status",
        "collection_kind", "collection_place_id", "collection_source_accessed_at",
        "collection_assertion_as_of", "collection_note_en", "collection_note_zh",
        "review_state", "review_note_en", "review_note_zh", "notes_zh", "notes_en",
    },
    "attributions": {
        "owner_type", "work_id", "object_id", "role", "name_zh", "name_en",
        "person_id", "certainty", "note_en", "note_zh",
    },
    "provenance_events": {
        "id", "object_id", "type", "date", "place_id", "place_wording",
        "reference_note", "short_label", "summary_en", "summary_zh", "certainty",
    },
    "object_relationships": {"from_object_id", "to_object_id", "type", "note_en"},
    "person_relations": {
        "from_id", "to_id", "type", "label_zh", "label_en", "state",
    },
    "notes": {
        "id", "title_zh", "title_en", "category", "period", "order", "state",
        "visibility", "published_at", "summary_zh", "summary_en", "zh", "en",
        "people_ids", "works_ids", "objects_ids",
    },
    "source_refs": {"entity_type", "entity_id", "source_id"},
}
CHANGE_TABLES = {
    "sources": "sources",
    "places": "places",
    "people": "people",
    "works": "works",
    "objects": "objects",
    "attributions": "attributions",
    "provenance_events": "provenance_events",
    "person_relations": "person_relations",
}
SAFE_YEAR_LIMIT = 9_007_199_254_740_991


class CatalogueError(Exception):
    """语料包不满足导入前置条件。"""


def _need(condition: bool, message: str) -> None:
    """校验前置条件；不满足时抛出带具体位置的 CatalogueError。"""
    if not condition:
        raise CatalogueError(message)


def _is_int(value: Any) -> bool:
    """判断是否为非 bool 整数（JSON 中 true/false 不能当年份）。"""
    return isinstance(value, int) and not isinstance(value, bool)


def _iso_date(value: Any, where: str) -> date:
    """把 ISO 日期字符串转成 date；已是 date 的值原样保留。"""
    if isinstance(value, date):
        return value
    _need(isinstance(value, str), f"{where}: 必须是 ISO 日期字符串")
    try:
        return date.fromisoformat(value)
    except ValueError as exc:
        raise CatalogueError(f"{where}: 不是合法日期：{value!r}") from exc


def _check_date_block(block: Any, where: str) -> None:
    """校验日期块（composition_date / production_date / event date）的结构。"""
    _need(isinstance(block, dict), f"{where}: 日期块必须是对象")
    allowed = {
        "kind", "startYear", "endYear", "startMonth", "endMonth",
        "original", "eraLabel", "certainty", "note",
    }
    extra = set(block) - allowed
    _need(not extra, f"{where}: 日期块含未知字段 {sorted(extra)}")
    _need(block.get("kind") in DATE_KINDS, f"{where}: 未知日期类型 {block.get('kind')!r}")
    _need(block.get("certainty") in CERTAINTIES, f"{where}: 未知日期确定度 {block.get('certainty')!r}")
    for key in ("startYear", "startMonth", "endYear", "endMonth"):
        value = block.get(key)
        _need(
            value is None or _is_int(value),
            f"{where}: {key} 必须是整数或 null，实际 {value!r}",
        )
    for key in ("startMonth", "endMonth"):
        value = block.get(key)
        _need(
            value is None or 1 <= value <= 12,
            f"{where}: {key} 必须在 1–12 之间，实际 {value!r}",
        )
    start, end = block.get("startYear"), block.get("endYear")
    _need(
        start is None or end is None or start <= end,
        f"{where}: startYear 不能晚于 endYear",
    )


def _check_life_dates(life: Any, where: str) -> None:
    """按 schemas.PersonLifeDates 的约束校验人物生卒块。"""
    if life is None:
        return
    _need(isinstance(life, dict), f"{where}: life_dates 必须是对象")
    extra = set(life) - {"birth", "death"}
    _need(not extra, f"{where}: life_dates 含未知字段 {sorted(extra)}")
    for side in ("birth", "death"):
        estimate = life.get(side)
        if estimate is None:
            continue
        _need(isinstance(estimate, dict), f"{where}.{side}: 必须是对象")
        allowed = {"kind", "year", "end_year", "raw", "note_zh", "note_en"}
        extra = set(estimate) - allowed
        _need(not extra, f"{where}.{side}: 含未知字段 {sorted(extra)}")
        kind = estimate.get("kind", "unknown")
        _need(kind in {"certain", "approximate", "range", "unknown"}, f"{where}.{side}: 未知类型 {kind!r}")
        year, end_year = estimate.get("year"), estimate.get("end_year")
        for key, value in (("year", year), ("end_year", end_year)):
            _need(
                value is None or (_is_int(value) and value != 0 and abs(value) <= SAFE_YEAR_LIMIT),
                f"{where}.{side}.{key}: 必须是有效的非零整数",
            )
        if kind in {"certain", "approximate"}:
            _need(year is not None and end_year is None, f"{where}.{side}: {kind} 必须且只能有 year")
        elif kind == "range":
            _need(year is not None or end_year is not None, f"{where}.{side}: range 至少需要一端年份")
            _need(
                year is None or end_year is None or year <= end_year,
                f"{where}.{side}: 区间起止倒置",
            )
        else:
            _need(year is None and end_year is None, f"{where}.{side}: unknown 不能携带年份")
    birth, death = life.get("birth"), life.get("death")
    if isinstance(birth, dict) and isinstance(death, dict):
        birth_earliest = birth.get("year") if birth.get("kind") in {"certain", "approximate", "range"} else None
        death_latest = (
            death.get("end_year")
            if death.get("kind") == "range"
            else death.get("year") if death.get("kind") in {"certain", "approximate"} else None
        )
        if birth_earliest is not None and death_latest is not None:
            _need(
                birth_earliest <= death_latest,
                f"{where}: 最早生年 {birth_earliest} 晚于最晚卒年 {death_latest}",
            )


@dataclass(frozen=True)
class Baseline:
    """目标库在导入前的标识集合，用于冲突与引用校验。"""

    dynasties: set[str] = field(default_factory=set)
    sources: set[str] = field(default_factory=set)
    places: set[str] = field(default_factory=set)
    people: set[str] = field(default_factory=set)
    works: set[str] = field(default_factory=set)
    objects: set[str] = field(default_factory=set)
    events: set[str] = field(default_factory=set)
    source_refs: set[tuple[str, str, str]] = field(default_factory=set)
    object_relationships: set[tuple[str, str, str]] = field(default_factory=set)
    person_relations: set[tuple[str, str, str]] = field(default_factory=set)
    notes: set[str] = field(default_factory=set)


@dataclass
class ValidatedPackage:
    """校验并规范化后的包内容，可直接在事务内写入。"""

    rows: dict[str, list[dict[str, Any]]]
    changes: list[dict[str, Any]]
    reused_sources: dict[str, str]
    skipped_source_refs: list[tuple[str, str, str]]


def _check_row_keys(section: str, row: Any, where: str) -> None:
    """校验单行是对象且没有模型不认识的字段（防拼写错误静默丢字段）。"""
    _need(isinstance(row, dict), f"{where}: 行必须是对象")
    # 这四个表的主键由数据库自增，包内不应自带 id
    if section in {"attributions", "object_relationships", "person_relations"}:
        _need("id" not in row, f"{where}: 该表 id 由数据库自增，不应写入")
    unknown = set(row) - TABLE_FIELDS[section]
    _need(not unknown, f"{where}: 含未知字段 {sorted(unknown)}")


def _require_text(row: dict[str, Any], key: str, where: str) -> str:
    """要求字段为非空字符串并返回。"""
    value = row.get(key)
    _need(isinstance(value, str) and bool(value.strip()), f"{where}: 缺少 {key}")
    return value


def _optional_text(row: dict[str, Any], key: str, where: str) -> None:
    """可选文本字段：允许缺失/None，否则必须是字符串。"""
    value = row.get(key)
    _need(value is None or isinstance(value, str), f"{where}: {key} 必须是字符串或 null")


def _check_str_list(value: Any, where: str) -> None:
    """校验字符串数组（aliases / notes / guide_*）。"""
    _need(isinstance(value, list), f"{where}: 必须是字符串数组")
    _need(all(isinstance(item, str) for item in value), f"{where}: 数组元素必须是字符串")


def validate_package(payload: Any, existing: Baseline) -> ValidatedPackage:
    """校验增量包并返回规范化行；不连接数据库，便于离线/单元测试。"""
    _need(isinstance(payload, dict), "语料包顶层必须是对象")
    insert = payload.get("insert")
    _need(isinstance(insert, dict), "语料包缺少 insert 对象")
    unknown_sections = set(insert) - set(TABLE_ORDER)
    _need(not unknown_sections, f"insert 含未知表：{sorted(unknown_sections)}")

    rows_in: dict[str, list[dict[str, Any]]] = {}
    for section in TABLE_ORDER:
        value = insert.get(section, [])
        _need(isinstance(value, list), f"insert.{section} 必须是数组")
        for index, row in enumerate(value):
            _check_row_keys(section, row, f"{section}[{index}]")
        rows_in[section] = value

    changes = payload.get("changes", [])
    _need(isinstance(changes, list), "changes 必须是数组")
    reused = payload.get("reused_existing_sources", {})
    _need(isinstance(reused, dict), "reused_existing_sources 必须是对象")
    for source_id, description in reused.items():
        _need(isinstance(source_id, str) and source_id, "reused_existing_sources 键必须是非空字符串")
        _need(isinstance(description, str), f"reused_existing_sources[{source_id}] 说明必须是字符串")

    # 各文本主键表：包内不重复，且不与目标库冲突
    id_sets: dict[str, set[str]] = {}
    for section in ("sources", "places", "people", "works", "objects", "provenance_events", "notes"):
        ids: set[str] = set()
        for index, row in enumerate(rows_in[section]):
            where = f"{section}[{index}]"
            identifier = _require_text(row, "id", where)
            _need(identifier not in ids, f"{where}: 包内 ID 重复 {identifier!r}")
            ids.add(identifier)
        existing_ids = {
            "sources": existing.sources,
            "places": existing.places,
            "people": existing.people,
            "works": existing.works,
            "objects": existing.objects,
            "provenance_events": existing.events,
            "notes": existing.notes,
        }[section]
        collisions = ids & existing_ids
        _need(not collisions, f"{section}: 与目标库已有 ID 冲突：{sorted(collisions)[:5]}")
        id_sets[section] = ids

    reused_ids = set(reused)
    _need(not (reused_ids & id_sets["sources"]), "reused_existing_sources 与 insert.sources 重复")
    missing_reused = reused_ids - existing.sources
    _need(not missing_reused, f"reused_existing_sources 不在目标库中：{sorted(missing_reused)}")

    # 合并后的可用 ID 集合（目标库 ∪ 本包）
    known_dynasties = set(existing.dynasties)
    known_sources = existing.sources | id_sets["sources"]
    known_places = existing.places | id_sets["places"]
    known_people = existing.people | id_sets["people"]
    known_works = existing.works | id_sets["works"]
    known_objects = existing.objects | id_sets["objects"]
    known_events = existing.events | id_sets["provenance_events"]
    known_notes = existing.notes | id_sets["notes"]
    # 新包 attributions 的合成键由所有者在包内的插入顺序生成，供引用校验（与旧导入器约定一致）
    new_attribution_counts: dict[str, int] = {}
    for row in rows_in["attributions"]:
        if row.get("owner_type") == "work" and row.get("work_id"):
            key = f"work:{row['work_id']}"
        elif row.get("owner_type") == "object" and row.get("object_id"):
            key = f"object:{row['object_id']}"
        else:
            continue
        new_attribution_counts[key] = new_attribution_counts.get(key, 0) + 1

    normalized: dict[str, list[dict[str, Any]]] = {section: [] for section in TABLE_ORDER}

    # ---- sources
    for index, row in enumerate(rows_in["sources"]):
        where = f"sources[{index}]"
        out = dict(row)
        _need(out.get("kind") in SOURCE_KINDS, f"{where}: 未知来源类型 {out.get('kind')!r}")
        _require_text(out, "title", where)
        _optional_text(out, "publisher", where)
        _optional_text(out, "url", where)
        _optional_text(out, "publication_date", where)
        _optional_text(out, "locator", where)
        _optional_text(out, "note", where)
        url = out.get("url")
        _need(
            url is None or (isinstance(url, str) and url.startswith(("http://", "https://"))),
            f"{where}: url 必须是 http(s) 地址",
        )
        _need(out.get("kind") != "web" or url, f"{where}: web 来源缺少 url")
        out["accessed_at"] = _iso_date(out.get("accessed_at"), f"{where}.accessed_at")
        normalized["sources"].append(out)

    # ---- places
    for index, row in enumerate(rows_in["places"]):
        where = f"places[{index}]"
        out = dict(row)
        _need(out.get("kind") in PLACE_KINDS, f"{where}: 未知地点类型 {out.get('kind')!r}")
        _require_text(out, "name_zh", where)
        for key in ("name_en", "historical_name", "province", "city"):
            _optional_text(out, key, where)
        longitude, latitude = out.get("longitude"), out.get("latitude")
        if longitude is not None or latitude is not None:
            _need(
                isinstance(longitude, (int, float)) and not isinstance(longitude, bool)
                and -180 <= longitude <= 180,
                f"{where}: 经度非法",
            )
            _need(
                isinstance(latitude, (int, float)) and not isinstance(latitude, bool)
                and -90 <= latitude <= 90,
                f"{where}: 纬度非法",
            )
            _need(out.get("coordinate_meta") is not None, f"{where}: 坐标缺少 coordinate_meta")
        _need(
            out.get("coordinate_meta") is None or isinstance(out.get("coordinate_meta"), dict),
            f"{where}: coordinate_meta 必须是对象或 null",
        )
        for key in ("notes_zh", "notes_en"):
            if key in out:
                _check_str_list(out[key], f"{where}.{key}")
        normalized["places"].append(out)

    # ---- people
    for index, row in enumerate(rows_in["people"]):
        where = f"people[{index}]"
        out = dict(row)
        _require_text(out, "title_zh", where)
        _need(out.get("state") in PERSON_STATES, f"{where}: 未知校对状态 {out.get('state')!r}")
        dynasty_id = out.get("dynasty_id")
        _need(
            dynasty_id is None or dynasty_id in known_dynasties,
            f"{where}: 未知朝代 {dynasty_id!r}",
        )
        if "aliases" in out:
            _check_str_list(out["aliases"], f"{where}.aliases")
        for key in ("notes_zh", "notes_en"):
            if key in out:
                _check_str_list(out[key], f"{where}.{key}")
        for key in ("title_en", "dynasty_source", "zh", "en"):
            _optional_text(out, key, where)
        _check_life_dates(out.get("life_dates"), where)
        normalized["people"].append(out)

    # ---- works
    for index, row in enumerate(rows_in["works"]):
        where = f"works[{index}]"
        out = dict(row)
        _require_text(out, "title_zh", where)
        _need(out.get("study_category") in WORK_CATEGORIES, f"{where}: 未知作品类别")
        _need(out.get("dynasty_id") in known_dynasties, f"{where}: 未知朝代 {out.get('dynasty_id')!r}")
        _need(out.get("review_state") in REVIEW_STATES, f"{where}: 未知校对状态")
        _check_date_block(out.get("composition_date"), f"{where}.composition_date")
        for key in ("aliases", "guide_people", "guide_objects", "notes_zh", "notes_en"):
            if key in out:
                _check_str_list(out[key], f"{where}.{key}")
        for key in (
            "title_en", "dynasty_qualifier", "script", "background_zh",
            "background_en", "guide_zh", "guide_en", "review_note_en", "review_note_zh",
        ):
            _optional_text(out, key, where)
        for person_id in out.get("guide_people", []):
            _need(person_id in known_people, f"{where}: guide_people 引用未知人物 {person_id}")
        for object_id in out.get("guide_objects", []):
            _need(object_id in known_objects, f"{where}: guide_objects 引用未知实物 {object_id}")
        normalized["works"].append(out)

    # ---- objects
    for index, row in enumerate(rows_in["objects"]):
        where = f"objects[{index}]"
        out = dict(row)
        _require_text(out, "title_zh", where)
        _need(out.get("work_id") in known_works, f"{where}: 未知作品 {out.get('work_id')!r}")
        _need(out.get("object_type") in OBJECT_TYPES, f"{where}: 未知实物类型 {out.get('object_type')!r}")
        _need(out.get("survival_status") in SURVIVAL_STATES, f"{where}: 未知存世状态")
        _need(out.get("collection_kind") in COLLECTION_KINDS, f"{where}: 未知馆藏类型")
        place_id = out.get("collection_place_id")
        _need(place_id is None or place_id in known_places, f"{where}: 未知馆藏地点 {place_id!r}")
        _need(out.get("review_state") in REVIEW_STATES, f"{where}: 未知校对状态")
        _check_date_block(out.get("production_date"), f"{where}.production_date")
        if out.get("collection_source_accessed_at") is not None:
            out["collection_source_accessed_at"] = _iso_date(
                out["collection_source_accessed_at"], f"{where}.collection_source_accessed_at"
            )
        for key in ("notes_zh", "notes_en"):
            if key in out:
                _check_str_list(out[key], f"{where}.{key}")
        for key in (
            "title_en", "catalog_number", "dimensions_raw", "dimensions_note",
            "collection_assertion_as_of", "collection_note_en", "collection_note_zh",
            "review_note_en", "review_note_zh",
        ):
            _optional_text(out, key, where)
        normalized["objects"].append(out)

    # ---- attributions
    for index, row in enumerate(rows_in["attributions"]):
        where = f"attributions[{index}]"
        out = dict(row)
        owner_type = out.get("owner_type")
        _need(owner_type in {"work", "object"}, f"{where}: owner_type 必须是 work/object")
        work_id, object_id = out.get("work_id"), out.get("object_id")
        if owner_type == "work":
            _need(isinstance(work_id, str) and work_id in known_works, f"{where}: 未知作品 {work_id!r}")
            _need(object_id is None, f"{where}: work 署名不应带 object_id")
        else:
            _need(isinstance(object_id, str) and object_id in known_objects, f"{where}: 未知实物 {object_id!r}")
            _need(work_id is None, f"{where}: object 署名不应带 work_id")
        _need(out.get("role") in ATTRIBUTION_ROLES, f"{where}: 未知署名角色 {out.get('role')!r}")
        _need(out.get("certainty") in CERTAINTIES, f"{where}: 未知确定度 {out.get('certainty')!r}")
        _require_text(out, "name_zh", where)
        person_id = out.get("person_id")
        _need(person_id is None or person_id in known_people, f"{where}: 未知人物 {person_id!r}")
        for key in ("name_en", "note_en", "note_zh"):
            _optional_text(out, key, where)
        normalized["attributions"].append(out)

    # ---- provenance_events
    for index, row in enumerate(rows_in["provenance_events"]):
        where = f"provenance_events[{index}]"
        out = dict(row)
        _need(out.get("object_id") in known_objects, f"{where}: 未知实物 {out.get('object_id')!r}")
        _require_text(out, "type", where)
        _check_date_block(out.get("date"), f"{where}.date")
        _need(out.get("certainty") in CERTAINTIES, f"{where}: 未知确定度")
        place_id = out.get("place_id")
        _need(place_id is None or place_id in known_places, f"{where}: 未知地点 {place_id!r}")
        for key in ("place_wording", "reference_note", "short_label", "summary_en", "summary_zh"):
            _optional_text(out, key, where)
        normalized["provenance_events"].append(out)

    # ---- object_relationships
    new_relationship_triples: set[tuple[str, str, str]] = set()
    for index, row in enumerate(rows_in["object_relationships"]):
        where = f"object_relationships[{index}]"
        out = dict(row)
        from_id, to_id = out.get("from_object_id"), out.get("to_object_id")
        _need(from_id in known_objects, f"{where}: 未知出发实物 {from_id!r}")
        _need(to_id in known_objects, f"{where}: 未知目标实物 {to_id!r}")
        _require_text(out, "type", where)
        _optional_text(out, "note_en", where)
        triple = (from_id, to_id, out["type"])
        _need(
            triple not in new_relationship_triples and triple not in existing.object_relationships,
            f"{where}: 实物关系重复 {triple}",
        )
        new_relationship_triples.add(triple)
        normalized["object_relationships"].append(out)

    # ---- person_relations
    new_relation_triples: set[tuple[str, str, str]] = set()
    for index, row in enumerate(rows_in["person_relations"]):
        where = f"person_relations[{index}]"
        out = dict(row)
        from_id, to_id = out.get("from_id"), out.get("to_id")
        _need(from_id in known_people, f"{where}: 未知人物 {from_id!r}")
        _need(to_id in known_people, f"{where}: 未知人物 {to_id!r}")
        _need(from_id != to_id, f"{where}: 人物关系不能自引用")
        _require_text(out, "type", where)
        _need(out.get("state") in RELATION_STATES, f"{where}: 未知校对状态")
        for key in ("label_zh", "label_en"):
            _optional_text(out, key, where)
        triple = (from_id, to_id, out["type"])
        _need(
            triple not in new_relation_triples and triple not in existing.person_relations,
            f"{where}: 人物关系重复 {triple}",
        )
        new_relation_triples.add(triple)
        normalized["person_relations"].append(out)

    # ---- notes：数组列没有数据库外键，需同时核对已有记录与同包新增记录。
    for index, row in enumerate(rows_in["notes"]):
        where = f"notes[{index}]"
        out = dict(row)
        _require_text(out, "title_zh", where)
        for key in ("title_en", "period", "summary_zh", "summary_en", "zh", "en"):
            _optional_text(out, key, where)
        _need(_require_text(out, "category", where) in NOTE_CATEGORIES, f"{where}: 未知笔记类别")
        _need(_is_int(out.get("order")), f"{where}: order 必须是整数")
        _need(_require_text(out, "state", where) in REVIEW_STATES, f"{where}: 未知校对状态")
        visibility = out.setdefault("visibility", "private")
        _need(visibility in ("private", "public"), f"{where}: 未知公开状态")
        if out.get("published_at") is not None:
            out["published_at"] = _iso_date(out["published_at"], f"{where}.published_at")
        if visibility == "public":
            _need(
                out["state"] == "reviewed" and out.get("published_at") is not None,
                f"{where}: 公开笔记须已校对并有发布日期",
            )
        for key, pool in (
            ("people_ids", known_people), ("works_ids", known_works), ("objects_ids", known_objects),
        ):
            ids = out.get(key, [])
            _check_str_list(ids, f"{where}.{key}")
            missing = set(ids) - pool
            _need(not missing, f"{where}.{key}: 未知关联 {sorted(missing)}")
        normalized["notes"].append(out)

    # ---- source_refs：校验实体/来源存在，按三元组去重（与旧库已有关联重合时跳过）
    seen_refs = set(existing.source_refs)
    skipped: list[tuple[str, str, str]] = []
    for index, row in enumerate(rows_in["source_refs"]):
        where = f"source_refs[{index}]"
        entity_type, entity_id, source_id = (
            row.get("entity_type"), row.get("entity_id"), row.get("source_id"),
        )
        _need(entity_type in SOURCE_REF_TYPES, f"{where}: 未知 entity_type {entity_type!r}")
        _need(isinstance(entity_id, str) and entity_id, f"{where}: entity_id 必须是非空字符串")
        _need(source_id in known_sources, f"{where}: 未知来源 {source_id!r}")
        _validate_ref_target(
            entity_type, entity_id, where,
            known_dynasties=known_dynasties, known_works=known_works,
            known_objects=known_objects, known_people=known_people,
            known_places=known_places, known_events=known_events, known_notes=known_notes,
            new_attribution_counts=new_attribution_counts,
        )
        triple = (entity_type, entity_id, source_id)
        if triple in seen_refs:
            skipped.append(triple)
            continue
        seen_refs.add(triple)
        normalized["source_refs"].append(
            {"entity_type": entity_type, "entity_id": entity_id, "source_id": source_id}
        )

    # ---- changes 结构校验（具体行匹配与字段一致性在事务内完成）
    normalized_changes: list[dict[str, Any]] = []
    for index, change in enumerate(changes):
        where = f"changes[{index}]"
        _need(isinstance(change, dict), f"{where}: 必须是对象")
        extra = set(change) - {"table", "where", "before", "after", "note"}
        _need(not extra, f"{where}: 含未知字段 {sorted(extra)}")
        table = change.get("table")
        _need(table in CHANGE_TABLES, f"{where}: 不支持修订表 {table!r}")
        keys_allowed = TABLE_FIELDS[table] | {"id"}
        for part in ("where", "before", "after"):
            value = change.get(part)
            _need(isinstance(value, dict) and (bool(value) or part != "where"), f"{where}.{part} 必须是对象")
            unknown = set(value) - keys_allowed
            _need(not unknown, f"{where}.{part}: 含未知字段 {sorted(unknown)}")
        _need("id" not in change["after"], f"{where}: 不允许修改主键 id")
        normalized_changes.append(change)

    return ValidatedPackage(
        rows=normalized,
        changes=normalized_changes,
        reused_sources=dict(reused),
        skipped_source_refs=skipped,
    )


def _validate_ref_target(
    entity_type: str,
    entity_id: str,
    where: str,
    *,
    known_dynasties: set[str],
    known_works: set[str],
    known_objects: set[str],
    known_people: set[str],
    known_places: set[str],
    known_events: set[str],
    known_notes: set[str],
    new_attribution_counts: dict[str, int],
) -> None:
    """校验 source_refs 指向的实体存在；复合键类型做格式与成员校验。"""
    if entity_type == "note":
        _need(entity_id in known_notes, f"{where}: 未知笔记 {entity_id}")
    elif entity_type == "person":
        _need(entity_id in known_people, f"{where}: 未知人物 {entity_id}")
    elif entity_type in {"work", "work-guide"}:
        _need(entity_id in known_works, f"{where}: 未知作品 {entity_id}")
    elif entity_type == "object":
        _need(entity_id in known_objects, f"{where}: 未知实物 {entity_id}")
    elif entity_type in {"place", "coords"}:
        _need(entity_id in known_places, f"{where}: 未知地点 {entity_id}")
    elif entity_type == "dynasty":
        _need(entity_id in known_dynasties, f"{where}: 未知朝代 {entity_id}")
    elif entity_type == "event":
        _need(entity_id in known_events, f"{where}: 未知流传事件 {entity_id}")
    elif entity_type == "attribution":
        owner_key, sep, index_text = entity_id.rpartition(":attr:")
        _need(bool(sep) and bool(owner_key) and index_text.isdigit(),
              f"{where}: 署名键格式非法 {entity_id}")
        if owner_key.startswith("work:"):
            _need(owner_key[5:] in known_works, f"{where}: 未知署名作品 {entity_id}")
        elif owner_key.startswith("object:"):
            _need(owner_key[7:] in known_objects, f"{where}: 未知署名实物 {entity_id}")
        else:
            raise CatalogueError(f"{where}: 未知署名键 {entity_id}")
        if owner_key in new_attribution_counts:
            _need(int(index_text) < new_attribution_counts[owner_key],
                  f"{where}: 署名序号超出本包范围 {entity_id}")
    elif entity_type in {"relationship", "relation"}:
        _need("->" in entity_id and ":" in entity_id.rsplit("->", 1)[-1],
              f"{where}: 复合关系键格式非法 {entity_id}")
        left, _, rest = entity_id.partition("->")
        right, sep, _ = rest.rpartition(":")
        _need(bool(sep) and bool(left) and bool(right), f"{where}: 复合关系键格式非法 {entity_id}")
        pool = known_objects if entity_type == "relationship" else known_people
        _need(left in pool and right in pool, f"{where}: 复合关系键引用未知实体 {entity_id}")


def load_baseline(session: Any) -> Baseline:
    """读取目标库各表的现有标识集合。"""
    from sqlalchemy import select

    from app.models import (
        Dynasty, Note, Object as DbObject, ObjectRelationship, Person, PersonRelation,
        Place, ProvenanceEvent, Source, SourceRef, Work,
    )

    def ids(model: Any) -> set[str]:
        return set(session.scalars(select(model.id)).all())

    return Baseline(
        dynasties=ids(Dynasty),
        sources=ids(Source),
        places=ids(Place),
        people=ids(Person),
        works=ids(Work),
        objects=ids(DbObject),
        events=ids(ProvenanceEvent),
        notes=ids(Note),
        source_refs={
            (row[0], row[1], row[2])
            for row in session.execute(
                select(SourceRef.entity_type, SourceRef.entity_id, SourceRef.source_id)
            ).all()
        },
        object_relationships={
            (row[0], row[1], row[2])
            for row in session.execute(
                select(
                    ObjectRelationship.from_object_id,
                    ObjectRelationship.to_object_id,
                    ObjectRelationship.type,
                )
            ).all()
        },
        person_relations={
            (row[0], row[1], row[2])
            for row in session.execute(
                select(PersonRelation.from_id, PersonRelation.to_id, PersonRelation.type)
            ).all()
        },
    )


def _apply_change(session: Any, change: dict[str, Any]) -> None:
    """在事务内应用一条 changes：where 唯一匹配、before 一致后写入 after。"""
    from sqlalchemy import select

    from app.models import (
        Attribution, Object as DbObject, Person, PersonRelation, Place,
        ProvenanceEvent, Source, Work,
    )

    models = {
        "sources": Source, "places": Place, "people": Person, "works": Work,
        "objects": DbObject, "attributions": Attribution,
        "provenance_events": ProvenanceEvent, "person_relations": PersonRelation,
    }
    table, model = change["table"], models[change["table"]]
    conditions = [getattr(model, key) == value for key, value in change["where"].items()]
    matched = session.scalars(select(model).where(*conditions)).all()
    _need(
        len(matched) == 1,
        f"changes[{table}] where 匹配到 {len(matched)} 行（期望 1 行）：{change['where']}",
    )
    row = matched[0]
    for key, expected in change.get("before", {}).items():
        actual = getattr(row, key)
        _need(
            actual == expected,
            f"changes[{table}] {key} 现状与 before 不一致：库中 {actual!r}，期望 {expected!r}",
        )
    for key, value in change.get("after", {}).items():
        setattr(row, key, value)


def apply_package(session: Any, package: ValidatedPackage) -> None:
    """在当前事务内执行全部插入与修订并 flush；提交/回滚由调用方决定。"""
    from app.models import (
        Attribution, Note, Object as DbObject, ObjectRelationship, Person,
        PersonRelation, Place, ProvenanceEvent, Source, SourceRef, Work,
    )

    models = {
        "sources": Source, "places": Place, "people": Person, "works": Work,
        "objects": DbObject, "attributions": Attribution,
        "provenance_events": ProvenanceEvent,
        "object_relationships": ObjectRelationship,
        "person_relations": PersonRelation, "notes": Note, "source_refs": SourceRef,
    }
    for section in TABLE_ORDER:
        rows = package.rows.get(section, [])
        if not rows:
            continue
        session.add_all(models[section](**row) for row in rows)
        session.flush()
    for change in package.changes:
        _apply_change(session, change)
    session.flush()


def print_summary(package: ValidatedPackage) -> None:
    """打印将写入的行数与修订数，以及被跳过的已存在来源引用。"""
    print("增量包校验通过：")
    labels = {
        "sources": "来源", "places": "地点", "people": "人物", "works": "作品",
        "objects": "实物", "attributions": "署名", "provenance_events": "流传事件",
        "object_relationships": "实物关系", "person_relations": "人物关系",
        "notes": "笔记", "source_refs": "来源引用",
    }
    for section in TABLE_ORDER:
        count = len(package.rows.get(section, []))
        if count:
            print(f"  {labels[section]:8s} {count}")
    if package.reused_sources:
        print(f"  复用已有来源 {len(package.reused_sources)}")
    if package.changes:
        print(f"  修订既有行  {len(package.changes)}")
    if package.skipped_source_refs:
        print(f"  跳过已存在的来源引用 {len(package.skipped_source_refs)}")


def _database_target() -> str:
    """返回不含密码的数据库目标描述（user@host:port/db）。"""
    from sqlalchemy.engine import make_url

    from app.config import settings

    url = make_url(settings.database_url)
    return f"{url.username}@{url.host}:{url.port}/{url.database}"


def main(argv: list[str] | None = None) -> int:
    """命令行入口：校验语料包，默认试写回滚，仅在 --apply 时提交。"""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalogue", required=True, type=Path, help="增量包 catalogue.json 路径")
    parser.add_argument("--database", required=True, help="目标数据库名；必须与 DATABASE_URL 一致")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="只校验并试写后回滚（默认）")
    mode.add_argument("--apply", action="store_true", help="事务提交写入数据库")
    args = parser.parse_args(argv)

    backend = Path(__file__).resolve().parents[1]
    if str(backend) not in sys.path:
        sys.path.insert(0, str(backend))

    from sqlalchemy.engine import make_url

    from app.config import settings
    from app.db import SessionLocal

    url = make_url(settings.database_url)
    if url.database != args.database:
        print(
            f"数据库名不匹配：--database={args.database!r}，DATABASE_URL 指向 {url.database!r}",
            file=sys.stderr,
        )
        return 1
    if not args.catalogue.is_file():
        print(f"缺少语料包文件：{args.catalogue}", file=sys.stderr)
        return 1
    try:
        payload = json.loads(args.catalogue.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        print(f"读取语料包失败：{exc}", file=sys.stderr)
        return 1

    target = _database_target()
    try:
        with SessionLocal() as session:
            existing = load_baseline(session)
            package = validate_package(payload, existing)
            print_summary(package)
            apply_package(session, package)
            if args.apply:
                session.commit()
                print(f"导入完成：{target}（事务已提交）")
            else:
                session.rollback()
                print(f"dry-run：已在 {target} 试写并回滚，未写入数据库。")
    except CatalogueError as exc:
        print(f"导入中止：{exc}", file=sys.stderr)
        return 1
    except Exception as exc:  # 数据库约束/连接异常保留原始堆栈，便于排障
        print(f"导入失败：{exc}", file=sys.stderr)
        raise
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
