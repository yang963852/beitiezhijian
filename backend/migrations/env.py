"""Alembic environment.

The database URL comes from the DATABASE_URL environment variable, or from
backend/.env when the variable is not set (the same file the application
reads; an exported variable still wins). It is never hardcoded. Model
metadata comes from app.models so that `alembic revision --autogenerate`
diffs against the real schema.

The URL is passed to the engine directly instead of going through
config.set_main_option: Alembic's config file is parsed by configparser,
which treats % as an interpolation character, and a URL with escaped
characters (such as ?options=-c%20default_transaction_read_only%3Don)
fails there.
"""

from __future__ import annotations

import os
from logging.config import fileConfig

from alembic import context
from sqlalchemy import engine_from_config, pool

from app.config import load_dotenv
from app.models import Base

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

load_dotenv()
database_url = os.environ.get("DATABASE_URL")
if not database_url:
    raise RuntimeError(
        "DATABASE_URL is not set. Export it or write it to backend/.env "
        "(see .env.example); use an account allowed to run migrations."
    )

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    """离线模式：不连接数据库，按 DATABASE_URL 的方言生成迁移 SQL。"""
    context.configure(
        url=database_url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """在线模式：用一次性连接执行迁移；NullPool 避免脚本结束后残留连接。"""
    connectable = engine_from_config(
        {"sqlalchemy.url": database_url},
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
