"""在隔离测试库中写入 T70 合成语料（仅用于回归，不是真实碑帖数据）。

用法（先 alembic upgrade head，再设置 DATABASE_URL）：

    cd backend
    DATABASE_URL='postgresql+psycopg://...' .venv/bin/python \
        tests/fixtures/seed_synthetic.py

脚本只向空库写入固定合成数据，避免误改已有测试库；不连接生产环境、
不运行迁移、不提交任何外部数据。数据规模与断言需求见 T70 证据文档。
"""

from __future__ import annotations

import os
import sys
from datetime import date
from pathlib import Path

# 允许直接运行本文件：把 backend/ 加入模块搜索路径。
BACKEND = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(BACKEND))

from sqlalchemy import func, select  # noqa: E402

from app.db import SessionLocal  # noqa: E402
from app.models import (  # noqa: E402
    Attribution,
    Dynasty,
    Object,
    Person,
    Place,
    ProvenanceEvent,
    Source,
    SourceRef,
    Work,
)


def seed() -> None:
    """向空隔离测试库写入固定合成数据；检测到已有作品时拒绝执行。"""
    with SessionLocal() as session:
        existing = session.scalar(select(func.count()).select_from(Work))
        if existing:
            raise SystemExit(
                f"refusing to seed non-empty test database (works={existing}); "
                "use a fresh isolated database"
            )

        dynasty_ids = [
            "pre-qin", "qin", "western-han", "eastern-han", "three-kingdoms", "jin",
            "northern-southern", "sui", "tang", "five-dynasties", "northern-song",
            "southern-song", "yuan", "ming", "qing", "republic", "modern",
            "dyn-17", "dyn-18", "dyn-19", "dyn-20",
        ]
        dynasties = [
            Dynasty(
                id=dynasty_id,
                zh="先秦" if dynasty_id == "pre-qin" else f"朝代{index:02d}",
                en="Pre-Qin" if dynasty_id == "pre-qin" else f"Dynasty {index:02d}",
                start_year=-1000 + index * 100,
                end_year=-900 + index * 100,
                sort_order=index,
            )
            for index, dynasty_id in enumerate(dynasty_ids)
        ]

        places: list[Place] = []
        for index in range(60):
            place_id = "place-xian-beilin-museum" if index == 0 else f"place-{index:03d}"
            located = index < 39
            places.append(
                Place(
                    id=place_id,
                    name_zh="西安碑林博物馆" if index == 0 else f"地点{index:03d}",
                    name_en="Xi'an Beilin Museum" if index == 0 else f"Place {index:03d}",
                    historical_name=None,
                    kind="institution" if index % 2 == 0 else "historical-site",
                    province="陕西",
                    city="西安" if index < 6 else None,
                    longitude=108.95 + index * 0.01 if located else None,
                    latitude=34.24 + index * 0.01 if located else None,
                    coordinate_meta=(
                        {
                            "verification": "institution" if index < 20 else "secondary",
                            "crs": "WGS84",
                        }
                        if located
                        else None
                    ),
                    notes_zh=[],
                    notes_en=[],
                )
            )

        works: list[Work] = []
        for index in range(180):
            if index == 0:
                work_id = "cao-quan-bei"
                title_zh = "曹全碑"
                title_en = "Cao Quan Bei"
                category = "bei"
                composition = {
                    "certainty": "certain",
                    "year": 185,
                    "raw": "东汉中平二年",
                    "era": "东汉",
                }
            else:
                work_id = f"work-{index:03d}"
                title_zh = f"作品{index:03d}"
                title_en = f"Work {index:03d}" if index % 5 == 0 else None
                category = "tie" if index % 7 == 0 else "bei"
                kind = index % 5
                if kind == 0:
                    composition = {
                        "certainty": "certain",
                        "year": 600 + index,
                        "raw": f"年份{600 + index}",
                    }
                elif kind == 1:
                    composition = {
                        "certainty": "approximate",
                        "year": 700 + index,
                        "raw": f"约{700 + index}",
                    }
                elif kind == 2:
                    composition = {
                        "certainty": "range",
                        "range_start": 800 + index,
                        "range_end": 810 + index,
                        "raw": f"{800 + index}—{810 + index}",
                    }
                elif kind == 3:
                    composition = {"era": "唐", "raw": "唐"}
                else:
                    composition = {}
            works.append(
                Work(
                    id=work_id,
                    title_zh=title_zh,
                    title_en=title_en,
                    aliases=[],
                    study_category=category,
                    dynasty_id=(
                        "eastern-han" if index == 0 else dynasty_ids[(index % 16) + 1]
                    ),
                    dynasty_qualifier=None,
                    composition_date=composition,
                    script="隶书",
                    background_zh=None,
                    background_en=None,
                    guide_zh="合成导读",
                    guide_en=None,
                    guide_people=[],
                    guide_objects=[],
                    review_state="reviewed",
                    review_note_en=None,
                    review_note_zh=None,
                    notes_zh=[],
                    notes_en=[],
                )
            )

        objects: list[Object] = []
        for index in range(200):
            if index == 0:
                object_id = "stele-cao-quan"
                work_id = "cao-quan-bei"
                title_zh = "曹全碑原石"
                title_en = "Original Stele of Cao Quan Bei"
                object_type = "original-stele"
            else:
                object_id = f"obj-{index:03d}"
                work_id = works[index % len(works)].id
                title_zh = f"实物{index:03d}"
                title_en = f"Object {index:03d}"
                object_type = "rubbing"
            objects.append(
                Object(
                    id=object_id,
                    work_id=work_id,
                    object_type=object_type,
                    title_zh=title_zh,
                    title_en=title_en,
                    production_date={},
                    catalog_number=None,
                    dimensions_raw=None,
                    dimensions_note=None,
                    survival_status="surviving",
                    collection_kind="collection-institution",
                    collection_place_id=places[index % len(places)].id,
                    collection_source_accessed_at=date(2026, 1, 1),
                    collection_assertion_as_of="2026",
                    collection_note_en=None,
                    collection_note_zh=None,
                    review_state="reviewed",
                    review_note_en=None,
                    review_note_zh=None,
                    notes_zh=[],
                    notes_en=[],
                )
            )

        sources = [
            Source(
                id="src-beilin-caoquan" if index == 0 else f"src-{index:03d}",
                kind="book" if index % 2 == 0 else "web",
                title=f"合成文献{index:03d}",
                publisher="合成出版社",
                url=None,
                publication_date="2026",
                accessed_at=date(2026, 1, 1),
                locator=f"卷{index % 10}",
                note=None,
            )
            for index in range(400)
        ]

        people = [
            Person(
                id="cai-xiang" if index == 0 else f"person-{index:03d}",
                title_zh="蔡襄" if index == 0 else f"人物{index:03d}",
                title_en="Cai Xiang" if index == 0 else f"Person {index:03d}",
                aliases=[],
                state="reviewed",
                dynasty_id="northern-song",
                dynasty_source=None,
                zh="合成简介",
                en="Synthetic biography",
                life_dates=None,
                notes_zh=[],
                notes_en=[],
            )
            for index in range(40)
        ]

        events = [
            ProvenanceEvent(
                id=f"event-{index:03d}",
                object_id=objects[index % len(objects)].id,
                type="出土",
                date={},
                place_id=places[index % len(places)].id,
                place_wording=None,
                reference_note=None,
                short_label=f"合成事件{index:03d}",
                summary_en=None,
                summary_zh="合成流传",
                certainty="documented",
            )
            for index in range(100)
        ]

        source_refs = [
            SourceRef(
                entity_type="work", entity_id="cao-quan-bei", source_id="src-beilin-caoquan"
            ),
            SourceRef(entity_type="work", entity_id="cao-quan-bei", source_id="src-001"),
            SourceRef(
                entity_type="place",
                entity_id="place-xian-beilin-museum",
                source_id="src-002",
            ),
            SourceRef(entity_type="person", entity_id="cai-xiang", source_id="src-003"),
        ]

        attributions = [
            Attribution(
                owner_type="work",
                work_id="work-001",
                object_id=None,
                role="calligrapher",
                name_zh="蔡襄",
                name_en="Cai Xiang",
                person_id="cai-xiang",
                certainty="documented",
                note_en=None,
                note_zh=None,
            )
        ]

        # 无 relationship() 时按外键依赖手工 flush，避免插入顺序错误。
        session.add_all(dynasties)
        session.flush()
        session.add_all(places)
        session.flush()
        session.add_all(works)
        session.flush()
        session.add_all(objects)
        session.flush()
        session.add_all(sources)
        session.flush()
        session.add_all(people)
        session.flush()
        session.add_all(events)
        session.flush()
        session.add_all(source_refs)
        session.flush()
        session.add_all(attributions)
        session.commit()
        print("T70 synthetic seed committed: 21 dynasties, 60 places, 180 works, "
              "200 objects, 400 sources, 40 people, 100 events")


if __name__ == "__main__":
    if not os.environ.get("DATABASE_URL"):
        raise SystemExit("DATABASE_URL is required")
    seed()
