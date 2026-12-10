"""add missing lookup indexes (T73)

Revision ID: t73_lookup_indexes
Revises: t61_note_publication
Create Date: 2026-12-10

实物详情每次按 media.object_id 查图像，此前没有索引，只能全表扫描。
人物关系按 to_id（关系的另一端人物）查询同样没有索引：三元组唯一约束
(from_id, to_id, type) 的索引只覆盖以 from_id 开头的查询。

本迁移只新增两个普通 B-tree 索引，不改动任何列、约束或已有数据行；
升级与回退都不触碰其他表。
"""

from typing import Sequence, Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "t73_lookup_indexes"
down_revision: Union[str, Sequence[str], None] = "t61_note_publication"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """为按实物查图像、按另一端人物查关系补上索引。"""
    op.create_index(
        "ix_media_object_id", "media", ["object_id"], unique=False
    )
    op.create_index(
        "ix_person_relations_to", "person_relations", ["to_id"], unique=False
    )


def downgrade() -> None:
    """删除本次新增的索引；表结构与数据行不受影响。"""
    op.drop_index("ix_person_relations_to", table_name="person_relations")
    op.drop_index("ix_media_object_id", table_name="media")
