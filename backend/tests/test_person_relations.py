"""星图只读接口。用独立的合成关系检查来源键、方向与批量取数。"""

from datetime import date
from unittest.mock import Mock

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.main import app, get_session
from app.models import PersonRelation, Source


def test_person_relations_require_sources_and_keep_direction():
    db = Mock(spec=Session)
    db.scalars.return_value = [
        PersonRelation(from_id="a", to_id="b", type="model", state="draft", label_zh="取法"),
        PersonRelation(from_id="a", to_id="b", type="exchange", state="reviewed"),
        PersonRelation(from_id="b", to_id="a", type="model", state="reviewed"),
    ]

    def batch(statement):
        params = statement.compile().params
        assert "relation" in params.values()
        assert ["a->b:model", "a->b:exchange", "b->a:model"] in params.values()
        source = Source(id="s", kind="book", title="合成文献", accessed_at=date(2026, 1, 1))
        return Mock(all=lambda: [("a->b:model", source)])

    db.execute.side_effect = batch
    app.dependency_overrides[get_session] = lambda: db
    try:
        response = TestClient(app).get("/api/person-relations")
    finally:
        del app.dependency_overrides[get_session]
    assert response.status_code == 200
    [relation] = response.json()
    assert (relation["from_id"], relation["to_id"], relation["type"]) == ("a", "b", "model")
    assert relation["state"] == "draft"
    assert relation["label_zh"] == "取法"
    assert [item["id"] for item in relation["sources"]] == ["s"]
    db.scalars.assert_called_once()
    db.execute.assert_called_once()
