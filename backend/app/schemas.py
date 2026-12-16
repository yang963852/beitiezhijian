"""Pydantic 响应模型：API 返回给前端的稳定数据结构。

设计要点：
- 内部列名不泄漏：前端只看到这些模型定义的字段，而非数据库原始列名。
- from_attributes=True：允许从 ORM 对象直接验证（model_validate），
  无需手动逐字段赋值。
- 双语文本字段保留 _zh / _en 后缀，前端根据当前语言选择展示。
"""

from __future__ import annotations

import logging
from datetime import date
from typing import Literal, Optional

from pydantic import (
    BaseModel,
    ConfigDict,
    ValidationError,
    field_validator,
    model_validator,
)

from .chronology import SAFE_YEAR_LIMIT

logger = logging.getLogger("beitiezhijian.chronology")


class Omittable(BaseModel):
    """所有响应模型的基类。

    from_attributes=True 使 Pydantic 可以直接从 ORM 对象读取属性，
    免去手动构造 dict 的样板代码。
    """
    model_config = ConfigDict(from_attributes=True)


# ================================================================ 朝代
class Dynasty(Omittable):
    """朝代响应模型。"""
    id: str
    zh: str
    en: str
    start_year: int
    end_year: Optional[int] = None
    sort_order: int


class SourceRefList(BaseModel):
    """source_refs 中间表的轻量模型：只保留指向的文献 ID。"""

    model_config = ConfigDict(from_attributes=True)
    source_id: str


# ================================================================ 文献来源
class Source(Omittable):
    """文献来源响应模型。"""
    id: str
    kind: str
    title: str
    publisher: Optional[str] = None
    url: Optional[str] = None
    publication_date: Optional[str] = None
    accessed_at: date
    locator: Optional[str] = None
    note: Optional[str] = None


# ================================================================ 署名归属
class Attribution(Omittable):
    """署名归属响应模型。"""
    role: str
    name_zh: str
    name_en: Optional[str] = None
    person_id: Optional[str] = None
    certainty: str
    note_zh: Optional[str] = None
    note_en: Optional[str] = None


# ================================================================ 考证主张
class Claim(Omittable):
    """考证主张响应模型，附带文献来源列表。"""
    id: str
    kind: str
    predicate: str
    value: str
    voice: Optional[str] = None
    person_id: Optional[str] = None
    stance: str
    certainty: str
    locator: str
    note_zh: Optional[str] = None
    note_en: Optional[str] = None
    sources: list[Source] = []


# ================================================================ 流传事件
class ProvenanceEvent(Omittable):
    """流传事件响应模型，附带文献来源列表。"""
    id: str
    type: str
    date: dict
    place_id: Optional[str] = None
    place_wording: Optional[str] = None
    short_label: Optional[str] = None
    summary_zh: Optional[str] = None
    summary_en: Optional[str] = None
    certainty: str
    sources: list[Source] = []


# ================================================================ 实物关系
class ObjectRelationship(Omittable):
    """实物关系响应模型（本实物指向其它实物）。"""
    type: str
    to_object_id: str
    note_en: Optional[str] = None


class IncomingObjectRelationship(Omittable):
    """指向本实物的实物关系（T73）：from_object_id 是关系的另一端。

    与 ObjectRelationship 的方向相反。拓本指向原石的关系（如 rubbing-of）
    只挂在拓本一侧；原石一侧通过本模型看到“哪些实物指向自己”。
    """
    type: str
    from_object_id: str
    note_en: Optional[str] = None


# ================================================================ 图像媒体
class Media(Omittable):
    """图像媒体响应模型。"""
    id: str
    asset_path_or_url: str
    width: Optional[int] = None
    height: Optional[int] = None
    creator: Optional[str] = None
    license: Optional[str] = None
    credit: Optional[str] = None
    rights_evidence: Optional[str] = None
    acquired_at: Optional[str] = None


# ================================================================ 地点
class PlaceSummary(Omittable):
    """地点摘要（列表项）：用于地图标记和列表浏览。"""
    id: str
    name_zh: str
    name_en: Optional[str] = None
    kind: str
    province: Optional[str] = None
    city: Optional[str] = None
    longitude: Optional[float] = None
    latitude: Optional[float] = None
    object_count: int = 0
    coords_state: Literal["institution", "secondary", "unknown"] = "unknown"


