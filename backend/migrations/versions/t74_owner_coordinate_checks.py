"""owner_type 与归属列一致、经纬度范围约束 (T74)

Revision ID: t74_owner_coordinate_checks
Revises: t73_lookup_indexes
Create Date: 2026-12-10

attributions 与 claims 此前只要求 work_id / object_id 恰好一列非空，却不检查
owner_type 与那一列是否对应。owner_type='work' 而 object_id 非空的行可以写入，
但接口按 owner_type 与对应列同时过滤，这样的行在任何详情里都查不到。
places 的经纬度也没有范围检查，超出 [-180, 180] / [-90, 90] 的坐标会进入地图
数据。

本迁移新增三个 CHECK 约束，全部以 NOT VALID 创建：已有数据行不被扫描，存量
违规行不会让迁移失败；从创建之时起写入或更新的行都受检查。核实存量数据后可
执行下列语句把约束转为完全生效（存量有违规行时它们会报错并指出表名）：

    ALTER TABLE attributions VALIDATE CONSTRAINT attributions_owner_matches_column_check;
    ALTER TABLE claims        VALIDATE CONSTRAINT claims_owner_matches_column_check;
    ALTER TABLE places       VALIDATE CONSTRAINT places_coordinate_range_check;

回退只删除这三个约束，不改动任何列或数据行。
"""

from typing import Sequence, Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "t74_owner_coordinate_checks"
down_revision: Union[str, Sequence[str], None] = "t73_lookup_indexes"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _owner_matches_column(table: str, name: str) -> str:
    return (
        f"ALTER TABLE {table} ADD CONSTRAINT {name} CHECK ("
        "(owner_type = 'work' AND work_id IS NOT NULL AND object_id IS NULL)"
        " OR (owner_type = 'object' AND object_id IS NOT NULL AND work_id IS NULL)"
        ") NOT VALID"
    )


def upgrade() -> None:
    """新增三个约束，NOT VALID：不扫描存量数据。"""
    op.execute(
        _owner_matches_column("attributions", "attributions_owner_matches_column_check")
    )
    op.execute(_owner_matches_column("claims", "claims_owner_matches_column_check"))
    op.execute(
        "ALTER TABLE places ADD CONSTRAINT places_coordinate_range_check CHECK ("
        "(longitude IS NULL OR longitude BETWEEN -180 AND 180)"
        " AND (latitude IS NULL OR latitude BETWEEN -90 AND 90)"
        ") NOT VALID"
    )


def downgrade() -> None:
    """删除本次新增的三个约束；表结构与数据行不受影响。"""
    op.drop_constraint("places_coordinate_range_check", "places", type_="check")
    op.drop_constraint("claims_owner_matches_column_check", "claims", type_="check")
    op.drop_constraint(
        "attributions_owner_matches_column_check", "attributions", type_="check"
    )
