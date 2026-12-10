"""SQLAlchemy ORM 模型：碑帖之间知识库的全部表结构。

设计决策记录：

1. 主键统一使用 TEXT 而非自增整数：这些 ID 是跨系统引用的稳定标识符，
   改为自增 ID 会破坏所有交叉引用（如 source_refs 中的 entity_id）。

2. 历史日期（composition_date / production_date / events.date）使用 JSONB 存储，
   而非拆分成多层规范化表。原因：这些日期块结构高度异构
   （kind + 可选 year/month + 纪年标签 + 原始字符串 + 确定度 + 说明），
   拆成多表会让查询和迁移复杂度暴增而无实际收益。

3. 双语内容使用 ``_zh`` / ``_en`` 独立列而非 JSON blob：
   这样语言回退逻辑就是简单的 COALESCE(field_en, field_zh)，
   且两个语言字段可独立建立索引。

4. 所有文献引用集中在 source_refs 中间表，通过 entity_type + entity_id
   实现多态关联，保证 sources 表上的真实外键完整性。

5. 枚举类字段使用 CHECK 约束而非 PostgreSQL ENUM 类型：
   CHECK 约束更易演进（添加新值只需 ALTER TABLE，无需 CREATE TYPE）。

6. 各实体的 ``id`` 已是主键，唯一性由主键保证，模型不再额外声明
   ``UniqueConstraint("id")``。初始迁移里确实写了该约束，但 PostgreSQL
   会将其并入主键（等同忽略），实际 schema 只有主键；模型重复声明只会
   让 alembic autogenerate 持续报出并不存在的差异。
"""

from __future__ import annotations

from datetime import date
from typing import Optional

from sqlalchemy import (
    JSON,          # PostgreSQL JSONB 列类型
    BigInteger,    # 大整数，用于自增主键
    CheckConstraint,  # CHECK 约束，替代 ENUM 类型
    Date,          # 日期类型
    ForeignKey,    # 外键约束
    Index,         # 索引声明
    Integer,       # 整数类型
    Numeric,       # 精确数值（用于经纬度坐标）
    String,        # 定长字符串
    Text,          # 长文本
    UniqueConstraint,  # 唯一约束
    text,          # 原生 SQL 片段（T61 公开列表部分索引）
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB  # PostgreSQL 数组与 JSONB 类型
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column  # ORM 基类与声明式映射


# T74：归属类型必须与非空的那一列对应。接口按 owner_type 与对应列一起过滤，
# 两者不一致的行写得进去，却在任何详情里都查不到。迁移 t74 用同一段表达式。
OWNER_MATCHES_COLUMN_SQL = (
    "(owner_type = 'work' AND work_id IS NOT NULL AND object_id IS NULL)"
    " OR (owner_type = 'object' AND object_id IS NOT NULL AND work_id IS NULL)"
)
# T74：经纬度范围检查；两列可同时为空，由 places_coordinates_complete_check 负责。
COORDINATE_RANGE_SQL = (
    "(longitude IS NULL OR longitude BETWEEN -180 AND 180)"
    " AND (latitude IS NULL OR latitude BETWEEN -90 AND 90)"
)


class Base(DeclarativeBase):
    """所有模型的基类。SQLAlchemy 2.0 声明式风格，替代旧版 declarative_base()。"""


# ================================================================ 朝代表
# 朝代是知识体系的纵向维度，作品/人物/实物均通过 dynasty_id 关联。

class Dynasty(Base):
    """朝代表：如"秦"、"汉"、"唐"等，按 sort_order 排序展示。"""
    __tablename__ = "dynasties"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)  # 朝代 ID，如 "eastern-han"
    zh: Mapped[str] = mapped_column(Text, nullable=False)           # 中文名，如 "东汉"
    en: Mapped[str] = mapped_column(Text, nullable=False)           # 英文名，如 "Eastern Han"
    start_year: Mapped[int] = mapped_column(Integer, nullable=False)  # 起始年份（负数为公元前）
    end_year: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)  # 结束年份
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False)  # 展示顺序（越小越靠前）


