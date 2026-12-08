"""数据库引擎与会话工厂。

- engine 是全局单例的 SQLAlchemy 引擎，管理连接池。
- SessionLocal 是一个 sessionmaker，调用它时创建新的 SQLAlchemy Session。
- get_session() 是 FastAPI 依赖注入函数，自动管理事务生命周期：
  请求结束 → commit，异常 → rollback，最终 close。
- expire_on_commit=False：commit 后不使对象属性过期，避免访问已提交对象时
  触发不必要的 SQL 查询（对只读 API 尤其重要）。
"""

from __future__ import annotations

from collections.abc import Iterator  # 用于类型标注，Python 3.9+ 推荐写法

from sqlalchemy import create_engine  # 创建数据库引擎
from sqlalchemy.orm import Session, sessionmaker  # Session 管理事务，sessionmaker 是会话工厂

from .config import settings  # 全局配置单例

# 创建引擎：连接池由 SQLAlchemy 管理，future=True 启用 2.0 风格 API
engine = create_engine(settings.database_url, future=True)

# 会话工厂：绑定到 engine，expire_on_commit=False 使提交后对象属性不失效
SessionLocal = sessionmaker(bind=engine, future=True, expire_on_commit=False)


def get_session() -> Iterator[Session]:
    """FastAPI 依赖注入函数：每个请求获取一个独立事务会话。

    生命周期：
      1. 创建 Session
      2. yield 给请求处理函数（在此期间执行查询）
      3. 正常返回 → commit（提交事务）
      4. 异常抛出 → rollback（回滚事务）并重新抛出异常
      5. finally → close（关闭会话，释放连接）
    """
    session = SessionLocal()
    try:
        yield session       # 将 session 交给 FastAPI 注入到端点函数
        session.commit()    # 请求成功完成后提交事务
    except Exception:
        session.rollback()  # 请求失败时回滚，保证数据一致性
        raise               # 重新抛出异常，让 FastAPI 返回 500
    finally:
        session.close()     # 无论成功失败都关闭会话，释放数据库连接
