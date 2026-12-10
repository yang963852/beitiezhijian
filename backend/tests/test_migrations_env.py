"""Alembic 环境脚本（migrations/env.py）的无需数据库测试。

env.py 以离线模式执行：只渲染 SQL，不连接数据库。验证它读取进程变量、
容忍连接串里的 % 字符，以及在没有任何来源时给出明确报错。
"""

from __future__ import annotations

import logging
import os
from pathlib import Path

os.environ.setdefault(
    "DATABASE_URL", "postgresql+psycopg://test:test@127.0.0.1:1/test"
)

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402

import app.config  # noqa: E402

BACKEND = Path(__file__).resolve().parents[1]
RANGE = "t61_note_publication:t73_lookup_indexes"
URL_WITH_PERCENT = (
    "postgresql+psycopg://u:p@127.0.0.1:5432/db"
    "?options=-c%20default_transaction_read_only%3Don"
)


@pytest.fixture()
def preserved_logging():
    """env.py 会用 alembic.ini 重新配置日志；测试结束后恢复，避免影响其它测试的 caplog。"""
    root = logging.getLogger()
    handlers = root.handlers[:]
    level = root.level
    disabled = {
        name: logger.disabled
        for name, logger in logging.Logger.manager.loggerDict.items()
        if isinstance(logger, logging.Logger)
    }
    try:
        yield
    finally:
        for handler in root.handlers[:]:
            root.removeHandler(handler)
        root.handlers[:] = handlers
        root.setLevel(level)
        for name, state in disabled.items():
            logging.getLogger(name).disabled = state


def _render_upgrade_sql(capsys) -> str:
    command.upgrade(Config(str(BACKEND / "alembic.ini")), RANGE, sql=True)
    return capsys.readouterr().out


def test_env_reads_the_process_variable_and_tolerates_percent(
    monkeypatch, preserved_logging, capsys
):
    monkeypatch.setenv("DATABASE_URL", URL_WITH_PERCENT)
    monkeypatch.setattr(app.config, "load_dotenv", lambda: None)

    output = _render_upgrade_sql(capsys)

    assert "CREATE INDEX ix_media_object_id ON media (object_id);" in output


def test_env_loads_the_dotenv_file_when_the_variable_is_missing(
    monkeypatch, preserved_logging, capsys
):
    monkeypatch.delenv("DATABASE_URL")

    def fake_load_dotenv():
        os.environ["DATABASE_URL"] = URL_WITH_PERCENT

    monkeypatch.setattr(app.config, "load_dotenv", fake_load_dotenv)

    output = _render_upgrade_sql(capsys)

    assert "CREATE INDEX ix_person_relations_to ON person_relations (to_id);" in output


def test_env_reports_a_missing_database_url(monkeypatch, preserved_logging):
    monkeypatch.delenv("DATABASE_URL")
    monkeypatch.setattr(app.config, "load_dotenv", lambda: None)

    with pytest.raises(RuntimeError, match="DATABASE_URL is not set"):
        command.upgrade(Config(str(BACKEND / "alembic.ini")), RANGE, sql=True)
