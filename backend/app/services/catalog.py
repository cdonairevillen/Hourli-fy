"""Colores del catálogo."""

import uuid

from sqlalchemy import func
from sqlmodel import Session, select

from app.models import Category

# Los 8 colores que ofrece el front al elegir color de un proyecto o una label, en su orden
# (frontend/src/lib/palette.ts). La API acepta cualquier #RRGGBB.
CATALOG_PALETTE = [
    "#2a78d6",
    "#eb6834",
    "#1baf7a",
    "#eda100",
    "#e87ba4",
    "#008300",
    "#4a3aa7",
    "#e34948",
]


def next_label_color(session: Session, workspace_id: uuid.UUID) -> str:
    """El siguiente color de la paleta según cuántas labels tiene ya el espacio: así dos labels
    creadas seguidas no salen del mismo color."""
    count = session.exec(
        select(func.count()).select_from(Category).where(Category.workspace_id == workspace_id)
    ).one()
    return CATALOG_PALETTE[count % len(CATALOG_PALETTE)]
