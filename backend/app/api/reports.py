"""Panel del dueño: totales y registros de todo el espacio, con filtros.

Todo se resuelve en SQL (WHERE dinámico + GROUP BY): Postgres suma, Python solo da forma.
"""

import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import String, cast, func, null
from sqlmodel import select

from app.api.deps import OwnerAccess, SessionDep
from app.models import Category, Project, Subcategory, TimeEntry, User
from app.schemas import (
    BreakdownGroup,
    CategoryTotal,
    DayGroupTotal,
    DayTotal,
    ProjectTotal,
    ReportBreakdown,
    ReportDimension,
    ReportEntriesPage,
    ReportEntry,
    ReportSummary,
    UserTotal,
)
from app.services.entries import LOCAL_TZ, entry_read
from app.services.reports import ReportFilters, resolve_period

router = APIRouter(prefix="/workspaces/{wid}/reports", tags=["reports"])

# Segundos de un registro (terminado), calculados en Postgres.
DURATION = func.extract("epoch", TimeEntry.end_at - TimeEntry.start_at)
TOTAL = func.coalesce(func.sum(DURATION), 0)


def get_report_filters(
    period: Annotated[
        str | None, Query(description="Periodo de 14 días que contiene este día (AAAA-MM-DD)")
    ] = None,
    from_date: Annotated[date | None, Query(alias="from")] = None,
    to_date: Annotated[date | None, Query(alias="to")] = None,
    # Cada uno admite varios valores repitiendo el parámetro: ?user_id=a&user_id=b.
    user_id: Annotated[list[uuid.UUID], Query()] = [],  # noqa: B006 (FastAPI no la muta)
    project_id: Annotated[list[uuid.UUID], Query()] = [],  # noqa: B006
    category_id: Annotated[list[uuid.UUID], Query()] = [],  # noqa: B006
    subcategory_id: Annotated[list[uuid.UUID], Query()] = [],  # noqa: B006
    q: Annotated[str | None, Query(max_length=200, description="Texto en el título")] = None,
) -> ReportFilters:
    """Los filtros de la URL, comunes a todas las rutas del panel."""
    start, end = resolve_period(period, from_date, to_date)
    return ReportFilters(
        from_date=start,
        to_date=end,
        user_ids=user_id,
        project_ids=project_id,
        category_ids=category_id,
        subcategory_ids=subcategory_id,
        q=q.strip() if q else None,
    )


Filters = Annotated[ReportFilters, Depends(get_report_filters)]


@router.get("/summary")
def report_summary(session: SessionDep, access: OwnerAccess, filters: Filters) -> ReportSummary:
    """Total del grupo filtrado y desgloses por trabajador, proyecto, label y día."""
    where = filters.conditions(access.workspace.id)

    count, total = session.exec(select(func.count(), TOTAL).where(*where)).one()

    by_user = session.exec(
        select(User.id, User.name, TOTAL)
        .join(User, User.id == TimeEntry.user_id)
        .where(*where)
        .group_by(User.id, User.name)
        .order_by(TOTAL.desc(), User.name)
    ).all()
    by_project = session.exec(
        select(Project.id, Project.name, Project.color, TOTAL)
        .join(Project, Project.id == TimeEntry.project_id)
        .where(*where)
        .group_by(Project.id, Project.name, Project.color)
        .order_by(TOTAL.desc(), Project.name)
    ).all()
    by_category = session.exec(
        select(Category.id, Category.name, TOTAL)
        .join(Category, Category.id == TimeEntry.category_id)
        .where(*where)
        .group_by(Category.id, Category.name)
        .order_by(TOTAL.desc(), Category.name)
    ).all()
    # Día en hora de España: timezone() convierte el instante UTC a la hora local.
    local_day = func.date(func.timezone(str(LOCAL_TZ), TimeEntry.start_at))
    by_day = session.exec(
        select(local_day, TOTAL).where(*where).group_by(local_day).order_by(local_day)
    ).all()

    return ReportSummary(
        from_date=filters.from_date,
        to_date=filters.to_date,
        total_seconds=int(total),
        entry_count=count,
        by_user=[UserTotal(user_id=i, name=n, total_seconds=int(t)) for i, n, t in by_user],
        by_project=[
            ProjectTotal(project_id=i, name=n, color=c, total_seconds=int(t))
            for i, n, c, t in by_project
        ],
        by_category=[
            CategoryTotal(category_id=i, name=n, total_seconds=int(t)) for i, n, t in by_category
        ],
        by_day=[DayTotal(day=d, total_seconds=int(t)) for d, t in by_day],
    )


