"""add nullable city column to places (T31)

Revision ID: t31_place_city
Revises: bad834379514
Create Date: 2026-12-09

城市归属只在有可追溯来源时填写；本次结构迁移不写入任何城市值，
已有地点记录与 ID 保持不变。升级/回退均不改动其他表。
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "t31_place_city"
down_revision: Union[str, Sequence[str], None] = "bad834379514"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """新增可空 city 列与查询索引，不触碰现有行。"""
    op.add_column("places", sa.Column("city", sa.Text(), nullable=True))
    op.create_index("ix_places_city", "places", ["city"], unique=False)


def downgrade() -> None:
    """回退到仅省份结构；地点 ID 与行数不受影响。"""
    op.drop_index("ix_places_city", table_name="places")
    op.drop_column("places", "city")