# ================================================================ 作品
class ChronologyBlock(BaseModel):
    """作品创作年代的规范化投影（T15 §4.1）。

    由 composition_date 派生，不是数据库列；composition_date 仍是唯一
    事实源。certain/approximate 时 start_year == end_year；range 的
    start_year/end_year 可为 null 表示该侧无界；dynasty/unknown 两者均为 null。
    """

    kind: Literal["certain", "approximate", "range", "dynasty", "unknown"] = "unknown"
    start_year: Optional[int] = None
    end_year: Optional[int] = None


class WorkSummary(Omittable):
    """作品摘要（列表项）：含实物统计与馆藏地点集合。

    collections 为全作品口径（T13 §3.2）：按 place 筛选时也不收窄，
    统计与地点集合始终是作品自身的真值。集合按 place.id 排序，包含
    全部非空 collection_place_id（含 last-known 等历史著录地点），
    因此 UI 必须结合 ObjectSummary.collection_kind 判断“现藏”语义；
    PlaceSummary.object_count 是该地点的全量实物数，不是本作品在该地的件数。
    """
    id: str
    title_zh: str
    title_en: Optional[str] = None
    study_category: str
    dynasty_id: str
    dynasty_qualifier: Optional[str] = None
    composition_date: dict
    chronology: ChronologyBlock = ChronologyBlock()
    script: Optional[str] = None
    object_count: int = 0
    surviving_object_count: int = 0
    collections: list[PlaceSummary] = []

    @field_validator("composition_date", mode="before")
    @classmethod
    def _normalize_composition_date(cls, value: object) -> dict:
        """T15 §8：composition_date 缺失/非对象时归一为空块，不 500。

        原始 JSON 若不是对象，无法作为年代事实源使用；响应返回空对象，
        由 chronology 派生为 unknown，作品仍在普通列表与详情中可访问。
        """
        if isinstance(value, dict):
            return value
        logger.warning(
            "composition_date is not an object (%s); normalised to an empty block",
            type(value).__name__,
        )
        return {}


class WorkDetail(WorkSummary):
    """作品详情：继承 WorkSummary，增加背景、署名、考证、来源等。"""
    aliases: list[str] = []
    background_zh: Optional[str] = None
    background_en: Optional[str] = None
    guide_zh: Optional[str] = None
    guide_en: Optional[str] = None
    review_state: str
    review_note_zh: Optional[str] = None
    review_note_en: Optional[str] = None
    notes_zh: list[str] = []
    notes_en: list[str] = []
    attributions: list[Attribution] = []
    claims: list[Claim] = []
    sources: list[Source] = []


class WorkPage(BaseModel):
    """作品分页信封（T13 §4.1）：仅在请求带 page 参数时返回。

    不传 page 时列表端点保持裸数组，兼容既有客户端。
    """
    items: list[WorkSummary] = []
    total: int
    page: int
    limit: int


# ================================================================ 实物
class ObjectSummary(Omittable):
    """实物摘要（列表项）。"""
    id: str
    work_id: str
    object_type: str
    title_zh: str
    title_en: Optional[str] = None
    production_date: dict
    catalog_number: Optional[str] = None
    survival_status: str
    collection_kind: str
    collection_place: Optional[PlaceSummary] = None


class ObjectDetail(ObjectSummary):
    """实物详情：继承 ObjectSummary，增加流传、关联、图像、考证、来源等。"""
    dimensions_raw: Optional[str] = None
    dimensions_note: Optional[str] = None
    collection_note_zh: Optional[str] = None
    collection_note_en: Optional[str] = None
    provenance_events: list[ProvenanceEvent] = []
    relationships: list[ObjectRelationship] = []
    # 增量字段（T73）：其它实物指向本实物的关系；旧客户端可忽略。
    incoming_relationships: list[IncomingObjectRelationship] = []
    media: list[Media] = []
    claims: list[Claim] = []
    review_state: str
    notes_zh: list[str] = []
    notes_en: list[str] = []
    sources: list[Source] = []


class RegionOptions(BaseModel):
    """已收录地点的省市选项（T14 §3）：从地点数据派生，不是行政区划全集。"""

    provinces: list[str] = []
    cities: dict[str, list[str]] = {}


