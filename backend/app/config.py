"""运行时配置：从环境变量加载数据库连接等参数。

设计要点：
- Settings 是不可变（frozen）的 dataclass，确保配置对象在创建后不会被意外修改。
- load_dotenv() 是一个极简的 .env 文件加载器，避免引入 python-dotenv 依赖。
- DATABASE_URL 是必填项，缺失时立即报错而非静默失败。
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Settings:
    """全局配置项。frozen=True 表示创建后不可修改（只读）。"""

    database_url: str          # PostgreSQL 连接串，如 postgresql+psycopg://user:pass@host:port/db
    frontend_dist: str | None = None  # 一体化部署时前端 dist 目录路径（可选）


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
