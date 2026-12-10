"""T73 流传事件排序的无需数据库测试。

事件此前只按 ID 排序，时间线顺序取决于 ID 的命名方式。现在先按数值年代
锚点升序，再按 ID。锚点判定复用作品创作年代的同一组 SQL 表达式。

验证分两层：
- SQLite 内存表替身执行真实的排序语句，确认各日期形态的先后次序
  （用三个 Python 函数补上 PostgreSQL 独有的 json_typeof / btrim / trunc）；
- PostgreSQL 方言编译确认语句读取的是 provenance_events.date、接入了
  旧语料的 startYear / endYear，且不套用只对作品成立的 meaning 规则。

替身的已知差异：PostgreSQL 对缺失的键返回 SQL NULL，SQLite 的下标运算
对缺失的键返回 JSON null，因此“没有 year/range_start/range_end 才按旧
语料读取 startYear”这一分支无法在替身中复现，这里只做编译层检查。
SQLite 替身不能替代真实 PostgreSQL；两者的一致性仍需隔离测试库验证。
"""

from __future__ import annotations

import json
import math
import os

os.environ.setdefault(
    "DATABASE_URL", "postgresql+psycopg://test:test@127.0.0.1:1/test"
)

import pytest  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402
from sqlalchemy.dialects import postgresql  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402
from sqlalchemy import select  # noqa: E402

from app.main import _event_order, _events, _work_order  # noqa: E402
from app.models import ProvenanceEvent  # noqa: E402

# (事件 ID, 日期块)。ID 刻意与年代顺序相反，排除“按 ID 碰巧有序”。
EVENTS = [
    ("ev-f", {}),
    ("ev-e", {"certainty": "documented", "year": 1900}),  # certainty 取值不在契约内
    ("ev-d", {"certainty": "disputed", "year": 1930}),
    ("ev-c", {"certainty": "range", "range_start": 1950, "range_end": 1960}),
    ("ev-b", {"certainty": "approximate", "year": 1925}),
    ("ev-a", {"certainty": "certain", "year": 1900, "meaning": "production"}),
]

# 有数值锚点的事件按年代在前；其余三个没有锚点，保持 ID 次序。
EXPECTED_ORDER = ["ev-a", "ev-b", "ev-c", "ev-d", "ev-e", "ev-f"]


def _json_typeof(value):
    """PostgreSQL json_typeof 的替身：NULL 入参返回 SQL NULL。"""
    if value is None:
        return None
    value = json.loads(value)
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, (int, float)):
        return "number"
    if isinstance(value, str):
        return "string"
    if isinstance(value, list):
        return "array"
    return "object"


def _btrim(value, characters):
    if value is None or characters is None:
        return None
    return value.strip(characters)


def _trunc(value):
    return None if value is None else math.trunc(value)


@pytest.fixture()
def sqlite_engine():
    engine = create_engine(
        "sqlite://",
        poolclass=StaticPool,
        connect_args={"check_same_thread": False},
    )
    # 只建排序需要的列：SQLite 没有数组/JSONB 类型，直接用原生 DDL 建表。
    raw = engine.raw_connection()
    try:
        raw.driver_connection.execute(
            "CREATE TABLE provenance_events ("
            "id TEXT PRIMARY KEY, object_id TEXT NOT NULL, date TEXT NOT NULL)"
        )
        raw.driver_connection.commit()
    finally:
        raw.close()

    with engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO provenance_events (id, object_id, date) VALUES (:id, :object_id, :date)"
            ),
            [
                {
                    "id": event_id,
                    "object_id": "o1" if event_id != "ev-x" else "o2",
                    "date": json.dumps(date_block, ensure_ascii=False),
                }
                for event_id, date_block in [*EVENTS, ("ev-x", {"certainty": "certain", "year": 1})]
            ],
        )
    with engine.connect() as setup:
        connection = setup.connection.driver_connection
        connection.create_function("json_typeof", 1, _json_typeof)
        connection.create_function("btrim", 2, _btrim)
        connection.create_function("trunc", 1, _trunc)
    yield engine
    engine.dispose()


def _ordered_ids(engine, object_id: str = "o1") -> list[str]:
    statement = (
        select(ProvenanceEvent.id)
        .where(ProvenanceEvent.object_id == object_id)
        .order_by(*_event_order())
    )
    with engine.connect() as connection:
        return [row[0] for row in connection.execute(statement)]


def test_events_with_numeric_anchors_come_first_in_year_order(sqlite_engine):
    assert _ordered_ids(sqlite_engine) == EXPECTED_ORDER


def test_meaning_production_event_still_gets_numeric_anchor(sqlite_engine):
    """meaning=production 对作品表示“不是创作年代”，对流传事件是事件本身。"""
    assert _ordered_ids(sqlite_engine)[0] == "ev-a"


def test_events_without_numeric_anchor_keep_id_order(sqlite_engine):
    assert _ordered_ids(sqlite_engine)[3:] == ["ev-d", "ev-e", "ev-f"]


def test_events_of_other_objects_are_excluded(sqlite_engine):
    assert "ev-x" not in _ordered_ids(sqlite_engine)
    assert _ordered_ids(sqlite_engine, object_id="o2") == ["ev-x"]


def _sql(statement) -> str:
    return str(
        statement.compile(
            dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}
        )
    )


def test_event_order_reads_event_date_and_ends_with_id():
    sql = _sql(select(ProvenanceEvent.id).order_by(*_event_order()))
    order_by = sql.split("ORDER BY", 1)[1]
    assert "provenance_events.date ->> 'year'" in order_by
    # 锚点为空的事件排在最后，再按事件 ID 稳定排序。
    assert order_by.rstrip().endswith("ASC NULLS LAST, provenance_events.id")
    assert "works.composition_date" not in sql


def test_event_order_reads_legacy_start_and_end_years():
    order_by = _sql(select(ProvenanceEvent.id).order_by(*_event_order())).split(
        "ORDER BY", 1
    )[1]
    assert "provenance_events.date ->> 'startYear'" in order_by
    assert "provenance_events.date ->> 'endYear'" in order_by


def test_event_order_does_not_apply_the_work_meaning_rule():
    event_sql = _sql(select(ProvenanceEvent.id).order_by(*_event_order()))
    work_sql = _sql(select(ProvenanceEvent.id).order_by(*_work_order(None)))
    # 事件语句里 meaning 不与任何取值比较；作品语句仍比较三个取值。
    assert "'production'" not in event_sql
    assert "'colophon'" not in event_sql
    assert "'production'" in work_sql


class _Rows:
    def scalars(self):
        return self

    def all(self):
        return []


class _FakeSession:
    def __init__(self):
        self.statements = []

    def execute(self, statement):
        self.statements.append(statement)
        return _Rows()

    def scalar(self, statement):
        return 0

    def get(self, model, identifier):
        return None


def test_events_query_filters_by_object_and_uses_event_order():
    session = _FakeSession()

    assert _events(session, "o1") == []

    sql = _sql(session.statements[0])
    assert "WHERE provenance_events.object_id = 'o1'" in sql
    assert sql.rstrip().endswith("ASC NULLS LAST, provenance_events.id")
