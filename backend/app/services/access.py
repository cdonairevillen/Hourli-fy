"""Acceso a proyectos (y a labels) dentro de un espacio.

Un miembro ve todos los proyectos del espacio (`membership.all_projects`, lo normal y siempre en
el dueño) o solo los que tiene en `project_members` (entró con una invitación a un proyecto).
"""

import uuid

from fastapi import HTTPException, status
from sqlmodel import Session, delete, select

from app.models import (
    Category,
    CategoryMember,
    Membership,
    Project,
    ProjectMember,
    TimeEntry,
    Workspace,
)
from app.models.common import utc_now


def has_all_projects(workspace: Workspace, membership: Membership) -> bool:
    return workspace.owner_id == membership.user_id or membership.all_projects


def granted_project_ids(session: Session, workspace_id: uuid.UUID, user_id: uuid.UUID) -> set:
    """Proyectos del espacio con acceso activo en project_members para ese usuario."""
    return set(
        session.exec(
            select(ProjectMember.project_id)
            .join(Project, Project.id == ProjectMember.project_id)
            .where(
                Project.workspace_id == workspace_id,
                ProjectMember.user_id == user_id,
                ProjectMember.removed_at.is_(None),
            )
        ).all()
    )


def accessible_project_ids(
    session: Session, workspace: Workspace, membership: Membership
) -> set | None:
    """Ids de los proyectos que puede ver; None = todos (presentes y futuros)."""
    if has_all_projects(workspace, membership):
        return None
    return granted_project_ids(session, workspace.id, membership.user_id)


def can_access_project(
    session: Session, workspace: Workspace, membership: Membership, project_id: uuid.UUID
) -> bool:
    allowed = accessible_project_ids(session, workspace, membership)
    return allowed is None or project_id in allowed


def ensure_project_access(
    session: Session, workspace: Workspace, membership: Membership, project_id: uuid.UUID
) -> None:
    """404 (como un proyecto que no existe) si el miembro no tiene acceso a ese proyecto."""
    if not can_access_project(session, workspace, membership, project_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Proyecto no encontrado")


def grant_project(session: Session, project_id: uuid.UUID, user_id: uuid.UUID) -> None:
    """Da (o devuelve) el acceso a un proyecto. Hace falta commit después."""
    row = session.get(ProjectMember, (project_id, user_id))
    if row is None:
        session.add(ProjectMember(project_id=project_id, user_id=user_id))
    elif row.removed_at is not None:
        row.removed_at = None
        row.added_at = utc_now()
        session.add(row)


def revoke_projects(
    session: Session, workspace_id: uuid.UUID, user_id: uuid.UUID, keep: set | None = None
) -> None:
    """Quita los accesos a proyectos del espacio, salvo los de `keep`. Hace falta commit después."""
    rows = session.exec(
        select(ProjectMember)
        .join(Project, Project.id == ProjectMember.project_id)
        .where(
            Project.workspace_id == workspace_id,
            ProjectMember.user_id == user_id,
            ProjectMember.removed_at.is_(None),
        )
    ).all()
    for row in rows:
        if keep is None or row.project_id not in keep:
            row.removed_at = utc_now()
            session.add(row)


# --- Labels asignadas a personas ---


def category_user_ids(session: Session, workspace_id: uuid.UUID) -> dict:
    """Personas asignadas a cada label del espacio (una consulta para todas). Una label que no
    aparece no tiene a nadie asignado: es para todos."""
    rows = session.exec(
        select(CategoryMember.category_id, CategoryMember.user_id)
        .join(Category, Category.id == CategoryMember.category_id)
        .where(Category.workspace_id == workspace_id)
    ).all()
    assigned: dict[uuid.UUID, list[uuid.UUID]] = {}
    for category_id, user_id in rows:
        assigned.setdefault(category_id, []).append(user_id)
    return assigned


def can_use_category(
    session: Session, workspace: Workspace, user_id: uuid.UUID, category_id: uuid.UUID
) -> bool:
    """El dueño usa todas; los demás, las que no tienen a nadie asignado o las que tienen a él."""
    if workspace.owner_id == user_id:
        return True
    assigned = set(
        session.exec(
            select(CategoryMember.user_id).where(CategoryMember.category_id == category_id)
        ).all()
    )
    return not assigned or user_id in assigned


def revoke_categories(session: Session, workspace_id: uuid.UUID, user_id: uuid.UUID) -> None:
    """Quita a la persona de todas las labels del espacio (al salir o ser expulsada). Hace falta
    commit después."""
    session.exec(
        delete(CategoryMember).where(
            CategoryMember.user_id == user_id,
            CategoryMember.category_id.in_(
                select(Category.id).where(Category.workspace_id == workspace_id)
            ),
        )
    )


def transfer_categories(
    session: Session, workspace_id: uuid.UUID, from_user_id: uuid.UUID, to_user_id: uuid.UUID
) -> None:
    """Pasa las labels asignadas de una persona a otra (al reclamar un fantasma). Hace falta
    commit después."""
    assigned = category_user_ids(session, workspace_id)
    for category_id, user_ids in assigned.items():
        if from_user_id in user_ids and to_user_id not in user_ids:
            session.add(CategoryMember(category_id=category_id, user_id=to_user_id))
    revoke_categories(session, workspace_id, from_user_id)


def replace_category_users(
    session: Session, workspace_id: uuid.UUID, category_id: uuid.UUID, user_ids: set
) -> None:
    """Sustituye las personas asignadas a una label (vacío = todo el mundo). 422 si alguna no es
    miembro activo del espacio. Hace falta commit después."""
    members = set(
        session.exec(
            select(Membership.user_id).where(
                Membership.workspace_id == workspace_id,
                Membership.user_id.in_(user_ids),
                Membership.removed_at.is_(None),
            )
        ).all()
    )
    if user_ids - members:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Alguna persona no es miembro del espacio"
        )
    # Son solo permisos, no registros: se borran las filas y se escriben las nuevas.
    session.exec(delete(CategoryMember).where(CategoryMember.category_id == category_id))
    for user_id in user_ids:
        session.add(CategoryMember(category_id=category_id, user_id=user_id))


def assign_categories_from_history(session: Session, workspace: Workspace) -> int:
    """Asigna a cada miembro activo (menos el dueño, que ya usa todas) las labels con las que ya
    tiene horas en el espacio. Solo añade: no quita a nadie. Devuelve cuántas asignaciones son
    nuevas. Hace falta commit después.

    Ojo: una label que estaba abierta (sin nadie) pasa a ser solo de quienes la han usado.
    """
    used = session.exec(
        select(TimeEntry.category_id, TimeEntry.user_id)
        .join(
            Membership,
            (Membership.workspace_id == TimeEntry.workspace_id)
            & (Membership.user_id == TimeEntry.user_id),
        )
        .where(
            TimeEntry.workspace_id == workspace.id,
            TimeEntry.user_id != workspace.owner_id,
            Membership.removed_at.is_(None),
        )
        .distinct()
    ).all()
    assigned = category_user_ids(session, workspace.id)
    added = 0
    for category_id, user_id in used:
        if user_id not in assigned.get(category_id, []):
            session.add(CategoryMember(category_id=category_id, user_id=user_id))
            added += 1
    return added
