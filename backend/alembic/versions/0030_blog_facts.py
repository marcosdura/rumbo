"""blog facts

blog_posts: la ficha técnica de la nota (facts), su autor y el token para
compartir la vista previa de un borrador.

Revision ID: 0030
Revises: 0029
Create Date: 2026-12-09 15:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = '0030'
down_revision: Union[str, Sequence[str], None] = '0029'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('blog_posts') as batch:
        batch.add_column(sa.Column('facts', sa.JSON(), nullable=True))
        batch.add_column(sa.Column('author', sa.String(length=80), nullable=True))
        batch.add_column(sa.Column('preview_token', sa.String(length=40), nullable=True))
        batch.create_unique_constraint('uq_blog_posts_preview_token', ['preview_token'])


def downgrade() -> None:
    with op.batch_alter_table('blog_posts') as batch:
        batch.drop_constraint('uq_blog_posts_preview_token', type_='unique')
        batch.drop_column('preview_token')
        batch.drop_column('author')
        batch.drop_column('facts')