# ================================================================ 作品表
# 作品是知识体系的核心实体：一件碑帖作品，如《曹全碑》、《九成宫醴泉铭》。
# 实物（objects）通过 work_id 关联到具体作品。

class Work(Base):
    """碑帖作品表：每条记录是一件碑或帖。"""
    __tablename__ = "works"
    __table_args__ = (
        # study_category: 'bei'=碑（刻石），'tie'=帖（墨迹/拓本）
        CheckConstraint(
            "study_category IN ('bei', 'tie')", name="works_study_category_check"
        ),
        # review_state: 校对状态，'draft'=草稿，'reviewed'=已校对
        CheckConstraint(
            "review_state IN ('draft', 'reviewed')", name="works_review_state_check"
        ),
        # 按朝代查询的索引
        Index("ix_works_dynasty_id", "dynasty_id"),
    )

    id: Mapped[str] = mapped_column(String(128), primary_key=True)  # 如 "cao-quan-bei"
    title_zh: Mapped[str] = mapped_column(Text, nullable=False)     # 中文标题
    title_en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # 英文标题（可选）
    aliases: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)  # 别名列表
    study_category: Mapped[str] = mapped_column(String(16), nullable=False)  # 'bei' 或 'tie'
    dynasty_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("dynasties.id"), nullable=False  # 外键 → 朝代表
    )
    dynasty_qualifier: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # 朝代修饰语，如"东汉晚期"
    composition_date: Mapped[dict] = mapped_column(JSON, nullable=False)  # 创作日期（JSONB 异构块）
    script: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # 书体，如"隶书"
    background_zh: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # 作品背景（中文）
    background_en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # 作品背景（英文）
    guide_zh: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # 导读（中文）
    guide_en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # 导读（英文）
    guide_people: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)  # 导读关联人物 ID
    guide_objects: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)  # 导读关联实物 ID
    review_state: Mapped[str] = mapped_column(String(16), nullable=False)  # 校对状态
    review_note_en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # 编辑按语（英文）
    review_note_zh: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # 编辑按语（中文）
    notes_zh: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)  # 待考笔记（中文）
    notes_en: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)  # 待考笔记（英文）


# ================================================================ 实物流水线
# 实物是作品的具体物理载体：原碑、拓本、墨迹稿本等。
# 一件作品可以有多个实物（如《曹全碑》有多件拓本），实物通过 work_id 关联。

class Object(Base):
    """实物表：每条记录是一件具体的碑帖实物（原碑/拓本/墨迹等）。"""
    __tablename__ = "objects"
    __table_args__ = (
        # object_type: 实物类型
        CheckConstraint(
            "object_type IN ('ink-manuscript', 'manuscript-copy', 'original-stele',"
            " 'cliff-inscription', 'bronze-vessel', 'recarving', 'fragment', 'rubbing')",
            name="objects_object_type_check",
        ),
        # survival_status: 存世状态
        CheckConstraint(
            "survival_status IN ('surviving', 'lost', 'unknown')",
            name="objects_survival_status_check",
        ),
        # collection_kind: 馆藏类型（当前馆藏断言）
        CheckConstraint(
            "collection_kind IN ('collection-institution', 'in-situ',"
            " 'last-known', 'unknown')",
            name="objects_collection_kind_check",
        ),
        CheckConstraint(
            "review_state IN ('draft', 'reviewed')", name="objects_review_state_check"
        ),
        Index("ix_objects_work_id", "work_id"),              # 按作品查询索引
        Index("ix_objects_collection_place", "collection_place_id"),  # 按馆藏地查询索引
        Index("ix_objects_collection_kind", "collection_kind"),
    )

    id: Mapped[str] = mapped_column(String(128), primary_key=True)  # 如 "stele-cao-quan"
    work_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("works.id"), nullable=False  # 外键 → 作品表
    )
    object_type: Mapped[str] = mapped_column(String(32), nullable=False)  # 实物类型
    title_zh: Mapped[str] = mapped_column(Text, nullable=False)       # 实物标题
    title_en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # 英文标题
    production_date: Mapped[dict] = mapped_column(JSON, nullable=False)   # 制作日期（JSONB）
    catalog_number: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # 登录号
    dimensions_raw: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # 尺寸原文
    dimensions_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # 尺寸注释
    survival_status: Mapped[str] = mapped_column(String(16), nullable=False)  # 存世状态
    # collection_kind: 当前馆藏断言类型
    collection_kind: Mapped[str] = mapped_column(String(32), nullable=False)
    collection_place_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("places.id"), nullable=True  # 外键 → 地点表（可空）
    )
    collection_source_accessed_at: Mapped[Optional[date]] = mapped_column(
        Date, nullable=True  # 馆藏信息来源访问日期
    )
    # collection_assertion_as_of: 馆藏断言日期，可能仅为年份（如 "2015"），
    # 故使用 TEXT 而非 DATE，避免伪造月份/日期。
    collection_assertion_as_of: Mapped[Optional[str]] = mapped_column(
        Text, nullable=True
    )
    collection_note_en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # 馆藏注释（英文）
    collection_note_zh: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # 馆藏注释（中文）
    review_state: Mapped[str] = mapped_column(String(16), nullable=False)  # 校对状态
    review_note_en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    review_note_zh: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    notes_zh: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)
    notes_en: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)


