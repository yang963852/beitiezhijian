"""在测试导入 app 之前，将 backend/.env 加载到环境变量中。

conftest.py 是 pytest 的配置文件，其中的代码会在测试收集前自动执行。
这里确保 DATABASE_URL 等环境变量在 app 模块导入时已可用。
"""

from __future__ import annotations

import os
from pathlib import Path

# 读取 backend/.env（与 app/config.py 中的逻辑一致）
env_file = Path(__file__).parent / ".env"
if env_file.exists():
    for line in env_file.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        # 跳过空行和注释行，解析 KEY=VALUE 格式
        if line and not line.startswith("#") and "=" in line:
            key, _, value = line.partition("=")
            os.environ.setdefault(key.strip(), value.strip())  # 不覆盖已有环境变量