class PlaceDetail(PlaceSummary):
    """地点详情：继承 PlaceSummary，增加馆藏实物列表和文献来源。"""
    historical_name: Optional[str] = None
    coordinate_meta: Optional[dict] = None
    notes_zh: list[str] = []
    notes_en: list[str] = []
    object_count: int = 0
    objects: list[ObjectSummary] = []
    sources: list[Source] = []


# ================================================================ 人物
class LifeDateEstimate(BaseModel):
    """单侧生卒年估计（T58）。

    kind 与作品 composition_date 的 certainty 语义对齐，但作为人物字段单独
    校验：certain/approximate 必须有 year；range 至少一端且不倒置；unknown
    不携带年份。0 与超出 JavaScript 安全整数范围的值均无效。
    """

    model_config = ConfigDict(extra="forbid")

    kind: Literal["certain", "approximate", "range", "unknown"] = "unknown"
    year: Optional[int] = None
    end_year: Optional[int] = None
    raw: Optional[str] = None
    note_zh: Optional[str] = None
    note_en: Optional[str] = None

    @field_validator("year", "end_year", mode="before")
    @classmethod
    def _validate_year_value(cls, value: object) -> Optional[int]:
        if value is None:
            return None
        if isinstance(value, bool) or not isinstance(value, int):
            raise ValueError("life year must be a non-zero integer")
        if value == 0 or abs(value) > SAFE_YEAR_LIMIT:
            raise ValueError("life year is outside the safe integer range")
        return value

    @model_validator(mode="after")
    def _validate_kind_fields(self) -> "LifeDateEstimate":
        if self.kind in ("certain", "approximate"):
            if self.year is None:
                raise ValueError(f"{self.kind} life date requires year")
            if self.end_year is not None:
                raise ValueError(f"{self.kind} life date must not carry end_year")
        elif self.kind == "range":
            if self.year is None and self.end_year is None:
                raise ValueError("range life date requires year or end_year")
            if (
                self.year is not None
                and self.end_year is not None
                and self.year > self.end_year
            ):
                raise ValueError("range life date must not be inverted")
        elif self.year is not None or self.end_year is not None:
            raise ValueError("unknown life date must not carry year values")
        return self


class PersonLifeDates(BaseModel):
    """人物生卒信息（T58）：仅在有来源依据时填写，缺省保持 NULL。"""

    model_config = ConfigDict(extra="forbid")

    birth: Optional[LifeDateEstimate] = None
    death: Optional[LifeDateEstimate] = None

    @model_validator(mode="after")
    def _validate_order(self) -> "PersonLifeDates":
        if self.birth is None or self.death is None:
            return self
        # 只有“最早可能的生年 > 最晚可能的卒年”才是确定矛盾。
        # 单侧区间（如“生于 1015 年前”“卒于 1000 年后”）另一端未知，
        # 不能拿确定端当边界，否则会误杀合法数据。
        birth_earliest = _earliest_life_year(self.birth)
        death_latest = _latest_life_year(self.death)
        if (
            birth_earliest is not None
            and death_latest is not None
            and birth_earliest > death_latest
        ):
            raise ValueError("birth date must not be after death date")
        return self


def _earliest_life_year(estimate: LifeDateEstimate) -> Optional[int]:
    """生年最早可能值：确年/约年取 year；区间取起点，开区间返回 None。"""
    if estimate.kind in ("certain", "approximate"):
        return estimate.year
    if estimate.kind == "range":
        return estimate.year
    return None


def _latest_life_year(estimate: LifeDateEstimate) -> Optional[int]:
    """卒年最晚可能值：确年/约年取 year；区间取终点，开区间返回 None。"""
    if estimate.kind in ("certain", "approximate"):
        return estimate.year
    if estimate.kind == "range":
        return estimate.end_year
    return None


class WorkPreview(BaseModel):
    """人物卡片上的作品预览（T16 §4.1）。

    只表示“该人物在这件作品上有署名”，不是代表作，也不按作品价值排序。
    """

    id: str
    title_zh: str
    title_en: Optional[str] = None
    role: str
    certainty: str


class AttributionRef(BaseModel):
    """人物详情中单条署名的展示引用（T16 §5.2）。

    只保留展示所需字段；人物 ID 由所在链接隐含，不重复返回。
    """

    role: str
    certainty: str
    name_zh: str
    name_en: Optional[str] = None
    note_zh: Optional[str] = None
    note_en: Optional[str] = None


