import uuid
from datetime import timedelta

from fastapi import APIRouter, HTTPException, status
from sqlmodel import Session, delete, select

from app.api.deps import CurrentUser, MemberAccess, OwnerAccess, SessionDep
from app.core.security import hash_invitation_token, new_invitation_token
from app.models import (
    Category,
    CategoryMember,
    Invitation,
    Membership,
    Project,
    ProjectMember,
    Subcategory,
    TimeEntry,
    User,
    Workspace,
)
from app.models.common import utc_now
from app.schemas import (
    InvitationCreate,
    InvitationCreated,
    InvitationRead,
    MemberAccessUpdate,
    MemberRead,
    WorkspaceCreate,
    WorkspaceRead,
    WorkspaceUpdate,
)
from app.services.access import grant_project, revoke_categories, revoke_projects
from app.services.ghosts import create_claim_invitation
from app.services.workspaces import (
    INVITATION_DAYS,
    ensure_can_own_another,
    invitation_read,
    workspace_read,
)

router = APIRouter(prefix="/workspaces", tags=["workspaces"])


@router.get("")
def list_my_workspaces(session: SessionDep, user: CurrentUser) -> list[WorkspaceRead]:
    """Espacios en los que soy miembro activo (propios e invitados, archivados incluidos)."""
    workspaces = session.exec(
        select(Workspace)
        .join(Membership, Membership.workspace_id == Workspace.id)
        .where(Membership.user_id == user.id, Membership.removed_at.is_(None))
        .order_by(Workspace.created_at)
    ).all()
    return [workspace_read(workspace, user.id) for workspace in workspaces]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_workspace(
    body: WorkspaceCreate, session: SessionDep, user: CurrentUser
) -> WorkspaceRead:
    """Crea un espacio del que soy dueño (y miembro). Máximo 5 propios sin archivar."""
    ensure_can_own_another(session, user.id)
    workspace = Workspace(name=body.name.strip(), owner_id=user.id)
    session.add(workspace)
    session.flush()
    session.add(Membership(workspace_id=workspace.id, user_id=user.id))
    session.commit()
    session.refresh(workspace)
    return workspace_read(workspace, user.id)


@router.patch("/{wid}")
def update_workspace(
    body: WorkspaceUpdate, session: SessionDep, access: OwnerAccess
) -> WorkspaceRead:
    """Renombrar, archivar/desarchivar o transferir la propiedad a otro miembro activo."""
    workspace = access.workspace
    new_owner_id = body.owner_id if body.owner_id is not None else workspace.owner_id
    archived = body.archived if body.archived is not None else workspace.archived

    if new_owner_id != workspace.owner_id:
        is_member = session.exec(
            select(Membership).where(
                Membership.workspace_id == workspace.id,
                Membership.user_id == new_owner_id,
                Membership.removed_at.is_(None),
            )
        ).first()
        if is_member is None:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT, "El nuevo dueño debe ser miembro del espacio"
            )
        if session.get_one(User, new_owner_id).is_ghost:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT, "Un usuario fantasma no puede ser el dueño"
            )
    # Pasa a contar en el límite de alguien si queda activo y cambia de dueño o se desarchiva.
    if not archived and (new_owner_id != workspace.owner_id or workspace.archived):
        ensure_can_own_another(session, new_owner_id)

    if new_owner_id != workspace.owner_id:
        # El dueño ve siempre todos los proyectos, aunque entrara invitado a uno solo.
        new_owner_membership = session.get_one(Membership, (workspace.id, new_owner_id))
        new_owner_membership.all_projects = True
        session.add(new_owner_membership)

    if body.name is not None:
        workspace.name = body.name.strip()
    workspace.archived = archived
    workspace.owner_id = new_owner_id
    session.add(workspace)
    session.commit()
    session.refresh(workspace)
    return workspace_read(workspace, access.user.id)


