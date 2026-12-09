"""OpenAPI 快照漂移守卫。

接口变更后必须重新运行 `frontend/scripts/gen-api.mjs`；本测试在无数据库
环境下比较 FastAPI 应用规范与提交的 `frontend/openapi.json` 结构，
防止后端契约与生成类型静默漂移。
"""

from __future__ import annotations

import json
import os
from pathlib import Path

os.environ.setdefault(
    "DATABASE_URL", "postgresql+psycopg://test:test@127.0.0.1:1/test"
)

from app.main import app  # noqa: E402

SNAPSHOT = Path(__file__).resolve().parents[2] / "frontend" / "openapi.json"


def test_openapi_snapshot_matches_application():
    snapshot = json.loads(SNAPSHOT.read_text(encoding="utf-8"))
    live = app.openapi()
    assert json.dumps(snapshot, sort_keys=True, ensure_ascii=False) == json.dumps(
        live, sort_keys=True, ensure_ascii=False
    )
