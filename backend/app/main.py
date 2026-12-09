"""FastAPI 应用：碑帖之间知识库的只读 REST API。

应用范围（访碑）：
  - 地图标记（带坐标的地点及其馆藏实物）
  - 地点浏览与检索
  - 碑帖作品检索与详情
  - 实物详情（馆藏、流传、考证、来源）
  - 文献来源查询
  - 人物浏览

其余数据（笔记、人物关系等）已存入数据库但暂不暴露端点（YAGNI 原则）。
所有端点均为 GET，只读操作，无需认证。
"""

from __future__ import annotations

import logging
from typing import Optional

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from .config import settings
from .db import get_session
from .models import (
    Attribution,
    Claim,
    Dynasty,
    Media,
    Object as DbObject,
    ObjectRelationship,
    Person,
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
    Claim as ClaimSchema,
)
from .schemas import (
    Dynasty as DynastySchema,
)
from .schemas import (
    Media as MediaSchema,
)
from .schemas import (
    ObjectDetail,
    ObjectRelationship as RelSchema,
    ObjectSummary,
    PersonDetail,
    PersonSummary,
    PlaceDetail,
    PlaceSummary,
    ProvenanceEvent as EventSchema,
    RegionOptions,
    Source as SourceSchema,
    Stats,
    WorkDetail,
    WorkSummary,
)

# 日志配置：INFO 级别，格式为 "时间 级别 消息"
logger = logging.getLogger("beitiezhijian")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

# 创建 FastAPI 应用实例，API 文档挂在 /api/docs（Swagger UI）
app = FastAPI(title="碑帖之间 API", version="1.0.0", docs_url="/api/docs")

# CORS 中间件：允许所有来源的 GET 请求（仅开发环境使用）。
# 生产环境由 Nginx 同源代理，不需要 CORS。
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # dev only; Nginx same-origin in production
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


def _object_counts(session: Session) -> dict[str, int]:
    """一次 GROUP BY 统计每地现藏实物数（T14 §9.4），禁止逐地点 count。"""
    rows = session.execute(
        select(DbObject.collection_place_id, func.count(DbObject.id))
        .where(DbObject.collection_place_id.is_not(None))
        .group_by(DbObject.collection_place_id)
    ).all()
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


def _work_summary(session: Session, work: Work) -> WorkSummary:
    """构建作品摘要：统计关联的实物总数与存世数。

    存世数 = survival_status == 'surviving' 的实物数量。
    """
    summary = WorkSummary.model_validate(work)
    surviving = session.scalar(
        select(func.count())
        .select_from(DbObject)
        .where(
            DbObject.work_id == work.id,
            DbObject.survival_status == "surviving",
        )
    )
    total = session.scalar(
        select(func.count()).select_from(DbObject).where(DbObject.work_id == work.id)
    )
    summary.object_count = int(total or 0)
    summary.surviving_object_count = int(surviving or 0)
    return summary


def _work_detail(session: Session, work: Work) -> WorkDetail:
    """构建作品详情：包含署名归属、考证主张、文献来源。"""
    summary = _work_summary(session, work)
    detail = WorkDetail.model_validate(work)
    detail.object_count = summary.object_count
    detail.surviving_object_count = summary.surviving_object_count
    detail.attributions = [
        AttributionSchema.model_validate(a) for a in _attributions(session, "work", work.id)
    ]
    detail.claims = [
        ClaimSchema.model_validate(c) for c in _claims(session, "work", work.id)
    ]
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


def _object_detail(session: Session, obj: DbObject) -> ObjectDetail:
    """构建实物详情：馆藏地点、流传事件、关联实物、图像、考证、来源。"""
    detail = ObjectDetail.model_validate(obj)
    # 关联馆藏地点
    detail.collection_place = None
    if obj.collection_place_id:
        place = session.get(Place, obj.collection_place_id)
        if place:
            detail.collection_place = _place_summary(
                session, place, _object_counts(session)
            )
    detail.provenance_events = [
        EventSchema.model_validate(e) for e in _events(session, obj.id)
    ]
    detail.relationships = [
        RelSchema.model_validate(r) for r in _relationships(session, obj.id)
    ]
    detail.media = [MediaSchema.model_validate(m) for m in _media(session, obj.id)]
    detail.claims = [ClaimSchema.model_validate(c) for c in _claims(session, "object", obj.id)]
    detail.sources = _sources(session, "object", obj.id)
    return detail