@router.get("/{wid}/members")
def list_members(session: SessionDep, access: MemberAccess) -> list[MemberRead]:
    """Miembros activos del espacio, el dueño primero."""
    rows = session.exec(
        select(Membership, User)
        .join(User, User.id == Membership.user_id)
        .where(Membership.workspace_id == access.workspace.id, Membership.removed_at.is_(None))
        .order_by(Membership.joined_at)
    ).all()
    granted = project_ids_by_user(session, access.workspace.id)
    members = [
        MemberRead(
            user_id=user.id,
            name=user.name,
            email=user.email,
            avatar_url=user.avatar_url,
            is_owner=user.id == access.workspace.owner_id,
            joined_at=membership.joined_at,
            all_projects=user.id == access.workspace.owner_id or membership.all_projects,
            project_ids=sorted(granted.get(user.id, []), key=str),
            is_ghost=user.is_ghost,
        )
        for membership, user in rows
    ]
    return sorted(members, key=lambda member: not member.is_owner)


def project_ids_by_user(session: Session, workspace_id: uuid.UUID) -> dict:
    """Accesos activos a proyectos del espacio, agrupados por usuario (una consulta para todos)."""
    rows = session.exec(
        select(ProjectMember.user_id, ProjectMember.project_id)
        .join(Project, Project.id == ProjectMember.project_id)
        .where(Project.workspace_id == workspace_id, ProjectMember.removed_at.is_(None))
    ).all()
    granted: dict[uuid.UUID, list[uuid.UUID]] = {}
    for user_id, project_id in rows:
        granted.setdefault(user_id, []).append(project_id)
    return granted


@router.put("/{wid}/members/{uid}/access", status_code=status.HTTP_204_NO_CONTENT)
def update_member_access(
    uid: uuid.UUID, body: MemberAccessUpdate, session: SessionDep, access: OwnerAccess
) -> None:
    """El dueño decide qué ve un miembro: todos los proyectos o solo los de la lista."""
    if uid == access.workspace.owner_id:
        raise HTTPException(status.HTTP_409_CONFLICT, "El dueño ve siempre todos los proyectos")
    membership = session.get(Membership, (access.workspace.id, uid))
    if membership is None or membership.removed_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Miembro no encontrado")
    wanted = set() if body.all_projects else set(body.project_ids)
    in_workspace = set(
        session.exec(
            select(Project.id).where(
                Project.workspace_id == access.workspace.id, Project.id.in_(wanted)
            )
        ).all()
    )
    if wanted - in_workspace:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Algún proyecto no es de este espacio"
        )
    membership.all_projects = body.all_projects
    session.add(membership)
    # Con "todos" la lista sobra: se vacía para que no reaparezca si luego se limita.
    revoke_projects(session, access.workspace.id, uid, keep=wanted)
    for project_id in wanted:
        grant_project(session, project_id, uid)
    session.commit()


@router.delete("/{wid}/members/{uid}", status_code=status.HTTP_204_NO_CONTENT)
def remove_member(uid: uuid.UUID, session: SessionDep, access: MemberAccess) -> None:
    """Salir del espacio (uid = yo) o expulsar a alguien (solo el dueño).

    No se borra la fila: se marca `removed_at` para que sus horas sigan en los informes.
    """
    is_self = uid == access.user.id
    if not is_self and not access.is_owner:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Solo el dueño puede expulsar miembros")
    if uid == access.workspace.owner_id:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "El dueño no puede salir: transfiere antes el espacio o archívalo",
        )
    membership = (
        access.membership
        if is_self
        else session.exec(
            select(Membership).where(
                Membership.workspace_id == access.workspace.id,
                Membership.user_id == uid,
                Membership.removed_at.is_(None),
            )
        ).first()
    )
    if membership is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Miembro no encontrado")
    membership.removed_at = utc_now()
    session.add(membership)
    # Si vuelve con otro link, solo recupera lo que diga ese link.
    revoke_projects(session, access.workspace.id, membership.user_id)
    revoke_categories(session, access.workspace.id, membership.user_id)
    session.commit()


@router.get("/{wid}/invitations")
def list_invitations(session: SessionDep, access: OwnerAccess) -> list[InvitationRead]:
    """Links del espacio, los más recientes primero (también caducados y revocados)."""
    invitations = session.exec(
        select(Invitation)
        .where(Invitation.workspace_id == access.workspace.id)
        .order_by(Invitation.created_at.desc())
    ).all()
    projects = {
        project.id: project
        for project in session.exec(
            select(Project).where(Project.workspace_id == access.workspace.id)
        ).all()
    }
    claim_ids = {invitation.claim_user_id for invitation in invitations} - {None}
    claim_names = {
        user.id: user.name
        for user in session.exec(select(User).where(User.id.in_(claim_ids))).all()
    }
    return [
        invitation_read(
            invitation,
            access.workspace,
            projects.get(invitation.project_id),
            claim_names.get(invitation.claim_user_id),
        )
        for invitation in invitations
    ]


