"""blog post spots

blog_post_spots: qué lugares nombra cada nota del blog ("Aparece en estas
guías"), sacado del JSON de cada nota. Se llena con las notas que ya hay.

Revision ID: 0029
Revises: 0028
Create Date: 2026-12-09 12:00:00.000000

"""
import json
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = '0029'
down_revision: Union[str, Sequence[str], None] = '0028'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _load(value):
    if isinstance(value, str):
        try:
            return json.loads(value)
        except ValueError:
            return None
    return value


def upgrade() -> None:
    op.create_table(
        'blog_post_spots',
        sa.Column('post_id', sa.Integer(), nullable=False),
        sa.Column('spot_id', sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(['post_id'], ['blog_posts.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('post_id', 'spot_id'),
    )
    op.create_index(op.f('ix_blog_post_spots_spot_id'), 'blog_post_spots', ['spot_id'], unique=False)

    # Las notas que ya existen: lo mismo que blog.spot_ids, sin importar la app.
    conn = op.get_bind()
    rows = []
    for post_id, map_, blocks in conn.execute(sa.text("SELECT id, map, blocks FROM blog_posts")):
        map_, blocks = _load(map_) or {}, _load(blocks) or []
        ids = [p.get("spot_id") for p in map_.get("points", []) if isinstance(p, dict) and p.get("spot_id")]
        ids += [b.get("spot_id") for b in blocks if isinstance(b, dict) and b.get("type") == "spot" and b.get("spot_id")]
        rows += [{"post_id": post_id, "spot_id": spot_id} for spot_id in dict.fromkeys(ids)]
    if rows:
        op.bulk_insert(sa.table('blog_post_spots', sa.column('post_id', sa.Integer), sa.column('spot_id', sa.Integer)), rows)


def downgrade() -> None:
    op.drop_index(op.f('ix_blog_post_spots_spot_id'), table_name='blog_post_spots')
    op.drop_table('blog_post_spots')
