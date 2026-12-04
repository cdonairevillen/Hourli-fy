"""Filtros del panel: de los parámetros de la URL a las condiciones del WHERE."""

import uuid
from dataclasses import dataclass, field
from datetime import date, timedelta

from fastapi import HTTPException, status
from sqlalchemy import ColumnElement, or_

from app.models import TimeEntry
from app.models.common import utc_now
from app.services.entries import LOCAL_TZ, local_day_start

# Periodos de 14 días seguidos, contados desde este sábado (hacia delante y hacia atrás): no
# dependen del mes, así que ningún día queda fuera. Misma fecha en frontend/src/lib/time.ts.
PERIOD_START = date(2026, 11, 7)
PERIOD_DAYS = 14


def period_containing(day: date) -> tuple[date, date]:
    """El periodo de 14 días que contiene ese día (primer y último día, ambos incluidos)."""
    # // redondea hacia abajo también con negativos: los días anteriores a PERIOD_START caen en
    # los periodos de antes, no en el primero.
    index = (day - PERIOD_START).days // PERIOD_DAYS
    start = PERIOD_START + timedelta(days=index * PERIOD_DAYS)
    return start, start + timedelta(days=PERIOD_DAYS - 1)


def current_period() -> tuple[date, date]:
    return period_containing(utc_now().astimezone(LOCAL_TZ).date())


def resolve_period(
    period: str | None, from_date: date | None, to_date: date | None
) -> tuple[date, date]:
    """`period=AAAA-MM-DD` (el periodo de 14 días que contiene ese día) o `from`/`to`; sin
    nada, el periodo actual."""
    if period is not None:
        if from_date is not None or to_date is not None:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT, "Usa period o from/to, no los dos"
            )
        try:
            day = date.fromisoformat(period)
        except ValueError:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT, "period debe ser una fecha AAAA-MM-DD"
            ) from None
        return period_containing(day)
    if from_date is None and to_date is None:
        return current_period()
    if from_date is None or to_date is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Indica from y to (o ninguno de los dos)"
        )
    if to_date < from_date:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "to es anterior a from")
    return from_date, to_date


@dataclass
class ReportFilters:
    """Filtros ya resueltos. Cada lista admite varios valores (vacía = sin filtrar) y los filtros
    distintos se combinan con AND."""

    from_date: date
    to_date: date
    user_ids: list[uuid.UUID] = field(default_factory=list)
    project_ids: list[uuid.UUID] = field(default_factory=list)
    category_ids: list[uuid.UUID] = field(default_factory=list)
    subcategory_ids: list[uuid.UUID] = field(default_factory=list)
    q: str | None = None

    def conditions(self, workspace_id: uuid.UUID) -> list[ColumnElement[bool]]:
        """El WHERE dinámico: solo se añade lo que llega.

        Solo cuentan registros terminados: el cronómetro en marcha aún no tiene duración.
        Un registro cuenta en el día en que empieza (regla de los periodos).
        """
        where: list[ColumnElement[bool]] = [
            TimeEntry.workspace_id == workspace_id,
            TimeEntry.end_at.is_not(None),
            TimeEntry.start_at >= local_day_start(self.from_date),
            TimeEntry.start_at < local_day_start(self.to_date + timedelta(days=1)),
        ]
        if self.user_ids:
            where.append(TimeEntry.user_id.in_(self.user_ids))
        if self.project_ids:
            where.append(TimeEntry.project_id.in_(self.project_ids))
        # Labels y sublabels son un árbol de casillas: entra lo que tenga una label marcada
        # (con cualquier sublabel o sin ella) O una sublabel marcada. Así se puede juntar
        # "toda la 3D" con "solo Fondos de 2D".
        labels = []
        if self.category_ids:
            labels.append(TimeEntry.category_id.in_(self.category_ids))
        if self.subcategory_ids:
            labels.append(TimeEntry.subcategory_id.in_(self.subcategory_ids))
        if labels:
            where.append(or_(*labels))
        if self.q:
            # autoescape: un "%" o "_" escrito por el usuario se busca tal cual, no como comodín.
            where.append(TimeEntry.title.icontains(self.q, autoescape=True))
        return where
