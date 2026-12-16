"""los avisos sobre un lugar llevan los datos marcados en una lista

"Falta un dato" y "Un dato está mal" (reports.py): los datos elegidos van en
items. Y la misma persona puede tener abierto un aviso de cada uno.

Revision ID: 0033
Revises: 0032
Create Date: 2026-12-16 12:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = '0033'
down_revision: Union[str, Sequence[str], None] = '0032'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

OPEN = sa.text("status = 'open'")


def _index(columns):
    op.drop_index("uq_report_open", table_name="reports", postgresql_where=OPEN, sqlite_where=OPEN)
    op.create_index("uq_report_open", "reports", columns, unique=True, postgresql_where=OPEN, sqlite_where=OPEN)


def upgrade() -> None:
    op.add_column("reports", sa.Column("items", sa.JSON(), nullable=True))
    _index(["reporter_email", "target_kind", "target_id", "reason"])


def downgrade() -> None:
    # El índice de antes admite un solo aviso abierto por persona y lugar.
    op.execute("DELETE FROM reports WHERE reason IN ('missing_info', 'wrong_info')")
    _index(["reporter_email", "target_kind", "target_id"])
    op.drop_column("reports", "items")