# ================================================================ 媒体表
# 实物附带的图像资源（拓片照片、碑面图像等）。

class Media(Base):
    """实物图像表：每条记录是一幅与实物关联的图像。"""
    __tablename__ = "media"
    # 按实物查图像是实物详情的固定路径，必须有索引（T73）。
    __table_args__ = (
        Index("ix_media_object_id", "object_id"),
    )

    id: Mapped[str] = mapped_column(String(128), primary_key=True)
    object_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("objects.id"), nullable=False  # 外键 → 实物表
    )
    asset_path_or_url: Mapped[str] = mapped_column(Text, nullable=False)  # 图片路径或 URL
    width: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)   # 图像宽度（px）
    height: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)  # 图像高度（px）
    creator: Mapped[Optional[str]] = mapped_column(Text, nullable=True)   # 摄影者/制作者
    license: Mapped[Optional[str]] = mapped_column(Text, nullable=True)   # 许可协议
    credit: Mapped[Optional[str]] = mapped_column(Text, nullable=True)    # 版权署名
    rights_evidence: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # 权利依据
    acquired_at: Mapped[Optional[str]] = mapped_column(Text, nullable=True)      # 获取日期


# ================================================================ 流传事件表
# 记录实物的历史流转事件：出土、迁移、著录、损毁等。

class ProvenanceEvent(Base):
    """流传事件表：记录实物的历史流转事件（出土、迁移、著录、损毁等）。"""
    __tablename__ = "provenance_events"
    __table_args__ = (
        CheckConstraint(
            "certainty IN ('documented', 'approximate', 'disputed', 'unknown')",
            name="events_certainty_check",
        ),
        Index("ix_events_object_id", "object_id"),  # 按实物查询索引
        Index("ix_events_place_id", "place_id"),    # 按地点查询索引
    )

    id: Mapped[str] = mapped_column(String(128), primary_key=True)
    object_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("objects.id"), nullable=False  # 外键 → 实物表
    )
    type: Mapped[str] = mapped_column(String(64), nullable=False)       # 事件类型，如"出土"
    date: Mapped[dict] = mapped_column(JSON, nullable=False)           # 事件日期（JSONB 异构块）
    place_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("places.id"), nullable=True  # 地点外键（可空）
    )
    place_wording: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # 地点原文描述
    reference_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # 文献参考注释
    short_label: Mapped[Optional[str]] = mapped_column(Text, nullable=True)     # 短标签，如"1925年出土"
    summary_en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)     # 事件摘要（英文）
    summary_zh: Mapped[Optional[str]] = mapped_column(Text, nullable=True)    # 事件摘要（中文）
    certainty: Mapped[str] = mapped_column(String(16), nullable=False)         # 确定度


