"""T73 查询索引的无需数据库测试。

实物详情按 media.object_id 查图像，是每次详情请求都会走的查询；该列此前
没有索引。真实 PostgreSQL 上的 CREATE INDEX 与查询计划需隔离测试库；本文件
验证索引已随模型元数据声明，避免迁移与模型再次漂移。
"""

from __future__ import annotations

import os

os.environ.setdefault(
    "DATABASE_URL", "postgresql+psycopg://test:test@127.0.0.1:1/test"
)

from app.models import Media, Object, PersonRelation  # noqa: E402


def _index_columns(model, name: str) -> list[str]:
    index = next(
        (item for item in model.__table__.indexes if item.name == name), None
    )
    assert index is not None, f"{name} is missing from {model.__tablename__}"
    return [column.name for column in index.columns]


def test_media_object_id_is_indexed():
    assert _index_columns(Media, "ix_media_object_id") == ["object_id"]


def test_person_relations_to_id_is_indexed():
    assert _index_columns(PersonRelation, "ix_person_relations_to") == ["to_id"]


def test_person_relations_from_id_is_covered_by_unique_constraint():
    """from_id 在三元组唯一约束的首列，无需重复建索引。"""
    columns = next(
        constraint.columns.keys()
        for constraint in PersonRelation.__table__.constraints
        if constraint.name == "uq_person_relation"
    )
    assert list(columns) == ["from_id", "to_id", "type"]


def test_object_lookup_columns_keep_their_indexes():
    """同类按外键查询的列都应有索引；新增此类查询列时在此登记。"""
    assert _index_columns(Object, "ix_objects_work_id") == ["work_id"]
    assert _index_columns(Object, "ix_objects_collection_place") == [
        "collection_place_id"
    ]