# Cada forma de agrupar: (clave, nombre, color). Las claves van como texto para que las de
# sublabel puedan ser "<label>:" cuando el registro no tiene sublabel.
DIMENSIONS = {
    "project": (cast(Project.id, String), Project.name, Project.color),
    "user": (cast(User.id, String), User.name, None),
    "category": (cast(Category.id, String), Category.name, Category.color),
    "subcategory": (
        func.coalesce(
            cast(TimeEntry.subcategory_id, String),
            func.concat(cast(TimeEntry.category_id, String), ":"),
        ),
        func.concat(Category.name, " › ", func.coalesce(Subcategory.name, "sin sublabel")),
        # El de su label: el front lo aclara en tonos para cada sublabel.
        Category.color,
    ),
}


@router.get("/breakdown")
def report_breakdown(
    session: SessionDep,
    access: OwnerAccess,
    filters: Filters,
    group_by: ReportDimension = "project",
    then_by: ReportDimension | None = None,
) -> ReportBreakdown:
    """Horas agrupadas por proyecto, persona, label o sublabel (y, opcionalmente, un segundo
    nivel dentro de cada grupo), más las horas de cada grupo por día para apilar las barras."""
    if then_by == group_by:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "El segundo nivel tiene que ser otro"
        )
    where = filters.conditions(access.workspace.id)

    def joined(*columns):
        """SELECT de esas columnas con las cuatro tablas unidas siempre: así cualquier
        agrupación sirve con la misma consulta."""
        return (
            select(*columns)
            .select_from(TimeEntry)
            .join(Project, Project.id == TimeEntry.project_id)
            .join(User, User.id == TimeEntry.user_id)
            .join(Category, Category.id == TimeEntry.category_id)
            .outerjoin(Subcategory, Subcategory.id == TimeEntry.subcategory_id)
            .where(*where)
        )

    levels = [DIMENSIONS[group_by]] + ([DIMENSIONS[then_by]] if then_by else [])
    columns = []
    grouping = []
    # Con nombre propio cada columna: si no, dos cast(... AS VARCHAR) se confunden en la fila.
    for level, (key, name, color) in enumerate(levels):
        columns += [
            key.label(f"key{level}"),
            name.label(f"name{level}"),
            (color if color is not None else null()).label(f"color{level}"),
        ]
        grouping += [key, name] + ([color] if color is not None else [])
    rows = session.exec(
        joined(*columns, TOTAL.label("total"), func.count().label("count")).group_by(*grouping)
    ).all()

    # El GROUP BY da filas planas (grupo, subgrupo): aquí se montan en árbol.
    groups: dict[str, BreakdownGroup] = {}
    for row in rows:
        total, count = int(row[-2]), row[-1]
        group = groups.setdefault(
            row[0],
            BreakdownGroup(key=row[0], name=row[1], color=row[2], total_seconds=0, entry_count=0),
        )
        group.total_seconds += total
        group.entry_count += count
        if then_by:
            group.children.append(
                BreakdownGroup(
                    key=row[3], name=row[4], color=row[5], total_seconds=total, entry_count=count
                )
            )
    ordered = sorted(groups.values(), key=lambda g: (-g.total_seconds, g.name))
    for group in ordered:
        group.children.sort(key=lambda g: (-g.total_seconds, g.name))

    local_day = func.date(func.timezone(str(LOCAL_TZ), TimeEntry.start_at))
    first_key = levels[0][0]
    by_day = session.exec(
        joined(local_day, first_key.label("key"), TOTAL)
        .group_by(local_day, first_key)
        .order_by(local_day)
    ).all()

    return ReportBreakdown(
        group_by=group_by,
        then_by=then_by,
        groups=ordered,
        by_day=[DayGroupTotal(day=d, key=k, total_seconds=int(t)) for d, k, t in by_day],
    )


@router.get("/entries")
def report_entries(
    session: SessionDep,
    access: OwnerAccess,
    filters: Filters,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> ReportEntriesPage:
    """Registros que cumplen los filtros, los más recientes primero, paginados."""
    where = filters.conditions(access.workspace.id)
    total = session.exec(select(func.count()).select_from(TimeEntry).where(*where)).one()
    rows = session.exec(
        select(TimeEntry, User.name)
        .join(User, User.id == TimeEntry.user_id)
        .where(*where)
        # Desempate estable (mismo inicio): por nombre y luego id, para que paginar no repita.
        .order_by(TimeEntry.start_at.desc(), User.name, TimeEntry.id)
        .offset(offset)
        .limit(limit)
    ).all()
    items = [
        ReportEntry(**entry_read(entry).model_dump(), user_id=entry.user_id, user_name=name)
        for entry, name in rows
    ]
    return ReportEntriesPage(total=total, items=items)
