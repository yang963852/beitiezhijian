"""作品创作年代的规范化投影（T15 §3 / §4）。

`composition_date` 仍是唯一事实源；本模块只把它投影成响应中的只读
`chronology` 块。判定顺序与 T15 §3.1 冻结：

1. certainty == "certain"     且 year 有效 → certain
2. certainty == "approximate" 且 year 有效 → approximate
3. certainty == "range"       且区间有效   → range
4. era 为去空白后的非空字符串              → dynasty
5. 其余                                    → unknown

有效年份：JSON 整数（布尔值不算）或整数值浮点；0 不是有效历史锚点；
超出 JavaScript 安全整数范围的值无效（与前端 dates.ts 及 SQL 排序一致）。
字符串、null、非整数浮点无效。缺 certainty 或出现未识别值时不推断精度。
倒置区间不交换、不修补，回退到 dynasty/unknown。
"""

from __future__ import annotations

from typing import Any, Literal, NamedTuple

ChronologyKind = Literal["certain", "approximate", "range", "dynasty", "unknown"]

# 与 main.py 的 SQL 判定、前端 dates.ts 的 Number.isSafeInteger 对齐。
SAFE_YEAR_LIMIT = 9_007_199_254_740_991


class Chronology(NamedTuple):
    """响应 chronology 块的三个冻结字段（T15 §4.1）。"""

    kind: ChronologyKind
    start_year: int | None
    end_year: int | None


UNKNOWN = Chronology("unknown", None, None)

# 旧语料将时间形态与证据强度分开。只认明确组合，不从原文猜年份。
# Python 投影和 PostgreSQL 查询共用此表。争议年份不进入数值窗口。
LEGACY_KINDS = {
    ("single", "documented"): "certain",
    ("single", "approximate"): "approximate",
    ("approximate", "approximate"): "approximate",
    ("range", "documented"): "range",
    ("range", "approximate"): "range",
}
CURRENT_YEAR_KEYS = ("year", "range_start", "range_end")
OTHER_DATE_MEANINGS = ("publication", "production", "colophon")


def valid_year(value: Any) -> int | None:
    """把 JSON 年份归一为安全的整数年份；无效值返回 None（不猜测）。"""
    if isinstance(value, bool):
        # bool 是 int 的子类，但 JSON true/false 不是年份。
        return None
    if isinstance(value, int):
        year = value
    elif isinstance(value, float) and value.is_integer():
        year = int(value)
    else:
        return None
    if year == 0 or abs(year) > SAFE_YEAR_LIMIT:
        return None
    return year


def _text(value: Any) -> str | None:
    """非字符串或空字符串返回 None；不做任意类型转换。"""
    return value if isinstance(value, str) else None


def derive_chronology(composition_date: Any) -> Chronology:
    """按 T15 §3.1 从 composition_date 派生 chronology 块。

    certainty 必须与存储枚举逐字匹配（不做大小写或空白归一），与
    main.py 的 SQL 排序/筛选表达式保持一致；era 仅用去空白后的非空值。
    """
    block = composition_date if isinstance(composition_date, dict) else {}
    if block.get("meaning") in OTHER_DATE_MEANINGS:
        return UNKNOWN
    certainty = _text(block.get("certainty"))
    era = _text(block.get("era"))
    era = era.strip() if era is not None else None

    # raw 只用于展示，不进入派生块（T15 §4.1）；这里不读取它。
    year = valid_year(block.get("year"))
    start = valid_year(block.get("range_start"))
    end = valid_year(block.get("range_end"))

    if not any(key in block for key in CURRENT_YEAR_KEYS):
        shape = _text(block.get("kind"))
        precision = LEGACY_KINDS.get((shape, certainty))
        if precision:
            certainty = precision
            start = valid_year(block.get("startYear"))
            end = valid_year(block.get("endYear"))
            if precision != "range" and (end is None or start == end):
                year = start
        if shape == "era" and "era" not in block:
            era = (_text(block.get("eraLabel")) or "").strip()

    if certainty == "certain" and year is not None:
        return Chronology("certain", year, year)
    if certainty == "approximate" and year is not None:
        return Chronology("approximate", year, year)
    if certainty == "range" and (start is not None or end is not None):
        # 倒置区间不交换、不修补，回退到 dynasty/unknown。
        if start is None or end is None or start <= end:
            return Chronology("range", start, end)
    if era:
        return Chronology("dynasty", None, None)
    return UNKNOWN
