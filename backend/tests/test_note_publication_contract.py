"""T61 笔记公开字段的无需数据库测试。

真实 PostgreSQL 的升级/回退与旧记录可读性需隔离测试库；本文件验证
模型列、安全默认值、CHECK 约束与公开列表索引已随元数据声明。
"""

from __future__ import annotations

import os

os.environ.setdefault(
    "DATABASE_URL", "postgresql+psycopg://test:test@127.0.0.1:1/test"
)

from sqlalchemy import Date  # noqa: E402

from app.models import Note  # noqa: E402


def test_note_publication_columns_are_present():
    columns = Note.__table__.c
    assert "visibility" in columns
    assert "published_at" in columns
    assert "summary_zh" in columns
    assert "summary_en" in columns


def test_visibility_defaults_to_private_for_existing_rows():
    column = Note.__table__.c.visibility
    assert column.nullable is False
    assert column.default is not None
    assert column.default.arg == "private"
    assert column.server_default is not None
    assert "private" in str(column.server_default.arg)


def test_published_at_is_a_date_and_summaries_are_nullable():
    assert isinstance(Note.__table__.c.published_at.type, Date)
    assert Note.__table__.c.published_at.nullable is True
    assert Note.__table__.c.summary_zh.nullable is True
    assert Note.__table__.c.summary_en.nullable is True


def test_publication_check_constraints_are_declared():
    names = {constraint.name for constraint in Note.__table__.constraints}
    assert "notes_visibility_check" in names
    assert "notes_public_ready_check" in names


def test_public_list_index_is_declared():
    index = next(
        (
            item
            for item in Note.__table__.indexes
            if item.name == "ix_notes_public_list"
        ),
        None,
    )
    assert index is not None
    assert [column.name for column in index.columns] == ["published_at", "id"]
    # 部分索引只覆盖 public + reviewed，避免把私有记录纳入目录。
    where = index.dialect_options["postgresql"].get("where")
    assert where is not None
    assert "visibility = 'public'" in str(where)
    assert "state = 'reviewed'" in str(where)


def test_order_remains_an_internal_sequence_not_a_date():
    assert "order" in Note.__table__.c
    assert not isinstance(Note.__table__.c.order.type, Date)
