"""T58 结构化生卒信息的无需数据库测试。

验证 JSON 块的形状、确年/约年/区间/未知四类、年份安全边界、
人物详情响应与迁移模型列。真实 PostgreSQL 的升级/回退需隔离测试库；
本文件不把跳过计为通过。
"""

from __future__ import annotations

import os

os.environ.setdefault(
    "DATABASE_URL", "postgresql+psycopg://test:test@127.0.0.1:1/test"
)

import pytest  # noqa: E402
from pydantic import ValidationError  # noqa: E402

from app.models import Person  # noqa: E402
from app.schemas import LifeDateEstimate, PersonDetail, PersonLifeDates  # noqa: E402


def _person(**overrides):
    values = dict(
        id="cai-xiang",
        title_zh="蔡襄",
        title_en="Cai Xiang",
        aliases=[],
        state="reviewed",
        dynasty_id="northern-song",
        dynasty_source=None,
        zh="简介",
        en=None,
        life_dates=None,
        notes_zh=[],
        notes_en=[],
    )
    values.update(overrides)
    return Person(**values)


def test_person_model_has_nullable_life_dates_column():
    column = Person.__table__.c.life_dates
    assert column.nullable is True


@pytest.mark.parametrize(
    "payload",
    [
        {"kind": "certain", "year": 1012},
        {"kind": "approximate", "year": 1012, "raw": "约 1012"},
        {"kind": "range", "year": 1010, "end_year": 1015},
        {"kind": "range", "end_year": 1015},
        {"kind": "range", "year": 1010},
        {"kind": "unknown", "raw": "生年待考"},
    ],
)
def test_valid_life_date_shapes(payload):
    estimate = LifeDateEstimate(**payload)
    assert estimate.kind == payload["kind"]


@pytest.mark.parametrize(
    "payload",
    [
        {"kind": "certain"},
        {"kind": "certain", "year": 0},
        {"kind": "certain", "year": True},
        {"kind": "certain", "year": "1012"},
        {"kind": "certain", "year": 1012.5},
        {"kind": "certain", "year": 1012, "end_year": 1015},
        {"kind": "range"},
        {"kind": "range", "year": 1015, "end_year": 1010},
        {"kind": "unknown", "year": 1012},
        {"kind": "unknown", "end_year": 1012},
        {"kind": "certain", "year": 9_007_199_254_740_992},
        {"kind": "certain", "year": 1012, "unexpected": "x"},
    ],
)
def test_invalid_life_date_shapes_are_rejected(payload):
    with pytest.raises(ValidationError):
        LifeDateEstimate(**payload)


def test_life_dates_reject_guaranteed_birth_after_death():
    with pytest.raises(ValidationError):
        PersonLifeDates(
            birth=LifeDateEstimate(kind="certain", year=1100),
            death=LifeDateEstimate(kind="certain", year=1050),
        )
    # 最早生年（1010）晚于最晚卒年（1000）同样是确定矛盾。
    with pytest.raises(ValidationError):
        PersonLifeDates(
            birth=LifeDateEstimate(kind="range", year=1010, end_year=1100),
            death=LifeDateEstimate(kind="certain", year=1000),
        )


def test_life_dates_allow_consistent_one_sided_ranges():
    # 生于 1015 年前、卒于 1000 年：可以成立（生于 900），不能误杀。
    dates = PersonLifeDates(
        birth=LifeDateEstimate(kind="range", end_year=1015),
        death=LifeDateEstimate(kind="certain", year=1000),
    )
    assert dates.birth is not None
    # 生于 1005 年、卒于 1000 年后：可以成立（卒于 1010），不能误杀。
    PersonLifeDates(
        birth=LifeDateEstimate(kind="certain", year=1005),
        death=LifeDateEstimate(kind="range", year=1000),
    )
    # 生于 1010–1015、卒于 1012：区间有重叠，可以成立。
    PersonLifeDates(
        birth=LifeDateEstimate(kind="range", year=1010, end_year=1015),
        death=LifeDateEstimate(kind="certain", year=1012),
    )


def test_life_dates_accept_birth_before_death_and_missing_side():
    dates = PersonLifeDates(
        birth=LifeDateEstimate(kind="approximate", year=1000),
        death=LifeDateEstimate(kind="range", year=1060, end_year=1065),
    )
    assert dates.birth is not None
    assert dates.death is not None
    assert PersonLifeDates(birth=LifeDateEstimate(kind="certain", year=1000)).death is None


def test_person_detail_parses_life_dates_from_orm_block():
    person = _person(
        life_dates={
            "birth": {"kind": "approximate", "year": 1012, "raw": "约 1012"},
            "death": {"kind": "certain", "year": 1067},
        }
    )
    detail = PersonDetail.model_validate(person)
    assert detail.life_dates is not None
    assert detail.life_dates.birth is not None
    assert detail.life_dates.birth.kind == "approximate"
    assert detail.life_dates.birth.year == 1012
    assert detail.life_dates.death is not None
    assert detail.life_dates.death.year == 1067


def test_person_detail_defaults_life_dates_to_none():
    detail = PersonDetail.model_validate(_person())
    assert detail.life_dates is None
    assert detail.model_dump()["life_dates"] is None


@pytest.mark.parametrize(
    "bad",
    [
        {"birth": {"kind": "certain"}},
        {"birth": {"kind": "certain", "year": 1012, "unexpected": "x"}},
        {"birth": {"kind": "range", "year": 1015, "end_year": 1010}},
    ],
)
def test_invalid_stored_life_dates_normalise_to_none(bad):
    """坏对象（缺字段/多字段/倒置区间）不得让详情接口 500。"""
    detail = PersonDetail.model_validate(_person(life_dates=bad))
    assert detail.life_dates is None


@pytest.mark.parametrize("bad", [[], "1012", 5, True])
def test_non_object_life_dates_normalise_to_none(bad):
    """与 composition_date 一致：非对象 JSON 不得让详情 500。"""
    detail = PersonDetail.model_validate(_person(life_dates=bad))
    assert detail.life_dates is None