class PersonWorkLink(BaseModel):
    """人物—作品关联：同一作品的多条署名合并在一处（T16 §5.2–§5.4）。"""

    work: WorkSummary
    attributions: list[AttributionRef] = []
    primary_attribution: bool = False


class PersonObjectLink(BaseModel):
    """人物—实物关联：同一实物的多条署名合并在一处（T16 §5.2–§5.4）。"""

    object: ObjectSummary
    attributions: list[AttributionRef] = []
    primary_attribution: bool = False


class PersonRelation(Omittable):
    """书家星图的有向关系，来源只取这条关系本身的引文。"""
    from_id: str
    to_id: str
    type: str
    label_zh: Optional[str] = None
    label_en: Optional[str] = None
    state: Literal["draft", "reviewed"]
    sources: list[Source]


class PersonSummary(Omittable):
    """人物摘要（列表项）。

    calligrapher_state 等派生字段有安全默认值，旧客户端可忽略（T16 §4.1）。
    """

    id: str
    title_zh: str
    title_en: Optional[str] = None
    aliases: list[str] = []
    dynasty_id: Optional[str] = None
    state: str
    calligrapher_state: Literal[
        "documented", "approximate", "disputed", "related", "none"
    ] = "none"
    roles: list[str] = []
    attributed_work_count: int = 0
    attributed_object_count: int = 0
    works_preview: list[WorkPreview] = []


class PersonPage(BaseModel):
    """人物分页信封（T16 §3.2）：仅在请求带 page 参数时返回。"""

    items: list[PersonSummary] = []
    total: int
    page: int
    limit: int


class PersonDetail(PersonSummary):
    """人物详情：继承 PersonSummary，增加简介、署名作品/实物与来源。"""

    zh: Optional[str] = None
    en: Optional[str] = None
    life_dates: Optional[PersonLifeDates] = None
    # 兼容保留：所有关联作品/实物（含争议与其它角色），T60 迁移后再评估删除。
    works: list[WorkSummary] = []
    objects: list[ObjectSummary] = []
    sources: list[Source] = []
    work_links: list[PersonWorkLink] = []
    object_links: list[PersonObjectLink] = []

    @field_validator("life_dates", mode="before")
    @classmethod
    def _normalize_life_dates(cls, value: object) -> object:
        """无效 JSON 无法作为生卒事实源，归一为 NULL，人物仍可访问。

        既覆盖非对象（数组/字符串/数字），也覆盖字段缺失、倒置区间或
        未识别 key 的对象；坏数据记录日志但不让详情接口 500。
        """
        if value is None:
            return None
        if not isinstance(value, dict):
            logger.warning(
                "life_dates is not an object (%s); normalised to NULL",
                type(value).__name__,
            )
            return None
        try:
            PersonLifeDates.model_validate(value)
        except ValidationError:
            logger.warning("life_dates failed validation; normalised to NULL")
            return None
        return value


# ================================================================ 笔记
class NoteSummary(Omittable):
    """公开笔记摘要（T17 §4.1）：不返回正文、校对/公开状态或内部排序号。"""

    id: str
    title_zh: str
    title_en: Optional[str] = None
    published_at: date
    summary_zh: Optional[str] = None
    summary_en: Optional[str] = None


class NotePage(BaseModel):
    """公开笔记分页信封（T17 §4.1）：新端点始终返回信封。"""

    items: list[NoteSummary] = []
    total: int
    page: int
    limit: int


class NoteDetail(Omittable):
    """公开笔记详情（T17 §4.2）：只含标题、日期与双语 Markdown 源文本。

    不返回摘要、校对/公开状态、内部排序号、分类、时期或关联 ID；
    zh/en 为 Markdown 源文本，允许为 null（由前端区分缺译与暂无正文）。
    """

    id: str
    title_zh: str
    title_en: Optional[str] = None
    published_at: date
    zh: Optional[str] = None
    en: Optional[str] = None


# ================================================================ 统计
class Stats(BaseModel):
    """统计响应模型：各表记录总数。"""
    works: int
    objects: int
    places: int
    sources: int
    people: int
    events: int
    notes: int
    media: int