@router.post("/{wid}/invitations", status_code=status.HTTP_201_CREATED)
def create_invitation(
    body: InvitationCreate, session: SessionDep, access: OwnerAccess
) -> InvitationCreated:
    """Crea un link que caduca a los 10 días, al espacio entero o solo a un proyecto.

    El token solo se ve en esta respuesta.
    """
    if access.workspace.archived:
        raise HTTPException(status.HTTP_409_CONFLICT, "El espacio está archivado")
    project = None
    if body.project_id is not None:
        project = session.get(Project, body.project_id)
        if project is None or project.workspace_id != access.workspace.id:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT, "El proyecto no es de este espacio"
            )
        if project.archived:
            raise HTTPException(status.HTTP_409_CONFLICT, "El proyecto está archivado")
    token = new_invitation_token()
    invitation = Invitation(
        workspace_id=access.workspace.id,
        token_hash=hash_invitation_token(token),
        created_by=access.user.id,
        expires_at=utc_now() + timedelta(days=INVITATION_DAYS),
        max_uses=body.max_uses,
        project_id=body.project_id,
    )
    session.add(invitation)
    session.commit()
    session.refresh(invitation)
    read = invitation_read(invitation, access.workspace, project)
    return InvitationCreated(**read.model_dump(), token=token)


@router.post("/{wid}/members/{uid}/claim-link", status_code=status.HTTP_201_CREATED)
def create_claim_link(
    uid: uuid.UUID, session: SessionDep, access: OwnerAccess
) -> InvitationCreated:
    """Link de un solo uso para que una persona reclame las horas de un usuario fantasma."""
    membership = session.get(Membership, (access.workspace.id, uid))
    ghost = session.get(User, uid)
    if membership is None or membership.removed_at is not None or ghost is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Miembro no encontrado")
    invitation, token = create_claim_invitation(session, access.workspace, ghost, access.user.id)
    read = invitation_read(invitation, access.workspace, None, ghost.name)
    return InvitationCreated(**read.model_dump(), token=token)


@router.delete("/{wid}/invitations/{invitation_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_invitation(invitation_id: uuid.UUID, session: SessionDep, access: OwnerAccess) -> None:
    """Revoca un link: deja de servir aunque no haya caducado."""
    invitation = session.get(Invitation, invitation_id)
    if invitation is None or invitation.workspace_id != access.workspace.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Invitación no encontrada")
    if invitation.revoked_at is None:
        invitation.revoked_at = utc_now()
        session.add(invitation)
        session.commit()


@router.delete("/{wid}", status_code=status.HTTP_204_NO_CONTENT)
def delete_workspace(session: SessionDep, access: OwnerAccess) -> None:
    """Borra el espacio de verdad, con todo lo suyo, solo si no tiene ninguna tarea registrada.

    Con horas no se borra (son datos de otras personas): se archiva.
    """
    workspace = access.workspace
    has_entries = session.exec(
        select(TimeEntry.id).where(TimeEntry.workspace_id == workspace.id).limit(1)
    ).first()
    if has_entries is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Tiene horas registradas: no se puede borrar, archívalo"
        )
    project_ids = select(Project.id).where(Project.workspace_id == workspace.id)
    category_ids = select(Category.id).where(Category.workspace_id == workspace.id)
    # En orden: primero lo que apunta a otras tablas (claves foráneas), al final el espacio.
    session.exec(delete(Invitation).where(Invitation.workspace_id == workspace.id))
    session.exec(delete(ProjectMember).where(ProjectMember.project_id.in_(project_ids)))
    session.exec(delete(CategoryMember).where(CategoryMember.category_id.in_(category_ids)))
    session.exec(delete(Subcategory).where(Subcategory.category_id.in_(category_ids)))
    session.exec(delete(Category).where(Category.workspace_id == workspace.id))
    session.exec(delete(Project).where(Project.workspace_id == workspace.id))
    session.exec(delete(Membership).where(Membership.workspace_id == workspace.id))
    session.delete(workspace)
    session.commit()
