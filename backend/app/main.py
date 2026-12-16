"""FastAPI 应用：碑帖之间知识库的只读 REST API。

应用范围（访碑）：
  - 地图标记（带坐标的地点及其馆藏实物）
  - 地点浏览与检索
  - 碑帖作品检索与详情
  - 实物详情（馆藏、流传、考证、来源）
  - 文献来源查询
  - 人物、附出处的书家关系及公开笔记

所有端点均为 GET，只读操作，无需认证。
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Literal, Optional, Sequence

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import (
    and_,
    case,
    cast,
    Double,
    exists,
    func,
    Integer,
    not_,
    or_,
    ScalarSelect,
    select,
    text,
)
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from .chronology import (
    CURRENT_YEAR_KEYS, LEGACY_KINDS, OTHER_DATE_MEANINGS, SAFE_YEAR_LIMIT,
    ChronologyKind, derive_chronology,
)
from .config import settings
from .db import engine, get_session
from .models import (
    Attribution,
    Claim,
    Dynasty,
    Media,
    Note,
    Object as DbObject,
    ObjectRelationship,
    Person,
    PersonRelation,
    Place,
    ProvenanceEvent,
    Source,
    SourceRef,
    Work,
)
from .schemas import (
    Attribution as AttributionSchema,
)
from .schemas import (
    AttributionRef,
    Claim as ClaimSchema,
    ChronologyBlock,
    Dynasty as DynastySchema,
    IncomingObjectRelationship as IncomingRelSchema,
    Media as MediaSchema,
    NoteDetail,
    NotePage,
    NoteSummary,
    ObjectDetail,
    ObjectRelationship as RelSchema,
    ObjectSummary,
    PersonDetail,
    PersonObjectLink,
    PersonPage,
    PersonRelation as PersonRelationSchema,
    PersonSummary,
    PersonWorkLink,
    PlaceDetail,
    PlaceSummary,
    ProvenanceEvent as EventSchema,
    RegionOptions,
    Source as SourceSchema,
    Stats,
    WorkDetail,
    WorkPage,
    WorkPreview,
    WorkSummary,
)

# 日志配置：INFO 级别，格式为 "时间 级别 消息"
logger = logging.getLogger("beitiezhijian")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

# 创建 FastAPI 应用实例，API 文档挂在 /api/docs（Swagger UI）
app = FastAPI(
    title="碑帖之间 API",
    version="1.0.0",
    docs_url="/api/docs" if settings.api_docs_enabled else None,
)

# CORS 中间件：只放行 CORS_ORIGINS 列出的来源，且只允许 GET。
# 默认列表为空，即不开放跨域：开发时 Vite 把 /api 代理到后端，生产时由
# Nginx 同源代理，两种部署都不需要跨域。需要直连后端调试时再设置
# CORS_ORIGINS，例如 http://localhost:5173。
if settings.cors_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_methods=["GET"],
        allow_headers=["*"],
    )


# ================================================================ 辅助函数
# 这些函数负责将 ORM 模型解析为 Pydantic 响应模型，并加载关联数据。
# 命名约定：_xxx 开头表示内部辅助函数，不对外暴露。


def _sources(session: Session, entity_type: str, entity_id: str) -> list[SourceSchema]:
    """查询某实体的全部文献来源。

    通过 source_refs 中间表关联（entity_type + entity_id），按 Source.id 排序。
    """
    rows = (
        session.execute(
            select(Source)
            .join(SourceRef, SourceRef.source_id == Source.id)
            .where(SourceRef.entity_type == entity_type, SourceRef.entity_id == entity_id)
            .order_by(Source.id)
        )
        .scalars()
        .all()
    )
    return [SourceSchema.model_validate(r) for r in rows]


def _sources_map(
    session: Session, entity_type: str, entity_ids: Sequence[str]
) -> dict[str, list[SourceSchema]]:
    """一次查询批量取多个同类实体的文献来源，键为实体 ID。

    与 _sources 同源同值（同一张 source_refs 中间表，同一排序），供详情页
    给一组事件或考证主张回填来源，避免逐条查询。
    """
    unique_ids = list(dict.fromkeys(entity_ids))
    if not unique_ids:
        return {}
    rows = session.execute(
        select(SourceRef.entity_id, Source)
        .join(Source, Source.id == SourceRef.source_id)
        .where(SourceRef.entity_type == entity_type, SourceRef.entity_id.in_(unique_ids))
        .order_by(SourceRef.entity_id, Source.id)
    ).all()
    grouped: dict[str, list[SourceSchema]] = {}
    for entity_id, source in rows:
        grouped.setdefault(entity_id, []).append(SourceSchema.model_validate(source))
    return grouped


def _work_sources(session: Session, work_id: str) -> list[SourceSchema]:
    """作品的文献来源 + 导读文章的文献来源，按 source id 去重。

    一个作品可能同时有 work 类型和 work-guide 类型的来源引用，
    这里合并两者并按 ID 去重，避免重复展示。
    """
    seen: set[str] = set()
    out: list[SourceSchema] = []
    for entity_type in ("work", "work-guide"):
        for src in _sources(session, entity_type, work_id):
            if src.id not in seen:
                seen.add(src.id)
                out.append(src)
    out.sort(key=lambda s: s.id)
    return out


def _coords_state(place: Place) -> str:
    """派生坐标核实状态（T14 §9.5）。

    无坐标 → unknown；有坐标且 coordinate_meta.verification 明确为机构核实时
    → institution；其余（含 verification 缺失/未知取值）保守回退 secondary。
    真实语料的 verification 取值尚未核实，因此只有白名单值才升级为 institution。
    """
    if place.longitude is None or place.latitude is None:
        return "unknown"
    meta = place.coordinate_meta
    if not isinstance(meta, dict):
        # JSON 列可能存数组/字符串；缺失契约结构时保守视为二手来源。
        return "secondary"
    verification = str(meta.get("verification", "")).strip().lower()
    if verification in {
        "institution",
        "institutional",
        "institution-verified",
        "verified",
        "official",
    }:
        return "institution"
    return "secondary"


def _object_counts(
    session: Session, place_ids: Sequence[str] | None = None
) -> dict[str, int]:
    """一次 GROUP BY 统计现藏实物数（T14 §9.4），禁止逐地点 count。

    place_ids 给定时只统计这些地点：实物详情、一页作品或带筛选的列表
    不必再对整张 objects 表分组，查询走 ix_objects_collection_place。
    None 表示全量统计（无筛选的地点列表等）。
    """
    stmt = (
        select(DbObject.collection_place_id, func.count(DbObject.id))
        .where(DbObject.collection_place_id.is_not(None))
        .group_by(DbObject.collection_place_id)
    )
    if place_ids is not None:
        wanted = list(dict.fromkeys(place_id for place_id in place_ids if place_id))
        if not wanted:
            return {}
        stmt = stmt.where(DbObject.collection_place_id.in_(wanted))
    rows = session.execute(stmt).all()
    return {place_id: int(count) for place_id, count in rows if place_id}


def _place_summary(
    session: Session, place: Place, object_counts: dict[str, int] | None = None
) -> PlaceSummary:
    """将 ORM Place 对象转换为 PlaceSummary，并回填统计与坐标状态。"""
    summary = PlaceSummary.model_validate(place)
    summary.object_count = (object_counts or {}).get(place.id, 0)
    summary.coords_state = _coords_state(place)
    return summary


def _place_detail(session: Session, place: Place) -> PlaceDetail:
    """构建地点详情：包含馆藏实物列表和文献来源。"""
    detail = PlaceDetail.model_validate(place)
    detail.objects = [
        ObjectSummary.model_validate(o) for o in _objects_at_place(session, place.id)
    ]
    detail.object_count = len(detail.objects)
    detail.coords_state = _coords_state(place)
    detail.sources = _sources(session, "place", place.id)
    return detail


def _objects_at_place(session: Session, place_id: str) -> list[DbObject]:
    """查询某地点的全部馆藏实物，按中文标题排序。"""
    rows = (
        session.execute(
            select(DbObject)
            .where(DbObject.collection_place_id == place_id)
            .order_by(DbObject.title_zh)
        )
        .scalars()
        .all()
    )
    return list(rows)


@dataclass
class _WorkStats:
    """一批作品的实物统计与馆藏地点（T13 §3.2 / §5）。

    collection_place_ids 为该作品全部实物（不按筛选收窄）的现藏地点集合。
    """

    object_count: int = 0
    surviving_object_count: int = 0
    collection_place_ids: list[str] = field(default_factory=list)


def _work_stats(session: Session, work_ids: Sequence[str]) -> dict[str, _WorkStats]:
    """一次 GROUP BY 统计多件作品的实物数与馆藏地点，避免逐作品 count。"""
    unique_ids = list(dict.fromkeys(work_ids))
    stats = {work_id: _WorkStats() for work_id in unique_ids}
    if not unique_ids:
        return stats
    rows = session.execute(
        select(
            DbObject.work_id,
            DbObject.collection_place_id,
            func.count(DbObject.id),
            func.count(DbObject.id).filter(DbObject.survival_status == "surviving"),
        )
        .where(DbObject.work_id.in_(unique_ids))
        .group_by(DbObject.work_id, DbObject.collection_place_id)
    ).all()
    places_by_work: dict[str, set[str]] = {}
    for work_id, place_id, total, surviving in rows:
        entry = stats[work_id]
        entry.object_count += int(total or 0)
        entry.surviving_object_count += int(surviving or 0)
        if place_id:
            places_by_work.setdefault(work_id, set()).add(place_id)
    for work_id, place_ids in places_by_work.items():
        stats[work_id].collection_place_ids = sorted(place_ids)
    return stats


def _work_collections(
    session: Session, stats: dict[str, _WorkStats]
) -> dict[str, list[PlaceSummary]]:
    """批量回填每件作品的馆藏地点摘要（与 /api/places 同源同值）。"""
    place_ids = sorted({pid for entry in stats.values() for pid in entry.collection_place_ids})
    if not place_ids:
        return {}
    places = (
        session.execute(select(Place).where(Place.id.in_(place_ids))).scalars().all()
    )
    object_counts = _object_counts(session, place_ids)
    by_id = {place.id: _place_summary(session, place, object_counts) for place in places}
    return {
        work_id: [by_id[pid] for pid in entry.collection_place_ids if pid in by_id]
        for work_id, entry in stats.items()
    }


def _work_summaries(session: Session, works: Sequence[Work]) -> list[WorkSummary]:
    """批量构建作品摘要：统计与馆藏地点各用一次查询，避免 N+1。"""
    work_list = list(works)
    stats = _work_stats(session, [work.id for work in work_list])
    collections = _work_collections(session, stats)
    out: list[WorkSummary] = []
    for work in work_list:
        summary = WorkSummary.model_validate(work)
        # T15 §4.1：chronology 是 composition_date 的派生只读投影，
        # 不是数据库列；原始 composition_date 原样保留。
        summary.chronology = ChronologyBlock(
            **derive_chronology(work.composition_date)._asdict()
        )
        entry = stats.get(work.id)
        if entry is not None:
            summary.object_count = entry.object_count
            summary.surviving_object_count = entry.surviving_object_count
        summary.collections = collections.get(work.id, [])
        out.append(summary)
    return out


def _work_summary(session: Session, work: Work) -> WorkSummary:
    """构建单件作品摘要（详情页/人物页复用同一条批量路径）。"""
    return _work_summaries(session, [work])[0]


def _work_detail(session: Session, work: Work) -> WorkDetail:
    """构建作品详情：包含署名归属、考证主张、文献来源。"""
    summary = _work_summary(session, work)
    detail = WorkDetail.model_validate(work)
    detail.chronology = summary.chronology
    detail.object_count = summary.object_count
    detail.surviving_object_count = summary.surviving_object_count
    detail.collections = summary.collections
    detail.attributions = [
        AttributionSchema.model_validate(a) for a in _attributions(session, "work", work.id)
    ]
    claims = _claims(session, "work", work.id)
    claim_sources = _sources_map(session, "claim", [claim.id for claim in claims])
    detail.claims = [_claim_detail(claim, claim_sources.get(claim.id, [])) for claim in claims]
    detail.sources = _work_sources(session, work.id)
    return detail


def _owner_condition(model, owner_type: str, owner_id: str):
    """attributions/claims 携带且仅携带一个归属列。

    owner_type='work' 时匹配 work_id，owner_type='object' 时匹配 object_id。
    """
    if owner_type == "work":
        return model.work_id == owner_id
    return model.object_id == owner_id


def _attributions(session: Session, owner_type: str, owner_id: str) -> list[Attribution]:
    """查询某作品或实物的全部署名归属，按署名角色排序。"""
    rows = (
        session.execute(
            select(Attribution)
            .where(Attribution.owner_type == owner_type, _owner_condition(Attribution, owner_type, owner_id))
            .order_by(Attribution.role)
        )
        .scalars()
        .all()
    )
    return list(rows)


def _claims(session: Session, owner_type: str, owner_id: str) -> list[Claim]:
    """查询某作品或实物的全部考证主张，按 ID 排序。"""
    rows = (
        session.execute(
            select(Claim)
            .where(Claim.owner_type == owner_type, _owner_condition(Claim, owner_type, owner_id))
            .order_by(Claim.id)
        )
        .scalars()
        .all()
    )
    return list(rows)


def _claim_detail(claim: Claim, sources: list[SourceSchema]) -> ClaimSchema:
    """考证主张及其文献来源（source_refs 中 entity_type='claim' 的记录）。"""
    schema = ClaimSchema.model_validate(claim)
    schema.sources = sources
    return schema


def _event_detail(
    event: ProvenanceEvent, sources: list[SourceSchema]
) -> EventSchema:
    """流传事件及其文献来源（source_refs 中 entity_type='event' 的记录）。"""
    schema = EventSchema.model_validate(event)
    schema.sources = sources
    return schema


def _object_detail(session: Session, obj: DbObject) -> ObjectDetail:
    """构建实物详情：馆藏地点、流传事件、关联实物、图像、考证、来源。"""
    detail = ObjectDetail.model_validate(obj)
    # 关联馆藏地点
    detail.collection_place = None
    if obj.collection_place_id:
        place = session.get(Place, obj.collection_place_id)
        if place:
            detail.collection_place = _place_summary(
                session, place, _object_counts(session, [place.id])
            )
    events = _events(session, obj.id)
    event_sources = _sources_map(session, "event", [event.id for event in events])
    detail.provenance_events = [
        _event_detail(event, event_sources.get(event.id, [])) for event in events
    ]
    detail.relationships = [
        RelSchema.model_validate(r) for r in _relationships(session, obj.id)
    ]
    detail.incoming_relationships = [
        IncomingRelSchema.model_validate(r)
        for r in _incoming_relationships(session, obj.id)
    ]
    detail.media = [MediaSchema.model_validate(m) for m in _media(session, obj.id)]
    claims = _claims(session, "object", obj.id)
    claim_sources = _sources_map(session, "claim", [claim.id for claim in claims])
    detail.claims = [_claim_detail(claim, claim_sources.get(claim.id, [])) for claim in claims]
    detail.sources = _sources(session, "object", obj.id)
    return detail


def _event_order():
    """流传事件的稳定排序：数值年代锚点升序在前，其余按事件 ID。

    锚点规则与作品创作年代一致（T15 §3.1 的数值判定）：确年/约年取
    year，区间取起点（缺失取终点）；争议、仅朝代与无法解析的日期没有
    数值锚点，排在有数值的事件之后，并保持原有的 ID 次序。事件日期的
    字段若不符合这套键名，不会猜测年份，仍按 ID 排序。
    """
    chrono = _chronology_sql(ProvenanceEvent.date, other_date_meanings=())
    return (chrono.numeric_anchor.asc().nulls_last(), ProvenanceEvent.id)


def _events(session: Session, object_id: str) -> list[ProvenanceEvent]:
    """查询某实物的全部流传事件，按年代锚点再按 ID 排序（见 _event_order）。"""
    rows = (
        session.execute(
            select(ProvenanceEvent)
            .where(ProvenanceEvent.object_id == object_id)
            .order_by(*_event_order())
        )
        .scalars()
        .all()
    )
    return list(rows)


def _relationships(session: Session, object_id: str) -> list[ObjectRelationship]:
    """查询某实物出发的全部关联关系，按目标实物排序。"""
    rows = (
        session.execute(
            select(ObjectRelationship)
            .where(ObjectRelationship.from_object_id == object_id)
            .order_by(ObjectRelationship.to_object_id)
        )
        .scalars()
        .all()
    )
    return list(rows)


def _incoming_relationships(session: Session, object_id: str) -> list[ObjectRelationship]:
    """查询其它实物指向本实物的全部关系，按出发实物排序。

    关系行只存一次（from → to）。拓本指向原石的 rubbing-of 关系挂在拓本
    一侧；本查询让原石一侧也能看到指向自己的拓本。
    """
    rows = (
        session.execute(
            select(ObjectRelationship)
            .where(ObjectRelationship.to_object_id == object_id)
            .order_by(ObjectRelationship.from_object_id)
        )
        .scalars()
        .all()
    )
    return list(rows)


def _media(session: Session, object_id: str) -> list[Media]:
    """查询某实物的全部图像资源，按 ID 排序。"""
    rows = (
        session.execute(
            select(Media).where(Media.object_id == object_id).order_by(Media.id)
        )
        .scalars()
        .all()
    )
    return list(rows)


# 检索词长度上限：标题与姓名远短于此值，超长词只会拖慢 LIKE 匹配。
SEARCH_QUERY_MAX_LENGTH = 100

# LIKE 模式里的特殊字符：转义符反斜杠，以及两个通配符 % 和 _。
_LIKE_SPECIALS = str.maketrans({"\\": "\\\\", "%": "\\%", "_": "\\_"})


def _like_pattern(q: str) -> str:
    """把检索词包成“包含该词”的 LIKE 模式，词里的 % _ \\ 按字面匹配。

    不转义时，检索 "100%" 或 "a_b" 会被当作通配符，命中无关记录；
    词首的反斜杠还会吞掉后面的字符。
    """
    return "%" + q.translate(_LIKE_SPECIALS) + "%"


def _ilike(column, q: str):
    """生成不区分大小写的 LIKE 条件，与 _like_pattern 共用字面量转义。"""
    return column.ilike(_like_pattern(q), escape="\\")


def _search_filter(column_zh, column_en, q: str):
    """大小写不敏感的模糊搜索条件，同时匹配中文列与英文列。

    两个列都参与 OR；英文列为 NULL 时 SQL 返回 NULL，不影响另一列命中。
    """
    return or_(_ilike(column_zh, q), _ilike(column_en, q))


# JavaScript 安全整数范围：与前端 dates.ts 的有效年份判定对齐，
# 同时避免大数转换溢出导致排序查询 500。
_SAFE_YEAR_LIMIT = SAFE_YEAR_LIMIT

# Python str.strip 去除的 Unicode 空白集合；PostgreSQL btrim 默认只去 ASCII
# 空格，全角空格（U+3000）等会造成 SQL/Python 判定分叉（T15 §11.7）。
_UNICODE_WHITESPACE = (
    " \t\n\r\v\f"
    "\u001c\u001d\u001e\u001f\u0085\u00a0\u1680"
    "\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a"
    "\u2028\u2029\u202f\u205f\u3000"
)


def _json_text_expression(key: str, column=None):
    """读取日期块[key] 的 JSON 字符串，非字符串返回 NULL。

    默认读取 works.composition_date；排序流传事件时传入
    provenance_events.date。

    T15 §3.1 的 era 必须是字符串；直接用 ->> 会把 123/true/["x"] 变成
    文本并误判为“仅朝代”。先判 json_typeof='string'，再取文本。
    """
    raw_json = (Work.composition_date if column is None else column)[key]
    return case((func.json_typeof(raw_json) == "string", raw_json.as_string()), else_=None)


def _trim_text(expr):
    """与 Python str.strip 对齐的去空白（含 Unicode 空白）。"""
    return func.btrim(expr, _UNICODE_WHITESPACE)


def _json_numeric_expression(key: str, column=None):
    """读取日期块[key] 的 JSON 数字，无效时返回 NULL。

    默认读取 works.composition_date；排序流传事件时传入
    provenance_events.date。
    T15 §3.1：只接受 JSON number（json_typeof='number'，字符串 "185" 无效）；
    0 不是有效历史锚点；整数值浮点（185.0 / 1.85e2）归一为数值；
    非整数浮点与超出 JavaScript 安全整数范围的值无效。

    先转 double precision 再判定，与前端 JSON.parse/Number 及 psycopg 的
    float 语义一致；否则 PostgreSQL json 保留的高精度小数
    （185.000000000000000001）会在 SQL 判无效，而响应派生为确年 185。
    非 number 值不会执行 CAST：先由 CASE 判 json_typeof，再在 THEN
    分支内转换，避免非法文本让 PostgreSQL 报错。
    """
    raw_json = (Work.composition_date if column is None else column)[key]
    raw_text = raw_json.as_string()
    is_number = func.json_typeof(raw_json) == "number"
    numeric_value = case((is_number, cast(raw_text, Double)), else_=None)
    valid = and_(
        numeric_value.is_not(None),
        numeric_value != 0,
        numeric_value == func.trunc(numeric_value),
        numeric_value.between(-_SAFE_YEAR_LIMIT, _SAFE_YEAR_LIMIT),
    )
    return case((valid, numeric_value), else_=None)


@dataclass(frozen=True)
class _ChronologySql:
    """T15 §3.1 判定在 SQL 中的唯一实现点。

    排序、date_kind 筛选与年份窗口共用同一组表达式，避免三处各写一套
    判定而漂移；响应 chronology 由 app.chronology.derive_chronology
    （Python 纯函数）派生，T50 用同一组契约向量验证两侧。
    """

    certainty: object
    era: object
    era_present: object
    year_value: object
    start_value: object
    end_value: object
    point_valid: object
    range_valid: object
    numeric_valid: object
    numeric_anchor: object


def _chronology_sql(column=None, other_date_meanings=OTHER_DATE_MEANINGS) -> _ChronologySql:
    """T15 §3.1 判定在 SQL 中的唯一实现点。

    排序、date_kind 筛选与年份窗口共用同一组表达式，避免三处各写一套
    判定而漂移；响应 chronology 由 app.chronology.derive_chronology
    （Python 纯函数）派生，T50 用同一组契约向量验证两侧。

    column 默认是 works.composition_date。流传事件复用同一套数值判定
    对 provenance_events.date 排序，此时传入空的 other_date_meanings：
    “meaning=production/colophon 表示不是创作年代”只对作品成立，拓印、
    题跋恰恰是流传事件本身。
    """
    date_block = Work.composition_date if column is None else column
    certainty = _json_text_expression("certainty", column)
    shape = _json_text_expression("kind", column)
    other_date = _json_text_expression("meaning", column).in_(other_date_meanings)
    # JSON null 也是显式字段，混合记录不能用旧值覆盖现行字段。
    legacy = and_(*(
        func.json_typeof(date_block[key]).is_(None)
        for key in CURRENT_YEAR_KEYS
    ))
    era = case(
        (other_date, None),
        (and_(legacy, shape == "era", func.json_typeof(date_block["era"]).is_(None)),
         _json_text_expression("eraLabel", column)),
        else_=_json_text_expression("era", column),
    )
    era_present = and_(era.is_not(None), _trim_text(era) != "")

    old_start = _json_numeric_expression("startYear", column)
    old_end = _json_numeric_expression("endYear", column)
    old_precision = case(*(
        (and_(shape == kind, certainty == evidence), precision)
        for (kind, evidence), precision in LEGACY_KINDS.items()
    ))
    certainty = case((other_date, None), (legacy, old_precision), else_=certainty)
    year_value = case(
        (legacy, case((or_(old_end.is_(None), old_start == old_end), old_start))),
        else_=_json_numeric_expression("year", column),
    )
    start_value = case((legacy, old_start), else_=_json_numeric_expression("range_start", column))
    end_value = case((legacy, old_end), else_=_json_numeric_expression("range_end", column))

    point_valid = and_(
        or_(certainty == "certain", certainty == "approximate"),
        year_value.is_not(None),
    )
    range_valid = and_(
        or_(start_value.is_not(None), end_value.is_not(None)),
        or_(start_value.is_(None), end_value.is_(None), start_value <= end_value),
    )
    numeric_valid = or_(point_valid, and_(certainty == "range", range_valid))
    numeric_anchor = case(
        (point_valid, year_value),
        (
            and_(certainty == "range", range_valid),
            func.coalesce(start_value, end_value),
        ),
        else_=None,
    )
    return _ChronologySql(
        certainty=certainty,
        era=era,
        era_present=era_present,
        year_value=year_value,
        start_value=start_value,
        end_value=end_value,
        point_valid=point_valid,
        range_valid=range_valid,
        numeric_valid=numeric_valid,
        numeric_anchor=numeric_anchor,
    )


def _chronology_kind_condition(kind: ChronologyKind):
    """date_kind 的精确筛选（T15 §5.1 / Q4），与派生 kind 一一对应。

    numeric_valid 在 certainty 缺失时可能是 SQL NULL；用 IS NOT TRUE 而不是
    NOT，确保 NULL 也归入无数值锚点的 dynasty/unknown。
    """
    chrono = _chronology_sql()
    if kind == "certain":
        return and_(chrono.certainty == "certain", chrono.year_value.is_not(None))
    if kind == "approximate":
        return and_(chrono.certainty == "approximate", chrono.year_value.is_not(None))
    if kind == "range":
        return and_(chrono.certainty == "range", chrono.range_valid)
    if kind == "dynasty":
        return and_(chrono.numeric_valid.is_not(True), chrono.era_present)
    # unknown：没有数值锚点，且 era 为空/缺失/非字符串。
    return and_(chrono.numeric_valid.is_not(True), not_(chrono.era_present))


def _chronology_window_condition(year_start: int, year_end: int):
    """年份窗口的区间相交条件（T15 §5.2），闭区间、不夹紧。

    certain/approximate 是点区间；range 按存在的边界形成闭区间或开放
    区间；dynasty/unknown 没有数值锚点，天然不命中。
    """
    chrono = _chronology_sql()
    has_anchor = or_(
        chrono.point_valid, and_(chrono.certainty == "range", chrono.range_valid)
    )
    lower = case(
        (chrono.point_valid, chrono.year_value),
        (and_(chrono.certainty == "range", chrono.range_valid), chrono.start_value),
        else_=None,
    )
    upper = case(
        (chrono.point_valid, chrono.year_value),
        (and_(chrono.certainty == "range", chrono.range_valid), chrono.end_value),
        else_=None,
    )
    return and_(
        has_anchor,
        or_(lower.is_(None), lower <= year_end),
        or_(upper.is_(None), upper >= year_start),
    )


def _validate_year_window(
    year_start: Optional[int], year_end: Optional[int]
) -> tuple[int, int] | None:
    """T15 §5.1：窗口端点全有或全无、整数、起止不倒置。"""
    if (year_start is None) != (year_end is None):
        raise HTTPException(
            status_code=400,
            detail="year_start and year_end must be provided together",
        )
    if year_start is None or year_end is None:
        return None
    if year_start > year_end:
        raise HTTPException(
            status_code=400,
            detail="year_start must be <= year_end",
        )
    return year_start, year_end


def _work_order(sort: Optional[str]):
    """作品稳定排序（T15 §6.1/Q5，细化 T13 §9.4）。

    朝代 → 类型等级（数值组 0 / 仅朝代 1 / 待考 2）→ 数值锚点或 raw
    码点 → Work.id。certain/approximate 用 year；range 用 start_year，
    缺失时用 end_year；倒置区间不修补，回退到朝代/待考。raw 使用
    COLLATE "C" 的 Unicode 码点序，缺失按空串。sort=id 保留旧的
    「朝代 → ID」次序。
    """
    if sort == "id":
        return (Dynasty.sort_order, Work.id)

    chrono = _chronology_sql()
    rank = case(
        (chrono.numeric_valid, 0),
        # era_present 已含 JSON string 守卫与 Unicode 去空白。
        (chrono.era_present, 1),
        else_=2,
    )
    # raw 只在非数值组参与排序；数值组同锚点时由 Work.id 决定次序。
    # 非字符串 raw 视为缺失（T15 §3.1），排序也按 trim 后的码点序。
    raw_text = func.coalesce(_json_text_expression("raw"), _json_text_expression("original"))
    raw_fallback = case(
        (chrono.numeric_valid, None),
        else_=func.coalesce(_trim_text(raw_text), "").collate("C"),
    )
    return (
        Dynasty.sort_order,
        rank,
        chrono.numeric_anchor.asc().nulls_last(),
        raw_fallback.asc().nulls_last(),
        Work.id,
    )


def _work_person_condition(person_id: str):
    """作品挂有该人物的任一署名（T13 §3.1），EXISTS 保证作品只出现一次。"""
    return exists(
        select(Attribution.id)
        .where(
            Attribution.owner_type == "work",
            Attribution.work_id == Work.id,
            Attribution.person_id == person_id,
        )
        .correlate(Work)
    )


def _work_place_condition(place_id: str):
    """作品任一实物现藏于该地点（T13 §3.2），EXISTS 去重。"""
    return exists(
        select(DbObject.id)
        .where(
            DbObject.work_id == Work.id,
            DbObject.collection_place_id == place_id,
        )
        .correlate(Work)
    )


# ================================================================ 人物契约辅助
# T16 §2–§5：书家范围、角色/确定度分类与批量关联查询。
# 派生字段只在下面这些函数中计算，列表与详情共用同一套规则，避免漂移。

_EXPLICIT_WRITER_ROLES = ("author-and-calligrapher", "calligrapher")
_PRIMARY_CERTAINTIES = ("documented", "approximate")
_PERSON_ROLE_ORDER = (
    "author-and-calligrapher",
    "calligrapher",
    "copyist",
    "title-writer",
    "colophon-author",
    "author",
    "engraver",
    "compiler",
    "sponsor",
    "unknown",
)
_PERSON_ROLE_RANK = {role: index for index, role in enumerate(_PERSON_ROLE_ORDER)}
_CERTAINTY_RANK = {"documented": 0, "approximate": 1, "disputed": 2, "unknown": 3}


def _person_search_filter(q: str):
    """T16 §3.1：姓名关键词匹配中文名、英文名与别名，不搜索简介/笔记。

    别名是 ARRAY(Text)，先拼成文本再匹配；空数组得到空串，不产生命中。
    """
    aliases_text = func.array_to_string(Person.aliases, " ")
    return or_(
        _ilike(Person.title_zh, q),
        _ilike(Person.title_en, q),
        _ilike(aliases_text, q),
    )


def _person_scope_condition():
    """T16 §2.4：calligrapher 范围只要求至少一条显式书写者署名。

    争议/待考署名也保留在范围内，由 calligrapher_state 区分；related/none
    仍可通过 scope=all 访问。
    """
    return exists(
        select(Attribution.id)
        .where(
            Attribution.person_id == Person.id,
            Attribution.role.in_(_EXPLICIT_WRITER_ROLES),
        )
        .correlate(Person)
    )


def _person_order():
    """T16 §3.3：朝代 sort_order → 中文名 → Person.id，未知朝代排最后。"""
    return (
        Dynasty.sort_order.asc().nulls_last(),
        Person.title_zh.asc(),
        Person.id.asc(),
    )


def _role_rank(role: str) -> int:
    """已知角色按 T16 §6.1 顺序；未识别角色原样保留并排在最后。"""
    return _PERSON_ROLE_RANK.get(role, len(_PERSON_ROLE_ORDER))


def _certainty_rank(certainty: str) -> int:
    """未识别确定度按 unknown 参与排序/分类（T16 §6.2），不冒充 documented。"""
    return _CERTAINTY_RANK.get(certainty, _CERTAINTY_RANK["unknown"])


def _attribution_priority(attribution: Attribution) -> int:
    """署名强度分组：主要书写者 → 争议书写者 → 其它角色（T16 §4.2）。"""
    if attribution.role in _EXPLICIT_WRITER_ROLES:
        return 0 if attribution.certainty in _PRIMARY_CERTAINTIES else 1
    return 2


def _attribution_sort_key(attribution: Attribution, owner_id: str):
    """同一作品/实物内的署名强弱次序；owner_id 只用于稳定兜底。"""
    return (
        _attribution_priority(attribution),
        _certainty_rank(attribution.certainty),
        _role_rank(attribution.role),
        owner_id,
        int(attribution.id or 0),
    )


def _group_person_attributions(
    attributions: Sequence[Attribution],
) -> tuple[dict[str, list[Attribution]], dict[str, list[Attribution]]]:
    """按作品/实物 ID 分组；同一对象的多条署名全部保留（T16 §5.4）。"""
    works: dict[str, list[Attribution]] = {}
    objects: dict[str, list[Attribution]] = {}
    for attribution in attributions:
        if attribution.owner_type == "work" and attribution.work_id:
            works.setdefault(attribution.work_id, []).append(attribution)
        elif attribution.owner_type == "object" and attribution.object_id:
            objects.setdefault(attribution.object_id, []).append(attribution)
    return works, objects


def _calligrapher_state(attributions: Sequence[Attribution]) -> str:
    """T16 §2.3 的五档判定；顺序不可调换。"""
    writers = [
        attribution
        for attribution in attributions
        if attribution.role in _EXPLICIT_WRITER_ROLES
    ]
    if writers:
        certainties = {attribution.certainty for attribution in writers}
        if "documented" in certainties:
            return "documented"
        if "approximate" in certainties:
            return "approximate"
        return "disputed"
    return "related" if attributions else "none"


def _ordered_roles(attributions: Sequence[Attribution]) -> list[str]:
    """去重后的原始角色值，按 T16 §6.1 顺序；未知角色排在最后。"""
    roles = {attribution.role for attribution in attributions}
    return sorted(roles, key=lambda role: (_role_rank(role), role))


def _is_primary_attribution(attributions: Sequence[Attribution]) -> bool:
    """T16 §5.3：至少一条有据/大致的显式书写者署名。"""
    return any(
        attribution.role in _EXPLICIT_WRITER_ROLES
        and attribution.certainty in _PRIMARY_CERTAINTIES
        for attribution in attributions
    )


def _strongest_attribution(
    attributions: Sequence[Attribution], owner_id: str
) -> Attribution:
    """同一作品/实物内选“最强”一条，用于卡片预览展示。"""
    return min(attributions, key=lambda a: _attribution_sort_key(a, owner_id))


def _ordered_link_ids(
    link_map: dict[str, list[Attribution]],
) -> list[str]:
    """T16 §5.4：主要署名在前，同组按作品/实物 ID 升序。"""
    return sorted(
        link_map,
        key=lambda owner_id: (
            0 if _is_primary_attribution(link_map[owner_id]) else 1,
            owner_id,
        ),
    )


def _work_previews(
    work_map: dict[str, list[Attribution]],
    works_by_id: dict[str, Work],
    limit: int = 3,
) -> list[WorkPreview]:
    """T16 §4.2：按署名强弱取最多三条作品预览，不是代表作。"""
    ordered = sorted(
        work_map,
        key=lambda work_id: _attribution_sort_key(
            _strongest_attribution(work_map[work_id], work_id), work_id
        ),
    )
    previews: list[WorkPreview] = []
    for work_id in ordered[:limit]:
        work = works_by_id.get(work_id)
        if work is None:
            continue
        strongest = _strongest_attribution(work_map[work_id], work_id)
        previews.append(
            WorkPreview(
                id=work.id,
                title_zh=work.title_zh,
                title_en=work.title_en,
                role=strongest.role,
                certainty=strongest.certainty,
            )
        )
    return previews


def _attribution_ref(attribution: Attribution) -> AttributionRef:
    """把 ORM 署名转换为人物详情使用的展示引用。"""
    return AttributionRef(
        role=attribution.role,
        certainty=attribution.certainty,
        name_zh=attribution.name_zh,
        name_en=attribution.name_en,
        note_zh=attribution.note_zh,
        note_en=attribution.note_en,
    )


def _person_summaries(
    session: Session, people: Sequence[Person]
) -> list[PersonSummary]:
    """批量构建人物摘要（T16 §4）：署名与作品预览各一次查询，无 N+1。"""
    person_list = list(people)
    if not person_list:
        return []
    person_ids = [person.id for person in person_list]

    attribution_rows = (
        session.execute(
            select(Attribution)
            .where(Attribution.person_id.in_(person_ids))
            .order_by(Attribution.person_id, Attribution.id)
        )
        .scalars()
        .all()
    )
    attributed_by_person: dict[str, list[Attribution]] = {}
    for attribution in attribution_rows:
        if attribution.person_id:
            attributed_by_person.setdefault(attribution.person_id, []).append(attribution)

    work_maps: dict[str, dict[str, list[Attribution]]] = {}
    object_maps: dict[str, dict[str, list[Attribution]]] = {}
    preview_ids: set[str] = set()
    for person in person_list:
        work_map, object_map = _group_person_attributions(
            attributed_by_person.get(person.id, [])
        )
        work_maps[person.id] = work_map
        object_maps[person.id] = object_map
        # 预览只取最强的三条，避免把整页人物的全部作品都加载进来。
        ordered = sorted(
            work_map,
            key=lambda work_id: _attribution_sort_key(
                _strongest_attribution(work_map[work_id], work_id), work_id
            ),
        )
        preview_ids.update(ordered[:3])

    works_by_id: dict[str, Work] = {}
    if preview_ids:
        works_by_id = {
            work.id: work
            for work in session.execute(
                select(Work).where(Work.id.in_(sorted(preview_ids)))
            )
            .scalars()
            .all()
        }

    summaries: list[PersonSummary] = []
    for person in person_list:
        summary = PersonSummary.model_validate(person)
        attributions = attributed_by_person.get(person.id, [])
        work_map = work_maps[person.id]
        object_map = object_maps[person.id]
        summary.calligrapher_state = _calligrapher_state(attributions)
        summary.roles = _ordered_roles(attributions)
        summary.attributed_work_count = len(work_map)
        summary.attributed_object_count = len(object_map)
        summary.works_preview = _work_previews(work_map, works_by_id)
        summaries.append(summary)
    return summaries


def _person_detail(session: Session, person: Person) -> PersonDetail:
    """构建人物详情（T16 §5）：兼容字段与结构化关联共用同一去重结果。"""
    detail = PersonDetail.model_validate(person)
    attributions = (
        session.execute(
            select(Attribution)
            .where(Attribution.person_id == person.id)
            .order_by(Attribution.id)
        )
        .scalars()
        .all()
    )
    work_map, object_map = _group_person_attributions(attributions)
    work_ids = _ordered_link_ids(work_map)
    object_ids = _ordered_link_ids(object_map)

    works_by_id: dict[str, Work] = {}
    work_summaries: dict[str, WorkSummary] = {}
    if work_ids:
        works_by_id = {
            work.id: work
            for work in session.execute(
                select(Work).where(Work.id.in_(work_ids))
            )
            .scalars()
            .all()
        }
        ordered_works = [works_by_id[work_id] for work_id in work_ids if work_id in works_by_id]
        work_summaries = {
            summary.id: summary for summary in _work_summaries(session, ordered_works)
        }

    objects_by_id: dict[str, DbObject] = {}
    if object_ids:
        objects_by_id = {
            obj.id: obj
            for obj in session.execute(
                select(DbObject).where(DbObject.id.in_(object_ids))
            )
            .scalars()
            .all()
        }

    detail.calligrapher_state = _calligrapher_state(attributions)
    detail.roles = _ordered_roles(attributions)
    detail.attributed_work_count = len(work_map)
    detail.attributed_object_count = len(object_map)
    detail.works_preview = _work_previews(work_map, works_by_id)
    detail.sources = _sources(session, "person", person.id)

    detail.works = [work_summaries[work_id] for work_id in work_ids if work_id in work_summaries]
    detail.work_links = [
        PersonWorkLink(
            work=work_summaries[work_id],
            attributions=[
                _attribution_ref(attribution)
                for attribution in sorted(
                    work_map[work_id],
                    key=lambda a: _attribution_sort_key(a, work_id),
                )
            ],
            primary_attribution=_is_primary_attribution(work_map[work_id]),
        )
        for work_id in work_ids
        if work_id in work_summaries
    ]

    detail.objects = [
        ObjectSummary.model_validate(objects_by_id[object_id])
        for object_id in object_ids
        if object_id in objects_by_id
    ]
    detail.object_links = [
        PersonObjectLink(
            object=ObjectSummary.model_validate(objects_by_id[object_id]),
            attributions=[
                _attribution_ref(attribution)
                for attribution in sorted(
                    object_map[object_id],
                    key=lambda a: _attribution_sort_key(a, object_id),
                )
            ],
            primary_attribution=_is_primary_attribution(object_map[object_id]),
        )
        for object_id in object_ids
        if object_id in objects_by_id
    ]
    return detail


# ================================================================ API 端点
# 所有端点均为 GET，只读操作。通过 Depends(get_session) 自动注入数据库会话。


@app.get("/api/health")
def health() -> dict:
    """健康检查端点，用于部署后验证服务可用性。

    进程存活时始终返回 200；database 字段报告数据库此刻是否可达，
    供部署检查与排障使用。探测直接取一条连接执行 SELECT 1，不经过请求会话：
    请求会话在结束时还会提交，数据库断开时那一步会再失败一次。
    """
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        logger.warning("Health check cannot reach the database: %s", type(exc).__name__)
        return {"status": "ok", "database": "unreachable"}
    return {"status": "ok", "database": "ok"}


@app.get("/api/dynasties", response_model=list[DynastySchema])
def list_dynasties(session: Session = Depends(get_session)):
    """朝代表：按 sort_order 排序返回全部朝代。"""
    return (
        session.execute(select(Dynasty).order_by(Dynasty.sort_order))
        .scalars()
        .all()
    )


@app.get("/api/works", response_model=list[WorkSummary] | WorkPage)
def list_works(
    dynasty: Optional[str] = None,
    category: Optional[str] = Query(None, pattern="^(bei|tie)$"),
    person: Optional[str] = None,
    place: Optional[str] = None,
    q: Optional[str] = Query(None, max_length=SEARCH_QUERY_MAX_LENGTH),
    year_start: Optional[int] = None,
    year_end: Optional[int] = None,
    date_kind: Optional[ChronologyKind] = None,
    page: Optional[int] = Query(None, ge=1),
    limit: int = Query(100, ge=1, le=500),
    sort: Optional[str] = Query(None, pattern="^id$"),
    session: Session = Depends(get_session),
):
    """作品检索：朝代、碑/帖、书家、现藏地点、关键词、年代，可选分页。

    - 不传 page：返回裸数组，既有调用方零改动；
    - 传 page：返回 {items,total,page,limit} 信封（T13 §4.1）。
    - 全部条件按 AND 组合；person/place 用 EXISTS 子查询，作品不因
      多角色署名或多件实物而重复。
    - year_start/year_end 是 T15 §5 的年份窗口（闭区间，全有或全无）；
      date_kind 精确筛选五个派生类型。dynasty/unknown 没有数值锚点，
      不参与任何年份窗口，只能通过 date_kind 或朝代浏览访问。
    - 先按稳定排序在数据库分页，再批量构建摘要（避免全量统计后截断）。
    """
    conditions = []
    if dynasty:
        conditions.append(Work.dynasty_id == dynasty)
    if category:
        conditions.append(Work.study_category == category)
    if person:
        conditions.append(_work_person_condition(person))
    if place:
        conditions.append(_work_place_condition(place))
    if q:
        conditions.append(_search_filter(Work.title_zh, Work.title_en, q))
    window = _validate_year_window(year_start, year_end)
    if window is not None:
        conditions.append(_chronology_window_condition(*window))
    if date_kind is not None:
        conditions.append(_chronology_kind_condition(date_kind))

    total: int | None = None
    if page is not None:
        total = int(
            session.scalar(
                select(func.count(Work.id))
                .select_from(Work)
                .join(Dynasty, Dynasty.id == Work.dynasty_id)
                .where(*conditions)
            )
            or 0
        )

    stmt = (
        select(Work)
        .join(Dynasty, Dynasty.id == Work.dynasty_id)
        .where(*conditions)
        .order_by(*_work_order(sort))
        .limit(limit)
    )
    if page is not None:
        stmt = stmt.offset((page - 1) * limit)

    items = _work_summaries(session, session.execute(stmt).scalars().all())
    if page is not None:
        return WorkPage(items=items, total=total or 0, page=page, limit=limit)
    return items


@app.get("/api/works/{work_id}", response_model=WorkDetail)
def get_work(work_id: str, session: Session = Depends(get_session)):
    """作品详情：背景、署名、考证、传世实物、文献来源。"""
    work = session.get(Work, work_id)
    if not work:
        raise HTTPException(status_code=404, detail=f"work {work_id} not found")
    return _work_detail(session, work)


@app.get("/api/objects", response_model=list[ObjectSummary])
def list_objects(
    work_id: Optional[str] = None,
    object_type: Optional[str] = None,
    place_id: Optional[str] = None,
    survival: Optional[str] = None,
    q: Optional[str] = Query(None, max_length=SEARCH_QUERY_MAX_LENGTH),
    session: Session = Depends(get_session),
):
    """实物检索：支持按作品、类型、馆藏地、存世状态筛选。

    每条结果附带关联的馆藏地点摘要（collection_place）。
    """
    stmt = select(DbObject).order_by(DbObject.work_id, DbObject.id)
    if work_id:
        stmt = stmt.where(DbObject.work_id == work_id)
    if object_type:
        stmt = stmt.where(DbObject.object_type == object_type)
    if place_id:
        stmt = stmt.where(DbObject.collection_place_id == place_id)
    if survival:
        stmt = stmt.where(DbObject.survival_status == survival)
    if q:
        stmt = stmt.where(_search_filter(DbObject.title_zh, DbObject.title_en, q))
    rows = session.execute(stmt).scalars().all()
    if not rows:
        return []
    place_ids = sorted({o.collection_place_id for o in rows if o.collection_place_id})
    places = (
        {
            place.id: place
            for place in session.execute(
                select(Place).where(Place.id.in_(place_ids))
            )
            .scalars()
            .all()
        }
        if place_ids
        else {}
    )
    object_counts = _object_counts(session, place_ids)
    out = []
    for o in rows:
        summary = ObjectSummary.model_validate(o)
        # 关联馆藏地点摘要：与 /api/places 同源同值，一次查询批量取回避免 N+1。
        summary.collection_place = None
        place = places.get(o.collection_place_id) if o.collection_place_id else None
        if place:
            summary.collection_place = _place_summary(session, place, object_counts)
        out.append(summary)
    return out


@app.get("/api/objects/{object_id}", response_model=ObjectDetail)
def get_object(object_id: str, session: Session = Depends(get_session)):
    """实物详情：馆藏、尺寸、流传时间线、关联、图像、考证、来源。"""
    obj = session.get(DbObject, object_id)
    if not obj:
        raise HTTPException(status_code=404, detail=f"object {object_id} not found")
    return _object_detail(session, obj)


@app.get("/api/regions", response_model=RegionOptions)
def get_regions(session: Session = Depends(get_session)):
    """已收录省市级联选项（T14 §3）。

    完全从 places 表派生：provinces 为非空省份去重排序；cities 以省名为键，
    值是该省非空城市去重排序。city 数据未补齐时 cities 为 {}，接口仍返回 200。
    """
    province_rows = (
        session.execute(
            select(Place.province)
            .where(Place.province.is_not(None))
            .distinct()
        )
        .scalars()
        .all()
    )
    provinces = sorted({p for p in province_rows if p})

    city_rows = session.execute(
        select(Place.province, Place.city)
        .where(Place.province.is_not(None), Place.city.is_not(None))
        .distinct()
    ).all()
    grouped: dict[str, set[str]] = {}
    for province, city in city_rows:
        if province and city:
            grouped.setdefault(province, set()).add(city)
    cities = {province: sorted(grouped[province]) for province in sorted(grouped)}

    return RegionOptions(provinces=provinces, cities=cities)


def _validate_bounds(
    west: Optional[float],
    south: Optional[float],
    east: Optional[float],
    north: Optional[float],
) -> tuple[float, float, float, float] | None:
    """校验地图矩形（T14 §9.3）：全有或全无、经纬度范围、西南/东北顺序。"""
    values = (west, south, east, north)
    if all(value is None for value in values):
        return None
    if any(value is None for value in values):
        raise HTTPException(
            status_code=400,
            detail="bounds require all of west, south, east and north",
        )
    assert west is not None and south is not None and east is not None and north is not None
    if not (-180 <= west <= 180 and -180 <= east <= 180):
        raise HTTPException(status_code=400, detail="longitude must be within [-180, 180]")
    if not (-90 <= south <= 90 and -90 <= north <= 90):
        raise HTTPException(status_code=400, detail="latitude must be within [-90, 90]")
    if west > east or south > north:
        raise HTTPException(
            status_code=400,
            detail="bounds require west <= east and south <= north",
        )
    return west, south, east, north


@app.get("/api/places", response_model=list[PlaceSummary])
def list_places(
    province: Optional[str] = None,
    city: Optional[str] = None,
    kind: Optional[str] = None,
    q: Optional[str] = Query(None, max_length=SEARCH_QUERY_MAX_LENGTH),
    west: Optional[float] = None,
    south: Optional[float] = None,
    east: Optional[float] = None,
    north: Optional[float] = None,
    session: Session = Depends(get_session),
):
    """地点列表：支持省/市/类型/关键词与矩形范围；条件按 AND 组合。"""
    stmt = select(Place).order_by(Place.province, Place.name_zh)
    if province:
        stmt = stmt.where(Place.province == province)
    if city:
        stmt = stmt.where(Place.city == city)
    if kind:
        stmt = stmt.where(Place.kind == kind)
    if q:
        stmt = stmt.where(_search_filter(Place.name_zh, Place.name_en, q))
    bounds = _validate_bounds(west, south, east, north)
    if bounds:
        west_bound, south_bound, east_bound, north_bound = bounds
        stmt = stmt.where(
            Place.longitude.is_not(None),
            Place.latitude.is_not(None),
            Place.longitude >= west_bound,
            Place.longitude <= east_bound,
            Place.latitude >= south_bound,
            Place.latitude <= north_bound,
        )
    places = session.execute(stmt).scalars().all()
    if not places:
        return []
    object_counts = _object_counts(session, [place.id for place in places])
    return [_place_summary(session, place, object_counts) for place in places]


@app.get("/api/places/{place_id}", response_model=PlaceDetail)
def get_place(place_id: str, session: Session = Depends(get_session)):
    """地点详情：馆藏实物列表、坐标元数据、文献来源。"""
    place = session.get(Place, place_id)
    if not place:
        raise HTTPException(status_code=404, detail=f"place {place_id} not found")
    return _place_detail(session, place)


@app.get("/api/places/{place_id}/objects", response_model=list[ObjectSummary])
def get_place_objects(place_id: str, session: Session = Depends(get_session)):
    """某地点的馆藏实物列表（按中文标题排序）。"""
    if not session.get(Place, place_id):
        raise HTTPException(status_code=404, detail=f"place {place_id} not found")
    rows = _objects_at_place(session, place_id)
    return [
        ObjectSummary.model_validate(o) for o in rows
    ]


@app.get("/api/sources/{source_id}", response_model=SourceSchema)
def get_source(source_id: str, session: Session = Depends(get_session)):
    """文献来源详情：标题、URL、访问日期等元数据。"""
    src = session.get(Source, source_id)
    if not src:
        raise HTTPException(status_code=404, detail=f"source {source_id} not found")
    return src


@app.get("/api/person-relations", response_model=list[PersonRelationSchema])
def list_person_relations(session: Session = Depends(get_session)):
    """仅展示带有关系级出处的记录，保留方向、关系类型与校对状态。"""
    rows = session.scalars(
        select(PersonRelation).order_by(
            PersonRelation.from_id, PersonRelation.to_id, PersonRelation.type
        )
    )
    # 与语料导入器约定一致。自增主键随重建而变，不能用于查找引文。
    relations = {f"{row.from_id}->{row.to_id}:{row.type}": row for row in rows}
    sources = _sources_map(session, "relation", list(relations))
    return [
        PersonRelationSchema(
            from_id=row.from_id, to_id=row.to_id, type=row.type,
            label_zh=row.label_zh, label_en=row.label_en,
            state=row.state, sources=sources[key],
        )
        for key, row in relations.items() if key in sources
    ]


@app.get("/api/people", response_model=list[PersonSummary] | PersonPage)
def list_people(
    q: Optional[str] = Query(None, max_length=SEARCH_QUERY_MAX_LENGTH),
    dynasty: Optional[str] = None,
    scope: Literal["all", "calligrapher"] = "all",
    page: Optional[int] = Query(None, ge=1),
    limit: Optional[int] = Query(None, ge=1, le=500),
    session: Session = Depends(get_session),
):
    """人物列表（T16 §3）：姓名/朝代/书家范围筛选，可选分页。

    - 不传 page：返回裸数组，旧客户端零改动；显式传 limit 时按 limit 截断。
    - 传 page：返回 {items,total,page,limit} 信封，默认每页 100。
    - scope=all 保留全部人物（含 related/none）；scope=calligrapher 只收窄
      到至少一条显式书写者署名的人物，争议署名仍保留。
    """
    conditions = []
    if q:
        conditions.append(_person_search_filter(q))
    if dynasty:
        conditions.append(Person.dynasty_id == dynasty)
    if scope == "calligrapher":
        conditions.append(_person_scope_condition())

    # page 与显式 limit 决定截断；两者都不传时保持旧行为（返回全部匹配人物）。
    effective_limit = limit if limit is not None else (100 if page is not None else None)

    total: int | None = None
    if page is not None:
        total = int(
            session.scalar(
                select(func.count(Person.id))
                .select_from(Person)
                .outerjoin(Dynasty, Dynasty.id == Person.dynasty_id)
                .where(*conditions)
            )
            or 0
        )

    stmt = (
        select(Person)
        .outerjoin(Dynasty, Dynasty.id == Person.dynasty_id)
        .where(*conditions)
        .order_by(*_person_order())
    )
    if effective_limit is not None:
        stmt = stmt.limit(effective_limit)
    if page is not None:
        stmt = stmt.offset((page - 1) * (effective_limit or 100))

    items = _person_summaries(session, session.execute(stmt).scalars().all())
    if page is not None:
        return PersonPage(
            items=items, total=total or 0, page=page, limit=effective_limit or 100
        )
    return items


@app.get("/api/people/{person_id}", response_model=PersonDetail)
def get_person(person_id: str, session: Session = Depends(get_session)):
    """人物详情（T16 §5）：署名作品/实物、角色、确定度与人物级来源。"""
    person = session.get(Person, person_id)
    if not person:
        raise HTTPException(status_code=404, detail=f"person {person_id} not found")
    return _person_detail(session, person)


# ================================================================ 笔记公开查询
# T17 §3.2：列表、详情、stats 必须共用同一公开谓词，禁止各自复制过滤条件。


def _note_public_condition():
    """单一公开谓词：显式公开 + 已校对 + 有真实日期且不晚于今天。"""
    return and_(
        Note.visibility == "public",
        Note.state == "reviewed",
        Note.published_at.is_not(None),
        Note.published_at <= func.current_date(),
    )


@app.get("/api/notes", response_model=NotePage)
def list_notes(
    q: Optional[str] = Query(None, max_length=SEARCH_QUERY_MAX_LENGTH),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    session: Session = Depends(get_session),
):
    """公开笔记目录（T17 §4.1）：按真实发布日期倒序，只搜标题。

    响应始终为分页信封，且不包含正文、visibility、state、order、category、
    period 或关联 ID；未公开记录不会进入 total。
    """
    conditions = [_note_public_condition()]
    if q:
        # 只匹配标题；正文命中不产生结果，避免存在性侧信道。
        conditions.append(_search_filter(Note.title_zh, Note.title_en, q))

    total = int(
        session.scalar(select(func.count(Note.id)).where(*conditions)) or 0
    )
    rows = (
        session.execute(
            select(Note)
            .where(*conditions)
            .order_by(Note.published_at.desc(), Note.id.asc())
            .limit(limit)
            .offset((page - 1) * limit)
        )
        .scalars()
        .all()
    )
    items = [NoteSummary.model_validate(note) for note in rows]
    return NotePage(items=items, total=total, page=page, limit=limit)


@app.get("/api/notes/{note_id}", response_model=NoteDetail)
def get_note(note_id: str, session: Session = Depends(get_session)):
    """公开笔记详情（T17 §4.2）：复用列表的公开谓词。

    私有、草稿、无日期、未来日期与不存在的 ID 统一返回 404，
    不泄露标题、日期、正文或“存在但未公开”的差异。
    """
    note = (
        session.execute(
            select(Note)
            .where(Note.id == note_id, _note_public_condition())
            .limit(1)
        )
        .scalars()
        .first()
    )
    if note is None:
        raise HTTPException(status_code=404, detail="note not found")
    return NoteDetail.model_validate(note)


def _table_count(model) -> ScalarSelect:
    """`SELECT count(*) FROM <table>`，作为 stats 语句里的标量子查询。"""
    return select(func.count()).select_from(model.__table__).scalar_subquery()


@app.get("/api/stats", response_model=Stats)
def stats(session: Session = Depends(get_session)):
    """统计端点：各表的记录总数，用于首页展示。

    notes 只统计满足公开谓词的记录，不得暴露私有笔记行数（T17 §4.3）。
    """
    # 八个计数在同一条语句里作为标量子查询返回，一次往返取齐。
    public_notes = (
        select(func.count(Note.id)).where(_note_public_condition()).scalar_subquery()
    )
    row = session.execute(
        select(
            _table_count(Work).label("works"),
            _table_count(DbObject).label("objects"),
            _table_count(Place).label("places"),
            _table_count(Source).label("sources"),
            _table_count(Person).label("people"),
            _table_count(ProvenanceEvent).label("events"),
            public_notes.label("notes"),
            _table_count(Media).label("media"),
        )
    ).one()
    return Stats(
        works=int(row.works),
        objects=int(row.objects),
        places=int(row.places),
        sources=int(row.sources),
        people=int(row.people),
        events=int(row.events),
        notes=int(row.notes),
        media=int(row.media),
    )


# Optional single-process deployment: when FRONTEND_DIST points at a built
# frontend directory, serve it at / (API routes above take precedence).
if settings.frontend_dist:
    from pathlib import Path

    from fastapi.staticfiles import StaticFiles

    _dist = Path(settings.frontend_dist)
    if _dist.is_dir():
        app.mount("/", StaticFiles(directory=_dist, html=True), name="frontend")
