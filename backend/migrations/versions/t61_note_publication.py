"""add publication fields to notes (T61)

Revision ID: t61_note_publication
Revises: t58_person_life_dates
Create Date: 2026-12-09

T17 §3：visibility 默认 private，published_at/summary_* 默认为 NULL；
本迁移不回填日期、不自动公开任何旧记录。公开列表索引只覆盖 public +
reviewed，避免把私有记录纳入目录查询。
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "t61_note_publication"
down_revision: Union[str, Sequence[str], None] = "t58_person_life_dates"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """新增公开字段、约束与部分索引；旧记录保持私有。"""
    op.add_column(
        "notes",
        sa.Column(
            "visibility",
            sa.String(length=16),
            nullable=False,
            server_default="private",
        ),
    )
    op.add_column("notes", sa.Column("published_at", sa.Date(), nullable=True))
    op.add_column("notes", sa.Column("summary_zh", sa.Text(), nullable=True))
    op.add_column("notes", sa.Column("summary_en", sa.Text(), nullable=True))
    op.create_check_constraint(
        "notes_visibility_check",
        "notes",
        "visibility IN ('private', 'public')",
    )
    op.create_check_constraint(
        "notes_public_ready_check",
        "notes",
        "visibility = 'private' OR (state = 'reviewed' AND published_at IS NOT NULL)",
    )
    op.create_index(
        "ix_notes_public_list",
        "notes",
        ["published_at", "id"],
        unique=False,
        postgresql_where=sa.text("visibility = 'public' AND state = 'reviewed'"),
    )


def downgrade() -> None:
    """删除公开字段；笔记标题、正文、校对状态与 ID 不受影响。"""
    op.drop_index("ix_notes_public_list", table_name="notes")
    op.drop_constraint("notes_public_ready_check", "notes", type_="check")
    op.drop_constraint("notes_visibility_check", "notes", type_="check")
    op.drop_column("notes", "summary_en")
    op.drop_column("notes", "summary_zh")
    op.drop_column("notes", "published_at")
    op.drop_column("notes", "visibility")
