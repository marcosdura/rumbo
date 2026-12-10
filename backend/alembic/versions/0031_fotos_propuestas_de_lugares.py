"""fotos propuestas de lugares

Un lugar publicado sin fotos: cualquier usuario logueado puede proponer las
primeras, que pasan por revisión (item_photos.propose_spot_photos). Mientras
esperan viven en item_photos sin ningún destino (ni ruta, ni sector, ni vía,
ni reseña): la foto es del lugar mismo. Al aprobarse pasan a spot_images.
La restricción pasa de "exactamente uno" a "a lo sumo uno".

Revision ID: 0031
Revises: 0030
Create Date: 2026-12-10 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = '0031'
down_revision: Union[str, Sequence[str], None] = '0030'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TARGETS = ("(CASE WHEN trekking_route_id IS NULL THEN 0 ELSE 1 END)"
           " + (CASE WHEN climbing_sector_id IS NULL THEN 0 ELSE 1 END)"
           " + (CASE WHEN climbing_route_id IS NULL THEN 0 ELSE 1 END)"
           " + (CASE WHEN review_id IS NULL THEN 0 ELSE 1 END)")


def upgrade() -> None:
    # batch: SQLite no cambia restricciones en el lugar (recrea la tabla).
    with op.batch_alter_table("item_photos") as batch:
        batch.drop_constraint("item_photos_one_target", type_="check")
        batch.create_check_constraint("item_photos_one_target", TARGETS + " <= 1")


def downgrade() -> None:
    op.execute(
        "DELETE FROM item_photos WHERE trekking_route_id IS NULL AND climbing_sector_id IS NULL"
        " AND climbing_route_id IS NULL AND review_id IS NULL"
    )
    with op.batch_alter_table("item_photos") as batch:
        batch.drop_constraint("item_photos_one_target", type_="check")
        batch.create_check_constraint("item_photos_one_target", TARGETS + " = 1")