# ================================================================ 实物关系表
# 实物之间的关联：拓本之于原碑、重刻之于原碑、残石之于完整碑等。

class ObjectRelationship(Base):
    """实物关系表：记录实物之间的关联（拓本之于原碑、重刻之于原碑等）。"""

    __tablename__ = "object_relationships"
    __table_args__ = (
        # 三元组唯一约束：同一对实物 + 同一类型只允许一条记录
        UniqueConstraint("from_object_id", "to_object_id", "type", name="uq_rel_triple"),
        Index("ix_object_rel_from", "from_object_id"),  # 出发实物索引
        Index("ix_object_rel_to", "to_object_id"),      # 目标实物索引
    )

    # 自增整数主键（关系表无需外部引用，用整数即可）
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    from_object_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("objects.id"), nullable=False  # 出发实物
    )
    to_object_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("objects.id"), nullable=False  # 目标实物
    )
    type: Mapped[str] = mapped_column(String(64), nullable=False)      # 关系类型，如"rubbing-of"
    note_en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # 关系注释（英文）


# ================================================================ 地点表
# 收藏地点：博物馆、碑林、历史遗址等。地图标记的坐标数据来源。

class Place(Base):
    """收藏地点表：博物馆、碑林、历史遗址等，地图标记的数据来源。"""
    __tablename__ = "places"
    __table_args__ = (
        CheckConstraint(
            "kind IN ('institution', 'historical-site', 'district', 'city', 'region')",
            name="places_kind_check",
        ),
        # 坐标完整性约束：要么全有（经度+纬度+元数据），要么全无，不允许半存在
        CheckConstraint(
            "(longitude IS NULL AND latitude IS NULL)"
            " OR (longitude IS NOT NULL AND latitude IS NOT NULL"
            " AND coordinate_meta IS NOT NULL)",
            name="places_coordinates_complete_check",
        ),
        CheckConstraint(COORDINATE_RANGE_SQL, name="places_coordinate_range_check"),
        Index("ix_places_province", "province"),  # 按省份查询索引
        Index("ix_places_city", "city"),  # 按城市查询索引（T31）
    )

    id: Mapped[str] = mapped_column(String(128), primary_key=True)          # 如 "place-xian-beilin-museum"
    name_zh: Mapped[str] = mapped_column(Text, nullable=False)              # 中文名称
    name_en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)     # 英文名称
    historical_name: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # 历史旧称
    kind: Mapped[str] = mapped_column(String(32), nullable=False)           # 地点类型
    province: Mapped[Optional[str]] = mapped_column(Text, nullable=True)    # 所属省份
    # 所属城市（地级）：可空。只在有可追溯来源时填写，不得按地名推测；
    # 未补齐语料前保持 NULL，接口视为"未知"。
    city: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    longitude: Mapped[Optional[float]] = mapped_column(Numeric(10, 6), nullable=True)  # 经度
    latitude: Mapped[Optional[float]] = mapped_column(Numeric(10, 6), nullable=True)   # 纬度
    coordinate_meta: Mapped[Optional[dict]] = mapped_column(
        JSON, nullable=True
    )  # 坐标元数据：crs, precision, method, verification, notes, sourceRefs
    notes_zh: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)  # 待考笔记（中文）
    notes_en: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)  # 待考笔记（英文）


# ================================================================ 文献来源表
# 所有文献引用（书籍、网站）的主表，通过 source_refs 中间表与各实体关联。

class Source(Base):
    """文献来源表：记录所有引用文献（书籍、网站）的元数据。"""
    __tablename__ = "sources"
    __table_args__ = (
        CheckConstraint("kind IN ('web', 'book')", name="sources_kind_check"),
    )

    id: Mapped[str] = mapped_column(String(128), primary_key=True)          # 如 "src-beilin-caoquan"
    kind: Mapped[str] = mapped_column(String(16), nullable=False)           # 'web' 或 'book'
    title: Mapped[str] = mapped_column(Text, nullable=False)                # 文献标题
    publisher: Mapped[Optional[str]] = mapped_column(Text, nullable=True)   # 出版社
    url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)        # URL（仅 web 类型）
    publication_date: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # 出版日期
    accessed_at: Mapped[date] = mapped_column(Date, nullable=False)         # 访问日期
    locator: Mapped[Optional[str]] = mapped_column(Text, nullable=True)     # 定位信息（页码/章节）
    note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)        # 备注


