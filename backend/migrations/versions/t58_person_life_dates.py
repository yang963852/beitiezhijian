"""add nullable structured life dates to people (T58)

Revision ID: t58_person_life_dates
Revises: t31_place_city
Create Date: 2026-12-09

生卒信息只在有来源依据时逐人填写；本次结构迁移不推断、不回填任何年份，
旧记录保持 NULL（页面显示“生卒待考”）。升级/回退均不改动其它表。
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "t58_person_life_dates"
down_revision: Union[str, Sequence[str], None] = "t31_place_city"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """新增可空 JSONB 列，不触碰现有行。"""
    op.add_column(
        "people", sa.Column("life_dates", postgresql.JSONB(), nullable=True)
    )


def downgrade() -> None:
    """删除生卒列；人物 ID、简介与其它字段不受影响。"""
    op.drop_column("people", "life_dates")
