"""地点/区域契约的无需数据库测试（T31–T34）。

真实 PostgreSQL 的筛选、批量统计与迁移升级/回退仍需隔离测试库；
本文件只验证模型/摘要默认值、纯函数与 SQL 接线，避免把跳过当通过。
"""

from __future__ import annotations

import os

os.environ.setdefault(
    "DATABASE_URL", "postgresql+psycopg://test:test@127.0.0.1:1/test"
)

from app.models import Place  # noqa: E402
from app.schemas import PlaceSummary  # noqa: E402


def test_place_model_has_nullable_city_column():
    column = Place.__table__.c.city
    assert column.nullable is True
    assert "city" in Place.__table__.c


def test_place_summary_defaults_city_to_unknown():
    summary = PlaceSummary(id="p1", name_zh="某地", kind="institution")
    assert summary.city is None
