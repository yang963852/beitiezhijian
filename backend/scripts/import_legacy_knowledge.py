"""把旧版知识库编译产物导入新版 PostgreSQL 数据库（可选的一次性迁移工具）。

本脚本不参与应用运行时，仓库也不包含任何语料；只有在持有旧版编译产物时才需要使用。

数据来源（旧版知识库编译产物）：
  data/index/knowledge-v1.json           作品、实物、地点、文献、媒体、人物关系
  data/index/knowledge-articles-v1.json  作品导读、人物小传、书论笔记

朝代表镜像旧版源码中的 dynasties.ts。新版没有单独的朝代数据源，
而作品与人物都有 dynasty_id 外键，因此在这里显式维护一份；导入时会校验所有
引用到的朝代 ID 都存在。

用法：
    cd backend
    # 只校验，不连数据库
    python scripts/import_legacy_knowledge.py --data-dir /path/to/data/index --dry-run

    # 写入空库；DATABASE_URL 必须是 beitie_owner（迁移账号）
    PGPASSFILE=... DATABASE_URL='postgresql+psycopg://beitie_owner@127.0.0.1:5432/beitiezhijian' \
        .venv/bin/python scripts/import_legacy_knowledge.py --data-dir /path/to/data/index --apply

安全约束：
- 只接受空库：任一目标表非空即中止，不覆盖、不清空；
- 所有写入在一个事务中完成，失败回滚；
- 导入前做完整校验（枚举、外键、引用、日期、坐标），不合法即中止；
- 笔记的 visibility 保持 private（与 T61「旧记录升级后不自动公开」一致），
  需要公开时由编辑单独审核发布。
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from datetime import date
from pathlib import Path
from typing import Any

# ---------------------------------------------------------------------------
# 与旧项目 legacy-src/domain/dynasties.ts 一致的朝代表
# (id, zh, en, start_year, end_year, sort_order)
# ---------------------------------------------------------------------------
DYNASTIES: list[tuple[str, str, str, int, int | None, int]] = [
    ("pre-qin", "先秦", "Pre-Qin", -1046, -222, 10),
    ("qin", "秦", "Qin", -221, -207, 20),
    ("western-han", "西汉", "Western Han", -202, 8, 30),
    ("xin", "新", "Xin", 9, 23, 40),
    ("eastern-han", "东汉", "Eastern Han", 25, 220, 50),
    ("three-kingdoms", "三国", "Three Kingdoms", 220, 280, 60),
    ("western-jin", "西晋", "Western Jin", 265, 316, 70),
    ("eastern-jin", "东晋", "Eastern Jin", 317, 420, 80),
    ("northern-and-southern", "南北朝", "Northern and Southern Dynasties", 420, 589, 90),
    ("sui", "隋", "Sui", 581, 618, 100),
    ("tang", "唐", "Tang", 618, 907, 110),
    ("five-dynasties", "五代十国", "Five Dynasties and Ten Kingdoms", 907, 979, 120),
    ("northern-song", "北宋", "Northern Song", 960, 1127, 130),
    ("liao", "辽", "Liao", 907, 1125, 135),
    ("southern-song", "南宋", "Southern Song", 1127, 1279, 140),
    ("jin", "金", "Jin", 1115, 1234, 145),
    ("yuan", "元", "Yuan", 1271, 1368, 150),
    ("ming", "明", "Ming", 1368, 1644, 160),
    ("qing", "清", "Qing", 1644, 1912, 170),
    ("republic", "民国", "Republican period", 1912, 1949, 180),
    ("prc", "中华人民共和国", "People's Republic of China", 1949, None, 190),
]
DYNASTY_IDS = {row[0] for row in DYNASTIES}

WORK_CATEGORIES = {"bei", "tie"}
REVIEW_STATES = {"draft", "reviewed"}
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
CERTAINTIES = {"documented", "approximate", "disputed", "unknown"}
CLAIM_KINDS = {"source-report", "scholarly-opinion", "editor-interpretation"}
CLAIM_STANCES = {"supports", "questions", "neutral"}
NOTE_CATEGORIES = {"topic", "path", "close-reading", "books", "shulun"}
NOTE_STATES = {"draft", "reviewed"}
DATE_KINDS = {"single", "era", "range", "approximate", "unknown"}


class DataError(Exception):
    """语料不满足导入前置条件。"""


def _need(condition: bool, message: str) -> None:
    """校验导入前置条件；不满足时用 DataError 说明具体字段与期望。"""
    if not condition:
        raise DataError(message)


def _read_json(path: Path) -> Any:
    """读取 UTF-8 JSON 文件；文件缺失按数据错误处理，不抛裸 OSError。"""
    _need(path.is_file(), f"缺少数据文件：{path}")
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


def _iso_date(value: Any, where: str) -> date:
    """解析 accessedAt 字段的 ISO 日期字符串。"""
    _need(isinstance(value, str), f"{where}: accessedAt 必须是 ISO 日期字符串")
    try:
        return date.fromisoformat(value)
    except ValueError as exc:
        raise DataError(f"{where}: accessedAt 不是合法日期：{value!r}") from exc


def _check_date_block(block: Any, where: str) -> dict[str, Any]:
    """校验旧语料日期块的结构、枚举与年份类型，原样返回供后续映射。"""
    _need(isinstance(block, dict), f"{where}: 日期块必须是对象")
    _need(block.get("kind") in DATE_KINDS, f"{where}: 未知日期类型 {block.get('kind')!r}")
    _need(block.get("certainty") in CERTAINTIES, f"{where}: 未知日期确定度 {block.get('certainty')!r}")
    for key in ("startYear", "startMonth", "endYear", "endMonth"):
        value = block.get(key)
        _need(
            value is None or (isinstance(value, int) and not isinstance(value, bool)),
            f"{where}: {key} 必须是整数或 null，实际 {value!r}",
        )
    return block


def _check_list_of_ids(values: Any, where: str) -> list[str]:
    """校验字符串 ID 数组并返回副本，避免后续修改旧语料对象。"""
    _need(isinstance(values, list), f"{where}: 必须是 ID 数组")
    _need(all(isinstance(value, str) for value in values), f"{where}: 数组元素必须是字符串")
    return list(values)


def build_dataset(data_dir: Path) -> dict[str, Any]:
    """读取并校验旧语料，返回可直接写入模型的普通字典。"""
    index = _read_json(data_dir / "knowledge-v1.json")
    articles = _read_json(data_dir / "knowledge-articles-v1.json")["articles"]

    works_raw = index["works"]
    objects_raw = index["objects"]
    places_raw = index["places"]
    sources_raw = index["sources"]
    media_raw = index["media"]
    relations_raw = index["relations"]

    people_articles = [a for a in articles if a.get("kind") == "people"]
    guide_articles = [a for a in articles if a.get("kind") == "works"]
    note_articles = [a for a in articles if a.get("kind") == "notes"]

    work_ids = {w["id"] for w in works_raw}
    object_ids = {o["id"] for o in objects_raw}
    place_ids = {p["id"] for p in places_raw}
    source_ids = {s["id"] for s in sources_raw}
    people_ids = {a["id"] for a in people_articles}
    _need(len(work_ids) == len(works_raw), "作品 ID 重复")
    _need(len(object_ids) == len(objects_raw), "实物 ID 重复")
    _need(len(place_ids) == len(places_raw), "地点 ID 重复")
    _need(len(source_ids) == len(sources_raw), "文献 ID 重复")
    _need(len(people_ids) == len(people_articles), "人物 ID 重复")

    # 收集所有 source_refs 三元组；重复项去重，缺失来源直接报错。
    refs: set[tuple[str, str, str]] = set()

    def add_ref(entity_type: str, entity_id: str, source_id: str, where: str) -> None:
        _need(source_id in source_ids, f"{where}: 引用了不存在的文献 {source_id}")
        refs.add((entity_type, entity_id, source_id))

    # ---------------------------------------------------------------- 朝代
    dynasties = [
        {
            "id": dynasty_id, "zh": zh, "en": en,
            "start_year": start, "end_year": end, "sort_order": order,
        }
        for dynasty_id, zh, en, start, end, order in DYNASTIES
    ]

    # ---------------------------------------------------------------- 文献
    sources = []
    for source in sources_raw:
        _need(source["kind"] in SOURCE_KINDS, f"文献 {source['id']}: 未知类型 {source['kind']!r}")
        sources.append({
            "id": source["id"],
            "kind": source["kind"],
            "title": source["title"],
            "publisher": source.get("publisher"),
            "url": source.get("url"),
            "publication_date": source.get("publicationDate"),
            "accessed_at": _iso_date(source.get("accessedAt"), f"文献 {source['id']}"),
            "locator": source.get("locator"),
            "note": source.get("note"),
        })

    # ---------------------------------------------------------------- 地点
    places = []
    for place in places_raw:
        where = f"地点 {place['id']}"
        _need(place["kind"] in PLACE_KINDS, f"{where}: 未知类型 {place['kind']!r}")
        names = place["names"]
        _need(isinstance(names.get("zh"), str) and names["zh"], f"{where}: 缺少中文名")
        coords = place.get("coordinates")
        longitude = latitude = None
        coordinate_meta = None
        if coords is not None:
            _need(isinstance(coords, dict), f"{where}: coordinates 必须是对象")
            longitude = coords.get("longitude")
            latitude = coords.get("latitude")
            _need(isinstance(longitude, (int, float)) and -180 <= longitude <= 180, f"{where}: 经度非法")
            _need(isinstance(latitude, (int, float)) and -90 <= latitude <= 90, f"{where}: 纬度非法")
            _need(bool(coords.get("crs")), f"{where}: 坐标缺少 crs")
            # 坐标元数据保留 crs/precision/method/verification/note/sourceRefs，
            # 经纬度本身已经写入独立列，不再重复。
            coordinate_meta = {
                key: value for key, value in coords.items()
                if key not in {"longitude", "latitude"}
            }
            for source_id in coords.get("sourceRefs", []):
                add_ref("coords", place["id"], source_id, where)
        for source_id in place.get("sourceRefs", []):
            add_ref("place", place["id"], source_id, where)
        places.append({
            "id": place["id"],
            "name_zh": names["zh"],
            "name_en": names.get("en"),
            "historical_name": place.get("historicalName"),
            "kind": place["kind"],
            "province": place.get("province"),
            "city": None,  # 旧库没有可追溯的城市字段，按模型约定保持 NULL。
            "longitude": longitude,
            "latitude": latitude,
            "coordinate_meta": coordinate_meta,
            "notes_zh": place.get("notesZh") or [],
            "notes_en": place.get("notes") or [],
        })

    # ---------------------------------------------------------------- 人物
    people = []
    for article in people_articles:
        where = f"人物 {article['id']}"
        _need(article.get("state") in PERSON_STATES, f"{where}: 未知校对状态")
        dynasty_id = article.get("dynastyId")
        _need(dynasty_id is None or dynasty_id in DYNASTY_IDS, f"{where}: 未知朝代 {dynasty_id!r}")
        _need(isinstance(article.get("titleZh"), str) and article["titleZh"], f"{where}: 缺少中文名")
        for source_id in article.get("sources", []):
            add_ref("person", article["id"], source_id, where)
        people.append({
            "id": article["id"],
            "title_zh": article["titleZh"],
            "title_en": article.get("titleEn"),
            "aliases": article.get("aliases") or [],
            "state": article["state"],
            "dynasty_id": dynasty_id,
            "dynasty_source": article.get("dynastySource"),
            "zh": article.get("zh") or None,
            "en": article.get("en") or None,
            "life_dates": None,  # 旧语料没有结构化生卒字段，按「待考」保持 NULL。
            "notes_zh": [],
            "notes_en": [],
        })

    # ---------------------------------------------------------------- 作品
    guide_by_work = {article["id"]: article for article in guide_articles}
    for article in guide_articles:
        _need(
            set(article.get("works", [])) == {article["id"]} and article["id"] in work_ids,
            f"作品导读 {article['id']}: works 引用必须恰好指向自身",
        )
        for person_id in article.get("people", []):
            _need(person_id in people_ids, f"作品导读 {article['id']}: 未知人物 {person_id}")
        for object_id in article.get("objects", []):
            _need(object_id in object_ids, f"作品导读 {article['id']}: 未知实物 {object_id}")
        for source_id in article.get("sources", []):
            add_ref("work-guide", article["id"], source_id, f"作品导读 {article['id']}")

    works = []
    work_attributions: list[dict[str, Any]] = []
    work_claims: list[dict[str, Any]] = []
    for work in works_raw:
        where = f"作品 {work['id']}"
        _need(work["studyCategory"] in WORK_CATEGORIES, f"{where}: 未知类别")
        _need(work["dynastyId"] in DYNASTY_IDS, f"{where}: 未知朝代 {work['dynastyId']!r}")
        _need(work["review"]["state"] in REVIEW_STATES, f"{where}: 未知校对状态")
        _check_date_block(work["compositionDate"], where)
        title = work["titles"]
        _need(isinstance(title.get("zh"), str) and title["zh"], f"{where}: 缺少中文标题")

        guide = guide_by_work.get(work["id"])
        works.append({
            "id": work["id"],
            "title_zh": title["zh"],
            "title_en": title.get("en"),
            "aliases": work.get("aliases") or [],
            "study_category": work["studyCategory"],
            "dynasty_id": work["dynastyId"],
            "dynasty_qualifier": work.get("dynastyQualifier"),
            "composition_date": work["compositionDate"],
            "script": work.get("script"),
            "background_zh": work.get("backgroundZh"),
            "background_en": work.get("background"),
            "guide_zh": (guide or {}).get("zh") or None,
            "guide_en": (guide or {}).get("en") or None,
            "guide_people": (guide or {}).get("people") or [],
            "guide_objects": (guide or {}).get("objects") or [],
            "review_state": work["review"]["state"],
            "review_note_en": work["review"].get("note"),
            "review_note_zh": work["review"].get("noteZh"),
            "notes_zh": work.get("notesZh") or [],
            "notes_en": work.get("notes") or [],
        })

        for source_id in work.get("sourceRefs", []):
            add_ref("work", work["id"], source_id, where)
        for index, attribution in enumerate(work.get("attribution", [])):
            attr_id = f"work:{work['id']}:attr:{index}"
            _need(attribution.get("role") in ATTRIBUTION_ROLES, f"{where} 署名: 未知角色 {attribution.get('role')!r}")
            _need(attribution.get("certainty") in CERTAINTIES, f"{where} 署名: 未知确定度")
            person_id = attribution.get("personId")
            _need(person_id is None or person_id in people_ids, f"{where} 署名: 未知人物 {person_id}")
            for source_id in attribution.get("sourceRefs", []):
                add_ref("attribution", attr_id, source_id, f"{where} 署名")
            work_attributions.append({
                "owner_type": "work",
                "work_id": work["id"],
                "object_id": None,
                "role": attribution["role"],
                "name_zh": attribution["name"],
                "name_en": attribution.get("nameEn"),
                "person_id": person_id,
                "certainty": attribution["certainty"],
                "note_en": attribution.get("note"),
                "note_zh": attribution.get("noteZh"),
            })

        for claim in work.get("claims", []):
            _check_claim(claim, "work", work["id"], people_ids, where, add_ref, claim_rows=work_claims)

    # ---------------------------------------------------------------- 实物
    objects = []
    object_attributions: list[dict[str, Any]] = []
    object_claims: list[dict[str, Any]] = []
    events: list[dict[str, Any]] = []
    relationships: list[dict[str, Any]] = []
    for obj in objects_raw:
        where = f"实物 {obj['id']}"
        _need(obj["workId"] in work_ids, f"{where}: 未知作品 {obj['workId']}")
        _need(obj["objectType"] in OBJECT_TYPES, f"{where}: 未知类型 {obj['objectType']!r}")
        _need(obj["survivalStatus"] in SURVIVAL_STATES, f"{where}: 未知存世状态")
        _need(obj["review"]["state"] in REVIEW_STATES, f"{where}: 未知校对状态")
        _check_date_block(obj["productionDate"], where)
        title = obj["titles"]
        _need(isinstance(title.get("zh"), str) and title["zh"], f"{where}: 缺少中文标题")

        collection = obj["currentCollection"]
        _need(collection.get("locationKind") in COLLECTION_KINDS, f"{where}: 未知馆藏类型")
        place_id = collection.get("placeId")
        _need(place_id is None or place_id in place_ids, f"{where}: 未知馆藏地点 {place_id}")

        dimensions = obj.get("dimensions") or {}
        objects.append({
            "id": obj["id"],
            "work_id": obj["workId"],
            "object_type": obj["objectType"],
            "title_zh": title["zh"],
            "title_en": title.get("en"),
            "production_date": obj["productionDate"],
            "catalog_number": obj.get("catalogNumber"),
            "dimensions_raw": dimensions.get("raw"),
            "dimensions_note": dimensions.get("note"),
            "survival_status": obj["survivalStatus"],
            "collection_kind": collection["locationKind"],
            "collection_place_id": place_id,
            "collection_source_accessed_at": _iso_date(
                collection.get("sourceAccessedAt"), f"{where} 馆藏"
            ),
            "collection_assertion_as_of": collection.get("assertionAsOf"),
            "collection_note_en": collection.get("note"),
            "collection_note_zh": collection.get("noteZh"),
            "review_state": obj["review"]["state"],
            "review_note_en": obj["review"].get("note"),
            "review_note_zh": obj["review"].get("noteZh"),
            "notes_zh": obj.get("notesZh") or [],
            "notes_en": obj.get("notes") or [],
        })

        # 新版没有 version 列：把馆藏与版本两处来源都挂到实物本身，避免丢失出处。
        for source_id in collection.get("sourceRefs", []):
            add_ref("object", obj["id"], source_id, f"{where} 馆藏")
        version = obj.get("version") or {}
        for source_id in version.get("sourceRefs", []):
            add_ref("object", obj["id"], source_id, f"{where} 版本")

        for index, attribution in enumerate(obj.get("attribution", [])):
            attr_id = f"object:{obj['id']}:attr:{index}"
            _need(attribution.get("role") in ATTRIBUTION_ROLES, f"{where} 署名: 未知角色")
            _need(attribution.get("certainty") in CERTAINTIES, f"{where} 署名: 未知确定度")
            person_id = attribution.get("personId")
            _need(person_id is None or person_id in people_ids, f"{where} 署名: 未知人物 {person_id}")
            for source_id in attribution.get("sourceRefs", []):
                add_ref("attribution", attr_id, source_id, f"{where} 署名")
            object_attributions.append({
                "owner_type": "object",
                "work_id": None,
                "object_id": obj["id"],
                "role": attribution["role"],
                "name_zh": attribution["name"],
                "name_en": attribution.get("nameEn"),
                "person_id": person_id,
                "certainty": attribution["certainty"],
                "note_en": attribution.get("note"),
                "note_zh": attribution.get("noteZh"),
            })

        for claim in obj.get("claims", []):
            _check_claim(claim, "object", obj["id"], people_ids, where, add_ref, claim_rows=object_claims)

        for event in obj.get("provenanceEvents", []):
            event_where = f"流传事件 {event['id']}"
            _need(event.get("certainty") in CERTAINTIES, f"{event_where}: 未知确定度")
            _check_date_block(event.get("date"), event_where)
            event_place = event.get("placeId")
            _need(event_place is None or event_place in place_ids, f"{event_where}: 未知地点")
            for source_id in event.get("sourceRefs", []):
                add_ref("event", event["id"], source_id, event_where)
            events.append({
                "id": event["id"],
                "object_id": obj["id"],
                "type": event["type"],
                "date": event["date"],
                "place_id": event_place,
                "place_wording": event.get("placeWording"),
                "reference_note": event.get("referenceNote"),
                "short_label": event.get("shortLabel"),
                "summary_en": event.get("summary"),
                "summary_zh": event.get("summaryZh"),
                "certainty": event["certainty"],
            })

        for relation in obj.get("relationships", []):
            target = relation.get("targetObjectId")
            _need(target in object_ids, f"{where} 实物关系: 未知目标 {target}")
            rel_id = f"{obj['id']}->{target}:{relation['type']}"
            for source_id in relation.get("sourceRefs", []):
                add_ref("relationship", rel_id, source_id, f"{where} 实物关系")
            relationships.append({
                "from_object_id": obj["id"],
                "to_object_id": target,
                "type": relation["type"],
                "note_en": relation.get("note"),
            })

    # 实物关系三元组唯一，与数据库约束一致。
    duplicate_relations = [
        key for key, count in Counter(
            (r["from_object_id"], r["to_object_id"], r["type"]) for r in relationships
        ).items() if count > 1
    ]
    _need(not duplicate_relations, f"实物关系重复：{duplicate_relations[:3]}")

    # ---------------------------------------------------------------- 媒体
    media = []
    for item in media_raw:
        _need(item["objectId"] in object_ids, f"媒体 {item['id']}: 未知实物")
        for source_id in item.get("sourceRefs", []):
            add_ref("media", item["id"], source_id, f"媒体 {item['id']}")
        media.append({
            "id": item["id"],
            "object_id": item["objectId"],
            "asset_path_or_url": item["assetPathOrUrl"],
            "width": item.get("width"),
            "height": item.get("height"),
            "creator": item.get("creator"),
            "license": item.get("license"),
            "credit": item.get("credit"),
            "rights_evidence": item.get("rightsEvidence"),
            "acquired_at": item.get("acquiredAt"),
        })

    # ---------------------------------------------------------------- 笔记
    # 旧记录一律 private：公开与否是编辑决定，不在迁移时自动放行（T61）。
    notes = []
    for article in note_articles:
        where = f"笔记 {article['id']}"
        _need(article.get("category") in NOTE_CATEGORIES, f"{where}: 未知类别")
        _need(article.get("state") in NOTE_STATES, f"{where}: 未知校对状态")
        for work_id in article.get("works", []):
            _need(work_id in work_ids, f"{where}: 未知作品 {work_id}")
        for person_id in article.get("people", []):
            _need(person_id in people_ids, f"{where}: 未知人物 {person_id}")
        for object_id in article.get("objects", []):
            _need(object_id in object_ids, f"{where}: 未知实物 {object_id}")
        for source_id in article.get("sources", []):
            add_ref("note", article["id"], source_id, where)
        notes.append({
            "id": article["id"],
            "title_zh": article["titleZh"],
            "title_en": article.get("titleEn"),
            "category": article["category"],
            "period": None,
            "order": article.get("order", 0),
            "state": article["state"],
            "visibility": "private",
            "published_at": None,
            "summary_zh": None,
            "summary_en": None,
            "zh": article.get("zh") or None,
            "en": article.get("en") or None,
            "people_ids": article.get("people") or [],
            "works_ids": article.get("works") or [],
            "objects_ids": article.get("objects") or [],
        })

    # ---------------------------------------------------------------- 人物关系
    person_relations = []
    for relation in relations_raw:
        _need(relation["from"] in people_ids, f"人物关系: 未知人物 {relation['from']}")
        _need(relation["to"] in people_ids, f"人物关系: 未知人物 {relation['to']}")
        _need(relation.get("state") in RELATION_STATES, "人物关系: 未知校对状态")
        rel_id = f"{relation['from']}->{relation['to']}:{relation['type']}"
        for source_id in relation.get("sourceRefs", []):
            add_ref("relation", rel_id, source_id, f"人物关系 {rel_id}")
        person_relations.append({
            "from_id": relation["from"],
            "to_id": relation["to"],
            "type": relation["type"],
            "label_zh": relation.get("labelZh"),
            "label_en": relation.get("labelEn"),
            "state": relation["state"],
        })
    duplicate_person_relations = [
        key for key, count in Counter(
            (r["from_id"], r["to_id"], r["type"]) for r in person_relations
        ).items() if count > 1
    ]
    _need(not duplicate_person_relations, f"人物关系重复：{duplicate_person_relations[:3]}")

    return {
        "dynasties": dynasties,
        "sources": sources,
        "places": places,
        "people": people,
        "works": works,
        "objects": objects,
        "attributions": work_attributions + object_attributions,
        "claims": work_claims + object_claims,
        "events": events,
        "relationships": relationships,
        "media": media,
        "notes": notes,
        "person_relations": person_relations,
        "source_refs": sorted(refs),
        "stats": {
            "dynasties": len(dynasties),
            "sources": len(sources),
            "places": len(places),
            "people": len(people),
            "works": len(works),
            "objects": len(objects),
            "attributions": len(work_attributions) + len(object_attributions),
            "claims": len(work_claims) + len(object_claims),
            "events": len(events),
            "relationships": len(relationships),
            "media": len(media),
            "notes": len(notes),
            "person_relations": len(person_relations),
            "source_refs": len(refs),
        },
    }


def _check_claim(
    claim: dict[str, Any],
    owner_type: str,
    owner_id: str,
    people_ids: set[str],
    where: str,
    add_ref,
    *,
    claim_rows: list[dict[str, Any]],
) -> None:
    """校验一条考证主张并追加到目标列表。"""
    claim_where = f"考证主张 {claim['id']}"
    _need(claim.get("kind") in CLAIM_KINDS, f"{claim_where}: 未知类型")
    _need(claim.get("stance") in CLAIM_STANCES, f"{claim_where}: 未知立场")
    _need(claim.get("certainty") in CERTAINTIES, f"{claim_where}: 未知确定度")
    _need(isinstance(claim.get("locator"), str) and claim["locator"], f"{claim_where}: 缺少文献定位")
    person_id = claim.get("personId")
    _need(person_id is None or person_id in people_ids, f"{claim_where}: 未知人物 {person_id}")
    for source_id in claim.get("sourceRefs", []):
        add_ref("claim", claim["id"], source_id, claim_where)
    claim_rows.append({
        "id": claim["id"],
        "owner_type": owner_type,
        "work_id": owner_id if owner_type == "work" else None,
        "object_id": owner_id if owner_type == "object" else None,
        "kind": claim["kind"],
        "predicate": claim["predicate"],
        "value": claim["value"],
        "voice": claim.get("voice"),
        "person_id": person_id,
        "stance": claim["stance"],
        "certainty": claim["certainty"],
        "locator": claim["locator"],
        "note_en": claim.get("note"),
        "note_zh": claim.get("noteZh"),
    })


def print_summary(dataset: dict[str, Any]) -> None:
    """打印各类记录数量，并提示未被任何 source_refs 引用的文献。"""
    stats = dataset["stats"]
    print("语料校验通过：")
    for key in (
        "dynasties", "sources", "places", "people", "works", "objects",
        "attributions", "claims", "events", "relationships", "media",
        "notes", "person_relations", "source_refs",
    ):
        print(f"  {key:18s} {stats[key]}")
    unused = {row["id"] for row in dataset["sources"]} - {
        ref[2] for ref in dataset["source_refs"]
    }
    if unused:
        print(f"  提示：{len(unused)} 条文献未被任何记录引用（旧库同样报 warning）：")
        print("   ", ", ".join(sorted(unused)[:10]))


def apply_dataset(dataset: dict[str, Any]) -> None:
    """在空库中事务性写入全部数据。"""
    backend = Path(__file__).resolve().parents[1]
    if str(backend) not in sys.path:
        sys.path.insert(0, str(backend))

    from sqlalchemy import func, select

    from app.db import SessionLocal
    from app.models import (
        Attribution, Claim, Dynasty, Media, Note, Object, ObjectRelationship,
        Person, PersonRelation, Place, ProvenanceEvent, Source, SourceRef, Work,
    )

    models = (
        Dynasty, Source, Place, Person, Work, Object, Attribution, Claim,
        ProvenanceEvent, ObjectRelationship, Media, Note, PersonRelation, SourceRef,
    )

    with SessionLocal() as session:
        non_empty = []
        for model in models:
            count = session.scalar(select(func.count()).select_from(model)) or 0
            if count:
                non_empty.append(f"{model.__tablename__}={count}")
        _need(not non_empty, "目标库非空，拒绝覆盖：" + ", ".join(non_empty))

        try:
            def insert(model, rows):
                session.add_all(model(**row) for row in rows)
                session.flush()

            insert(Dynasty, dataset["dynasties"])
            insert(Source, dataset["sources"])
            insert(Place, dataset["places"])
            insert(Person, dataset["people"])
            insert(Work, dataset["works"])
            insert(Object, dataset["objects"])
            insert(Attribution, dataset["attributions"])
            insert(Claim, dataset["claims"])
            insert(ProvenanceEvent, dataset["events"])
            insert(ObjectRelationship, dataset["relationships"])
            insert(Media, dataset["media"])
            insert(Note, dataset["notes"])
            insert(PersonRelation, dataset["person_relations"])
            insert(SourceRef, [
                {"entity_type": entity_type, "entity_id": entity_id, "source_id": source_id}
                for entity_type, entity_id, source_id in dataset["source_refs"]
            ])
            session.commit()
        except Exception:
            session.rollback()
            raise


def _database_target() -> str:
    """返回不含密码的数据库目标描述（user@host:port/db），用于完成提示。"""
    from sqlalchemy.engine import make_url

    from app.config import settings

    url = make_url(settings.database_url)
    return f"{url.username}@{url.host}:{url.port}/{url.database}"


def main() -> int:
    """命令行入口：校验数据并打印摘要，仅在 --apply 时事务性写入空库。"""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--data-dir", required=True, type=Path,
        help="包含 knowledge-v1.json 与 knowledge-articles-v1.json 的目录",
    )
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="只校验，不写数据库（默认）")
    mode.add_argument("--apply", action="store_true", help="写入空库")
    args = parser.parse_args()

    try:
        dataset = build_dataset(args.data_dir)
    except DataError as exc:
        print(f"校验失败：{exc}", file=sys.stderr)
        return 1
    print_summary(dataset)

    if not args.apply:
        print("dry-run：未写入数据库。")
        return 0

    try:
        apply_dataset(dataset)
    except DataError as exc:
        print(f"导入中止：{exc}", file=sys.stderr)
        return 1
    except Exception as exc:  # 数据库错误保留原始堆栈，便于排障
        print(f"导入失败：{exc}", file=sys.stderr)
        raise

    print(f"导入完成：{_database_target()}（事务已提交）")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