def _events(session: Session, object_id: str) -> list[ProvenanceEvent]:
    """查询某实物的全部流传事件，按 ID 排序。"""
    rows = (
        session.execute(
            select(ProvenanceEvent)
            .where(ProvenanceEvent.object_id == object_id)
            .order_by(ProvenanceEvent.id)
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


def _search_filter(column_zh, column_en, q: str):
    """大小写不敏感的模糊搜索条件，同时匹配中文列与英文列。

    两个列都参与 OR；英文列为 NULL 时 SQL 返回 NULL，不影响另一列命中。
    """
    return or_(column_zh.ilike(f"%{q}%"), column_en.ilike(f"%{q}%"))


# ================================================================ API 端点
# 所有端点均为 GET，只读操作。通过 Depends(get_session) 自动注入数据库会话。


@app.get("/api/health")
def health() -> dict:
    """健康检查端点，用于部署后验证服务可用性。"""
    return {"status": "ok"}


@app.get("/api/dynasties", response_model=list[DynastySchema])
def list_dynasties(session: Session = Depends(get_session)):
    """朝代表：按 sort_order 排序返回全部朝代。"""
    return (
        session.execute(select(Dynasty).order_by(Dynasty.sort_order))
        .scalars()
        .all()
    )


@app.get("/api/works", response_model=list[WorkSummary])
def list_works(
    dynasty: Optional[str] = None,
    category: Optional[str] = Query(None, pattern="^(bei|tie)$"),
    q: Optional[str] = None,
    limit: int = Query(100, ge=1, le=500),
    session: Session = Depends(get_session),
):
    """作品检索：支持按朝代、类别（碑/帖）、关键词筛选。

    category 参数通过 pattern 约束只接受 'bei' 或 'tie'。
    limit 限制返回条数（1-500），用于防止一次性返回过大数据。
    """
    stmt = (
        select(Work)
        .join(Dynasty, Dynasty.id == Work.dynasty_id)
        .order_by(Dynasty.sort_order, Work.id)
    )
    if dynasty:
        stmt = stmt.where(Work.dynasty_id == dynasty)
    if category:
        stmt = stmt.where(Work.study_category == category)
    if q:
        stmt = stmt.where(_search_filter(Work.title_zh, Work.title_en, q))
    # 为每个作品构建摘要（含实物统计），再截断到 limit
    return [_work_summary(session, w) for w in session.execute(stmt).scalars().all()][:limit]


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
    q: Optional[str] = None,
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
    object_counts = _object_counts(session)
    out = []
    for o in rows:
        summary = ObjectSummary.model_validate(o)
        # 关联馆藏地点摘要：与 /api/places 同源同值，批量计数避免 N+1。
        summary.collection_place = None
        if o.collection_place_id:
            place = session.get(Place, o.collection_place_id)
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
    q: Optional[str] = None,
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
    object_counts = _object_counts(session)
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


@app.get("/api/people", response_model=list[PersonSummary])
def list_people(q: Optional[str] = None, session: Session = Depends(get_session)):
    """人物列表：书家、学者等，支持关键词搜索。"""
    stmt = select(Person).order_by(Person.title_zh)
    if q:
        stmt = stmt.where(_search_filter(Person.title_zh, Person.title_en, q))
    return session.execute(stmt).scalars().all()


@app.get("/api/people/{person_id}", response_model=PersonDetail)
def get_person(person_id: str, session: Session = Depends(get_session)):
    """人物详情：通过 attributions 表反查该人物署名的作品与实物。"""
    person = session.get(Person, person_id)
    if not person:
        raise HTTPException(status_code=404, detail=f"person {person_id} not found")
    detail = PersonDetail.model_validate(person)
    # 反查：该人物署名的作品（owner_type='work'）
    detail.works = [
        _work_summary(session, w)
        for w in session.execute(
            select(Work).join(Attribution, Attribution.work_id == Work.id).where(
                Attribution.owner_type == "work", Attribution.person_id == person_id
            )
        ).scalars().all()
    ]
    # 反查：该人物署名的实物（owner_type='object'）
    detail.objects = [
        ObjectSummary.model_validate(o)
        for o in session.execute(
            select(DbObject).join(Attribution, Attribution.object_id == DbObject.id).where(
                Attribution.owner_type == "object", Attribution.person_id == person_id
            )
        ).scalars().all()
    ]
    return detail


@app.get("/api/stats", response_model=Stats)
def stats(session: Session = Depends(get_session)):
    """统计端点：各表的记录总数，用于首页展示。"""
    def count(model):
        return int(session.scalar(select(func.count()).select_from(model.__table__)) or 0)

    return Stats(
        works=count(Work),
        objects=count(DbObject),
        places=count(Place),
        sources=count(Source),
        people=count(Person),
        events=count(ProvenanceEvent),
        notes=0,  # notes not exposed yet
        media=count(Media),
    )


# Optional single-process deployment: when FRONTEND_DIST points at a built
# frontend directory, serve it at / (API routes above take precedence).
if settings.frontend_dist:
    from pathlib import Path

    from fastapi.staticfiles import StaticFiles

    _dist = Path(settings.frontend_dist)
    if _dist.is_dir():
        app.mount("/", StaticFiles(directory=_dist, html=True), name="frontend")