# ================================================================ 文献引用表
# 多态引用中间表：一条记录表示"某实体（作品/实物/地点等）引用了某文献"。
# 这是整个知识体系的引用完整性基石。

class SourceRef(Base):
    """文献引用中间表：多态关联，各实体通过 entity_type + entity_id 引用来源。"""

    __tablename__ = "source_refs"
    __table_args__ = (
        CheckConstraint(
            "entity_type IN ('dynasty', 'work', 'work-guide', 'object', 'place',"
            " 'person', 'note', 'relation', 'claim', 'event', 'media',"
            " 'attribution', 'relationship', 'coords')",
            name="source_refs_entity_type_check",
        ),
        # 三元组唯一约束：同一实体 + 同一来源只允许一条引用记录
        UniqueConstraint("entity_type", "entity_id", "source_id", name="uq_source_ref"),
        Index("ix_source_refs_entity", "entity_type", "entity_id"),  # 按实体查询索引
        Index("ix_source_refs_source", "source_id"),                  # 按来源查询索引
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    entity_type: Mapped[str] = mapped_column(String(32), nullable=False)   # 实体类型
    entity_id: Mapped[str] = mapped_column(String(128), nullable=False)    # 实体 ID
    source_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("sources.id"), nullable=False  # 外键 → 文献来源表
    )


# ================================================================ 人物表
# 书家、学者等知识体系中的自然人。

class Person(Base):
    """人物表：书家、学者等知识体系中的自然人。"""
    __tablename__ = "people"
    __table_args__ = (
        CheckConstraint("state IN ('draft', 'reviewed')", name="people_state_check"),
        Index("ix_people_dynasty_id", "dynasty_id"),
    )

    id: Mapped[str] = mapped_column(String(128), primary_key=True)          # 如 "cai-xiang"
    title_zh: Mapped[str] = mapped_column(Text, nullable=False)             # 中文名
    title_en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)    # 英文名
    aliases: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)  # 别名列表
    state: Mapped[str] = mapped_column(String(16), nullable=False)         # 校对状态
    dynasty_id: Mapped[Optional[str]] = mapped_column(
        String(64), ForeignKey("dynasties.id"), nullable=True  # 外键 → 朝代表（可空）
    )
    dynasty_source: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)  # 朝代判定依据
    zh: Mapped[Optional[str]] = mapped_column(Text, nullable=True)         # 人物简介（中文）
    en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)         # 人物简介（英文）
    # T58：结构化生卒信息。JSONB 块只在有来源依据时填写，缺省 NULL，
    # 页面显示“生卒待考”；不推断、不回填，唯一事实源仍是本列。
    life_dates: Mapped[Optional[dict]] = mapped_column(JSONB, nullable=True)
    notes_zh: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)
    notes_en: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)


# ================================================================ 人物关系表
# 人物之间的关系：师生、亲属、同僚等。

class PersonRelation(Base):
    """人物关系表：记录人物之间的关系（师生、亲属、同僚等）。"""
    __tablename__ = "person_relations"
    __table_args__ = (
        # 约束：不允许自引用（一个人不能与自己建立关系）
        CheckConstraint("from_id <> to_id", name="person_relations_no_self_check"),
        CheckConstraint(
            "state IN ('draft', 'reviewed')", name="person_relations_state_check"
        ),
        UniqueConstraint("from_id", "to_id", "type", name="uq_person_relation"),
        # 三元组唯一约束的索引已覆盖按 from_id 的查询；按 to_id 查需要单独索引（T73）。
        Index("ix_person_relations_to", "to_id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    from_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("people.id"), nullable=False  # 外键 → 人物表
    )
    to_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("people.id"), nullable=False
    )
    type: Mapped[str] = mapped_column(String(64), nullable=False)          # 关系类型
    label_zh: Mapped[Optional[str]] = mapped_column(Text, nullable=True)    # 中文标签
    label_en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)    # 英文标签
    state: Mapped[str] = mapped_column(String(16), nullable=False)          # 校对状态


