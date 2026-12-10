"""T74 归属一致性与经纬度范围约束的无需数据库测试。

迁移在真实 PostgreSQL 上以 NOT VALID 创建约束、不扫描存量数据，需要在隔离
测试库验证；本文件验证三件事：模型元数据声明了这三个约束；迁移脚本与模型
使用同一段表达式（不会各写一套）；约束表达式本身接受合规行、拒绝违规行。
"""

from __future__ import annotations

import os
import sqlite3

os.environ.setdefault(
    "DATABASE_URL", "postgresql+psycopg://test:test@127.0.0.1:1/test"
)

import pytest  # noqa: E402

from app.models import (  # noqa: E402
    Attribution,
    Claim,
    COORDINATE_RANGE_SQL,
    OWNER_MATCHES_COLUMN_SQL,
    Place,
)
from migrations.versions import t74_owner_coordinate_checks as migration  # noqa: E402
from tests.test_migrations_env import preserved_logging  # noqa: E402,F401


def _check_sql(model, name: str) -> str:
    constraint = next(
        (item for item in model.__table__.constraints if item.name == name), None
    )
    assert constraint is not None, f"{name} is missing from {model.__tablename__}"
    return str(constraint.sqltext)


def test_models_declare_the_three_constraints():
    assert _check_sql(Attribution, "attributions_owner_matches_column_check") == (
        OWNER_MATCHES_COLUMN_SQL
    )
    assert _check_sql(Claim, "claims_owner_matches_column_check") == (
        OWNER_MATCHES_COLUMN_SQL
    )
    assert _check_sql(Place, "places_coordinate_range_check") == COORDINATE_RANGE_SQL


class _RecordingOp:
    """记录迁移脚本对 op.execute / op.drop_constraint 的调用。"""

    def __init__(self):
        self.executed = []
        self.dropped = []

    def execute(self, statement):
        self.executed.append(statement)

    def drop_constraint(self, name, table_name, type_=None):
        self.dropped.append((name, table_name))


@pytest.fixture()
def recording_op(monkeypatch):
    recorder = _RecordingOp()
    monkeypatch.setattr(migration, "op", recorder)
    return recorder


def test_migration_uses_the_model_expressions_and_marks_them_not_valid(recording_op):
    migration.upgrade()

    executed = [statement.replace("\n", " ") for statement in recording_op.executed]
    assert len(executed) == 3
    for table, name in (
        ("attributions", "attributions_owner_matches_column_check"),
        ("claims", "claims_owner_matches_column_check"),
    ):
        statement = next(item for item in executed if f"TABLE {table} " in item)
        assert statement.startswith(f"ALTER TABLE {table} ADD CONSTRAINT {name} CHECK (")
        assert OWNER_MATCHES_COLUMN_SQL in statement
        assert statement.endswith(") NOT VALID")
    places_statement = next(item for item in executed if "TABLE places " in item)
    assert COORDINATE_RANGE_SQL in places_statement
    assert places_statement.endswith(") NOT VALID")


def test_downgrade_drops_exactly_the_three_constraints(recording_op):
    migration.downgrade()

    assert sorted(recording_op.dropped) == sorted(
        [
            ("attributions_owner_matches_column_check", "attributions"),
            ("claims_owner_matches_column_check", "claims"),
            ("places_coordinate_range_check", "places"),
        ]
    )
    assert recording_op.executed == []


@pytest.mark.parametrize(
    "owner_type, work_id, object_id, accepted",
    [
        ("work", "w1", None, True),
        ("object", None, "o1", True),
        # owner_type 与非空列不一致：写得进去却在任何详情里都查不到。
        ("work", None, "o1", False),
        ("object", "w1", None, False),
        # 两列同时非空也不满足“对应”。
        ("work", "w1", "o1", False),
        ("object", "w1", "o1", False),
    ],
)
def test_owner_expression_accepts_only_matching_rows(owner_type, work_id, object_id, accepted):
    connection = sqlite3.connect(":memory:")
    try:
        connection.execute(
            f"CREATE TABLE t (owner_type TEXT, work_id TEXT, object_id TEXT,"
            f" CHECK ({OWNER_MATCHES_COLUMN_SQL}))"
        )
        if accepted:
            connection.execute(
                "INSERT INTO t VALUES (?, ?, ?)", (owner_type, work_id, object_id)
            )
        else:
            with pytest.raises(sqlite3.IntegrityError):
                connection.execute(
                    "INSERT INTO t VALUES (?, ?, ?)", (owner_type, work_id, object_id)
                )
    finally:
        connection.close()


@pytest.mark.parametrize(
    "longitude, latitude, accepted",
    [
        (None, None, True),
        (108.9, 34.3, True),
        (180, -90, True),
        (-180, 90, True),
        (180.000001, 0, False),
        (0, -90.5, False),
        (None, 34.3, True),  # 是否成对由 places_coordinates_complete_check 负责
    ],
)
def test_coordinate_expression_bounds_longitude_and_latitude(longitude, latitude, accepted):
    connection = sqlite3.connect(":memory:")
    try:
        connection.execute(
            f"CREATE TABLE t (longitude NUMERIC, latitude NUMERIC,"
            f" CHECK ({COORDINATE_RANGE_SQL}))"
        )
        if accepted:
            connection.execute("INSERT INTO t VALUES (?, ?)", (longitude, latitude))
        else:
            with pytest.raises(sqlite3.IntegrityError):
                connection.execute("INSERT INTO t VALUES (?, ?)", (longitude, latitude))
    finally:
        connection.close()


def test_offline_sql_creates_not_valid_constraints_and_drops_them(preserved_logging, capsys):
    from alembic import command
    from alembic.config import Config
    from pathlib import Path

    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))

    command.upgrade(config, "t73_lookup_indexes:t74_owner_coordinate_checks", sql=True)
    upgrade_sql = capsys.readouterr().out
    command.downgrade(config, "t74_owner_coordinate_checks:t73_lookup_indexes", sql=True)
    downgrade_sql = capsys.readouterr().out

    assert upgrade_sql.count("ADD CONSTRAINT") == 3
    assert upgrade_sql.count("NOT VALID") == 3
    assert "ALTER TABLE attributions" in upgrade_sql
    assert "ALTER TABLE claims" in upgrade_sql
    assert "ALTER TABLE places" in upgrade_sql
    assert downgrade_sql.count("DROP CONSTRAINT") == 3
    assert "NOT VALID" not in downgrade_sql
