"""连接池/健康检查/CORS 配置的无需数据库测试。

真实的连接池上限、语句超时与断库表现仍需在隔离测试库上验证；本文件验证
配置解析的默认值与非法输入、健康检查在数据库可达与不可达时的响应、
以及默认不挂载 CORS 中间件。
"""

from __future__ import annotations

import os

os.environ.setdefault(
    "DATABASE_URL", "postgresql+psycopg://test:test@127.0.0.1:1/test"
)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.exc import OperationalError  # noqa: E402

import app.main as main_module  # noqa: E402
from app.config import Settings  # noqa: E402
from app.main import app, health  # noqa: E402

client = TestClient(app)


# ── 配置解析 ──────────────────────────────────────────────────────────────


def _settings(monkeypatch, **env):
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://u:p@127.0.0.1:1/db")
    for name in (
        "DB_POOL_SIZE",
        "DB_MAX_OVERFLOW",
        "DB_POOL_TIMEOUT",
        "DB_POOL_RECYCLE",
        "DB_CONNECT_TIMEOUT",
        "DB_STATEMENT_TIMEOUT_MS",
        "CORS_ORIGINS",
        "API_DOCS_ENABLED",
    ):
        monkeypatch.delenv(name, raising=False)
    for name, value in env.items():
        monkeypatch.setenv(name, value)
    return Settings.from_env()


def test_settings_defaults_when_nothing_is_set(monkeypatch):
    settings = _settings(monkeypatch)

    assert settings.db_pool_size == 5
    assert settings.db_max_overflow == 10
    assert settings.db_pool_timeout == 30
    assert settings.db_statement_timeout_ms is None
    assert settings.cors_origins == ()
    assert settings.api_docs_enabled is True


def test_settings_read_pool_timeout_and_origin_variables(monkeypatch):
    settings = _settings(
        monkeypatch,
        DB_POOL_SIZE="3",
        DB_MAX_OVERFLOW="0",
        DB_POOL_TIMEOUT=" 5 ",
        DB_STATEMENT_TIMEOUT_MS="4000",
        CORS_ORIGINS="http://localhost:5173/, https://beitie.example ,",
        API_DOCS_ENABLED="off",
    )

    assert settings.db_pool_size == 3
    assert settings.db_max_overflow == 0
    assert settings.db_pool_timeout == 5
    assert settings.db_statement_timeout_ms == 4000
    assert settings.cors_origins == ("http://localhost:5173", "https://beitie.example")
    assert settings.api_docs_enabled is False


def test_statement_timeout_of_zero_means_no_limit(monkeypatch):
    assert _settings(monkeypatch, DB_STATEMENT_TIMEOUT_MS="0").db_statement_timeout_ms is None


@pytest.mark.parametrize(
    "name, value",
    [
        ("DB_POOL_SIZE", "many"),
        ("DB_STATEMENT_TIMEOUT_MS", "1.5"),
        ("API_DOCS_ENABLED", "maybe"),
    ],
)
def test_settings_reject_malformed_values(monkeypatch, name, value):
    with pytest.raises(RuntimeError, match=name):
        _settings(monkeypatch, **{name: value})


# ── 连接池与语句超时 ──────────────────────────────────────────────────────


class _DbapiConnection:
    """记录游标执行过的语句，模拟 psycopg 的连接对象。"""

    def __init__(self, fail=False):
        self.executed = []
        self.cursor_closed = False
        self._fail = fail

    def cursor(self):
        connection = self

        class _Cursor:
            def execute(self, statement):
                if connection._fail:
                    raise RuntimeError("SET failed")
                connection.executed.append(statement)

            def close(self):
                connection.cursor_closed = True

        return _Cursor()


def test_statement_timeout_listener_sets_timeout_and_closes_cursor():
    from app.db import _statement_timeout_listener

    connection = _DbapiConnection()

    _statement_timeout_listener(4000)(connection, None)

    assert connection.executed == ["SET statement_timeout = 4000"]
    assert connection.cursor_closed


def test_statement_timeout_listener_closes_cursor_when_set_fails():
    from app.db import _statement_timeout_listener

    connection = _DbapiConnection(fail=True)

    with pytest.raises(RuntimeError):
        _statement_timeout_listener(4000)(connection, None)

    assert connection.cursor_closed


def test_engine_uses_configured_pool_settings():
    from app.config import settings
    from app.db import engine

    assert engine.pool.size() == settings.db_pool_size
    assert engine.pool._max_overflow == settings.db_max_overflow
    assert engine.pool.timeout() == settings.db_pool_timeout
    assert engine.pool._recycle == settings.db_pool_recycle


def test_url_options_are_passed_to_the_driver_unchanged():
    """连接串里的 options（例如默认只读事务）由驱动原样接收；语句超时因此
    不能写进 options，只能在每个新连接上用 SET 设置（见上面的监听器测试）。"""
    from sqlalchemy.engine import make_url

    from app.db import engine

    url = make_url(
        "postgresql+psycopg://u:p@127.0.0.1:5432/db"
        "?options=-c%20default_transaction_read_only%3Don"
    )
    _, kwargs = engine.dialect.create_connect_args(url)

    assert kwargs["options"] == "-c default_transaction_read_only=on"


# ── 健康检查 ──────────────────────────────────────────────────────────────


class _ReachableEngine:
    class _Connection:
        def __enter__(self):
            return self

        def __exit__(self, *exc_info):
            return False

        def execute(self, statement):
            return None

    def connect(self):
        return self._Connection()


class _UnreachableEngine:
    def connect(self):
        raise OperationalError("SELECT 1", {}, Exception("connection refused"))


def test_health_reports_reachable_database(monkeypatch):
    monkeypatch.setattr(main_module, "engine", _ReachableEngine())

    assert client.get("/api/health").json() == {"status": "ok", "database": "ok"}


def test_health_stays_200_and_reports_unreachable_database(monkeypatch, caplog):
    monkeypatch.setattr(main_module, "engine", _UnreachableEngine())

    with caplog.at_level("WARNING", logger="beitiezhijian"):
        response = client.get("/api/health")

    # 探活端点：进程存活即 200；断库只体现在 database 字段，并记一条日志。
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "unreachable"}
    assert any("cannot reach the database" in record.message for record in caplog.records)


def test_health_does_not_request_a_session():
    """健康检查不经过请求会话（该会话结束时还会提交，断库时会再次失败）。"""
    import inspect

    assert "session" not in inspect.signature(health).parameters


# ── CORS 与文档页 ─────────────────────────────────────────────────────────


def test_no_cors_middleware_when_no_origins_are_configured():
    from fastapi.middleware.cors import CORSMiddleware

    assert not any(
        middleware.cls is CORSMiddleware for middleware in app.user_middleware
    )


def test_cors_origin_parsing_keeps_scheme_and_port(monkeypatch):
    from app.config import _env_origins

    monkeypatch.setenv("CORS_ORIGINS", " http://localhost:5173/ , https://a.example ,")

    assert _env_origins("CORS_ORIGINS") == ("http://localhost:5173", "https://a.example")