# ================================================================ 署名归属表
# 记录作品或实物的署名归属：作者、书写者、刻工、题写者等。
# owner_type 区分归属对象是作品还是实物，work_id / object_id 二选一。

class Attribution(Base):
    """署名归属表：记录作品或实物的署名（作者、书写者、刻工等）。"""

    __tablename__ = "attributions"
    __table_args__ = (
        CheckConstraint(
            "owner_type IN ('work', 'object')", name="attributions_owner_type_check"
        ),
        # 约束：work_id 和 object_id 必须恰好有一个非空（归属对象唯一）
        CheckConstraint(
            "(work_id IS NOT NULL)::int + (object_id IS NOT NULL)::int = 1",
            name="attributions_exactly_one_owner_check",
        ),
        # 约束：owner_type 与非空的那一列必须对应（T74）
        CheckConstraint(
            OWNER_MATCHES_COLUMN_SQL, name="attributions_owner_matches_column_check"
        ),
        CheckConstraint(
            "role IN ('author-and-calligrapher', 'author', 'calligrapher',"
            " 'copyist', 'colophon-author', 'engraver', 'title-writer',"
            " 'compiler', 'sponsor', 'unknown')",
            name="attributions_role_check",
        ),
        CheckConstraint(
            "certainty IN ('documented', 'approximate', 'disputed', 'unknown')",
            name="attributions_certainty_check",
        ),
        Index("ix_attributions_work", "owner_type", "work_id"),    # 按作品查询索引
        Index("ix_attributions_object", "owner_type", "object_id"), # 按实物查询索引
        Index("ix_attributions_person", "person_id"),               # 按人物查询索引
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    owner_type: Mapped[str] = mapped_column(String(16), nullable=False)   # 'work' 或 'object'
    work_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("works.id"), nullable=True  # 外键 → 作品表（可空）
    )
    object_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("objects.id"), nullable=True  # 外键 → 实物表（可空）
    )
    role: Mapped[str] = mapped_column(String(32), nullable=False)         # 署名角色
    name_zh: Mapped[str] = mapped_column(Text, nullable=False)            # 署名者中文名
    name_en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)   # 署名者英文名
    person_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("people.id"), nullable=True  # 外键 → 人物表（可空）
    )
    certainty: Mapped[str] = mapped_column(String(16), nullable=False)   # 确定度
    note_en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)   # 署名注释（英文）
    note_zh: Mapped[Optional[str]] = mapped_column(Text, nullable=True)   # 署名注释（中文）


# ================================================================ 考证主张表
# 记录关于作品或实物的考证性陈述，附来源引用。
# kind 区分陈述类型：文献报道 / 学术观点 / 编辑解读；stance 区分立场。

