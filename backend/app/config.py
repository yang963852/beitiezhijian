"""运行时配置：从环境变量加载数据库连接等参数。

设计要点：
- Settings 是不可变（frozen）的 dataclass，确保配置对象在创建后不会被意外修改。
- load_dotenv() 是一个极简的 .env 文件加载器，避免引入 python-dotenv 依赖。
- DATABASE_URL 是必填项，缺失时立即报错而非静默失败。
- 连接池、语句超时、CORS 与文档页开关都有默认值，未设置时按 .env.example 的说明生效。
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


def _env_int(name: str, default: int) -> int:
    """读取整数环境变量；为空取默认值，格式非法时报错并指出变量名。"""
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    try:
        return int(raw)
    except ValueError as exc:
        raise RuntimeError(f"{name} must be an integer, got {raw!r}.") from exc


def _env_flag(name: str, default: bool) -> bool:
    """读取开关型环境变量：1/true/yes/on 为开，0/false/no/off 为关，大小写不敏感。"""
    raw = os.environ.get(name, "").strip().lower()
    if not raw:
        return default
    if raw in {"1", "true", "yes", "on"}:
        return True
    if raw in {"0", "false", "no", "off"}:
        return False
    raise RuntimeError(f"{name} must be a boolean such as true or false, got {raw!r}.")


def _env_origins(name: str) -> tuple[str, ...]:
    """读取逗号分隔的来源列表，去掉空白与空项，每个来源保留协议、主机与端口。"""
    raw = os.environ.get(name, "")
    return tuple(origin.strip().rstrip("/") for origin in raw.split(",") if origin.strip())


@dataclass(frozen=True)
class Settings:
    """全局配置项。frozen=True 表示创建后不可修改（只读）。"""

    database_url: str          # PostgreSQL 连接串，如 postgresql+psycopg://user:pass@host:port/db
    frontend_dist: str | None = None  # 一体化部署时前端 dist 目录路径（可选）
    # 连接池：常驻连接数、超出部分的最大数、取不到连接时的等待秒数、连接回收周期（秒）。
    db_pool_size: int = 5
    db_max_overflow: int = 10
    db_pool_timeout: int = 30
    db_pool_recycle: int = 1800
    db_connect_timeout: int = 5  # 建立连接的超时秒数
    db_statement_timeout_ms: int | None = None  # 单条语句超时（毫秒）；None 表示不限制
    # 允许跨域访问 API 的来源（逗号分隔）。空表示不允许任何跨域来源：
    # 开发时 Vite 把 /api 代理到后端，生产时 Nginx 同源代理，两者都不需要 CORS。
    cors_origins: tuple[str, ...] = ()
    api_docs_enabled: bool = True  # 是否开放 /api/docs 文档页


    @classmethod
    def from_env(cls) -> Settings:
        """从环境变量构造 Settings 实例。DATABASE_URL 缺失则抛 RuntimeError。"""
        url = os.environ.get("DATABASE_URL")
        if not url:
            raise RuntimeError(
                "DATABASE_URL is not set. Copy .env.example to .env and fill it in."
            )
        return cls(
            database_url=url,
            frontend_dist=os.environ.get("FRONTEND_DIST") or None,
            db_pool_size=_env_int("DB_POOL_SIZE", cls.db_pool_size),
            db_max_overflow=_env_int("DB_MAX_OVERFLOW", cls.db_max_overflow),
            db_pool_timeout=_env_int("DB_POOL_TIMEOUT", int(cls.db_pool_timeout)),
            db_pool_recycle=_env_int("DB_POOL_RECYCLE", cls.db_pool_recycle),
            db_connect_timeout=_env_int("DB_CONNECT_TIMEOUT", cls.db_connect_timeout),
            db_statement_timeout_ms=_env_int("DB_STATEMENT_TIMEOUT_MS", 0) or None,
            cors_origins=_env_origins("CORS_ORIGINS"),
            api_docs_enabled=_env_flag("API_DOCS_ENABLED", cls.api_docs_enabled),
        )


def load_dotenv() -> None:
    """极简 .env 文件加载器：逐行解析 KEY=VALUE，写入 os.environ（仅当 key 不存在时）。

    不引入 python-dotenv 依赖的原因是 .env 只有一行 DATABASE_URL。
    不覆盖已有环境变量（setdefault），这样 shell 导出的变量优先于 .env 文件。
    """
    env_file = Path(__file__).resolve().parents[1] / ".env"  # backend/.env
    if not env_file.exists():
        return
    for line in env_file.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, _, value = line.partition("=")
            os.environ.setdefault(key.strip(), value.strip())


load_dotenv()   # 模块导入时立即执行，确保 settings 在首次使用前可用
settings = Settings.from_env()  # 全局单例，整个应用共享