class Claim(Base):
    """考证主张表：记录关于作品或实物的考证性陈述（附来源引用）。"""

    __tablename__ = "claims"
    __table_args__ = (
        CheckConstraint(
            "owner_type IN ('work', 'object')", name="claims_owner_type_check"
        ),
        # 约束：归属对象唯一（work_id / object_id 二选一）
        CheckConstraint(
            "(work_id IS NOT NULL)::int + (object_id IS NOT NULL)::int = 1",
            name="claims_exactly_one_owner_check",
        ),
        CheckConstraint(
            OWNER_MATCHES_COLUMN_SQL, name="claims_owner_matches_column_check"
        ),
        CheckConstraint(
            "kind IN ('source-report', 'scholarly-opinion', 'editor-interpretation')",
            name="claims_kind_check",
        ),
        CheckConstraint(
            "stance IN ('supports', 'questions', 'neutral')",
            name="claims_stance_check",
        ),
        CheckConstraint(
            "certainty IN ('documented', 'approximate', 'disputed', 'unknown')",
            name="claims_certainty_check",
        ),
        Index("ix_claims_work", "owner_type", "work_id"),    # 按作品查询索引
        Index("ix_claims_object", "owner_type", "object_id"), # 按实物查询索引
    )

    id: Mapped[str] = mapped_column(String(128), primary_key=True)
    owner_type: Mapped[str] = mapped_column(String(16), nullable=False)   # 'work' 或 'object'
    work_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("works.id"), nullable=True
    )
    object_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("objects.id"), nullable=True
    )
    kind: Mapped[str] = mapped_column(String(32), nullable=False)          # 陈述类型
    predicate: Mapped[str] = mapped_column(Text, nullable=False)           # 谓词（属性名）
    value: Mapped[str] = mapped_column(Text, nullable=False)              # 值（属性值）
    voice: Mapped[Optional[str]] = mapped_column(Text, nullable=True)      # 语态（主动/被动等）
    person_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("people.id"), nullable=True  # 外键 → 人物表
    )
    stance: Mapped[str] = mapped_column(String(16), nullable=False)       # 立场
    certainty: Mapped[str] = mapped_column(String(16), nullable=False)      # 确定度
    locator: Mapped[str] = mapped_column(Text, nullable=False)             # 文献定位
    note_en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)     # 注释（英文）
    note_zh: Mapped[Optional[str]] = mapped_column(Text, nullable=True)    # 注释（中文）


# ================================================================ 阅读笔记表
# 古代书论章节等阅读笔记，当前尚未接入核心业务（API 不暴露）。

class Note(Base):
    """阅读笔记表：古代书论章节等阅读笔记。

    T61/T17 §3：公开状态与校对状态、排序号分离。visibility 默认 private，
    published_at 是真实发布日期（不是 order），summary_* 由编辑提供；
    旧记录升级后保持私有，不自动公开。
    """

    __tablename__ = "notes"
    __table_args__ = (
        CheckConstraint(
            "category IN ('topic', 'path', 'close-reading', 'books', 'shulun')",
            name="notes_category_check",
        ),
        CheckConstraint(
            "state IN ('draft', 'reviewed')", name="notes_state_check"
        ),
        CheckConstraint(
            "visibility IN ('private', 'public')", name="notes_visibility_check"
        ),
        # 公开必须已校对且有真实日期；正文是否为空不阻止公开（T17 §3.1）。
        CheckConstraint(
            "visibility = 'private' OR (state = 'reviewed' AND published_at IS NOT NULL)",
            name="notes_public_ready_check",
        ),
        Index(
            "ix_notes_public_list",
            "published_at",
            "id",
            postgresql_where=text("visibility = 'public' AND state = 'reviewed'"),
        ),
    )

    id: Mapped[str] = mapped_column(String(128), primary_key=True)
    title_zh: Mapped[str] = mapped_column(Text, nullable=False)            # 标题（中文）
    title_en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)   # 标题（英文）
    category: Mapped[str] = mapped_column(String(32), nullable=False)      # 笔记类别
    period: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)  # 所属时期
    order: Mapped[int] = mapped_column(Integer, nullable=False)            # 排序序号（内部，不公开）
    state: Mapped[str] = mapped_column(String(16), nullable=False)          # 校对状态
    visibility: Mapped[str] = mapped_column(
        String(16), nullable=False, default="private", server_default="private"
    )  # 公开开关（T17 §3.1）：默认 private
    published_at: Mapped[Optional[date]] = mapped_column(
        Date, nullable=True
    )  # 真实发布日期；不是 order
    summary_zh: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # 编辑摘要（中文）
    summary_en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)  # 编辑摘要（英文）
    zh: Mapped[Optional[str]] = mapped_column(Text, nullable=True)         # 笔记正文（中文，Markdown）
    en: Mapped[Optional[str]] = mapped_column(Text, nullable=True)         # 笔记正文（英文，Markdown）
    people_ids: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)  # 关联人物 ID
    works_ids: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)   # 关联作品 ID
    objects_ids: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list) # 关联实物 ID
