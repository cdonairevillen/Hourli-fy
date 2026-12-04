import uuid
from datetime import datetime

from sqlmodel import Field, SQLModel

from app.models.common import TZDateTime, utc_now


class CategoryMember(SQLModel, table=True):
    """Persona asignada a una label: solo la ven las personas asignadas (y el dueño, que las ve
    todas). Una label sin filas aquí solo la ve el dueño. Sus sublabels van con ella."""

    __tablename__ = "category_members"

    category_id: uuid.UUID = Field(foreign_key="categories.id", primary_key=True)
    user_id: uuid.UUID = Field(foreign_key="users.id", primary_key=True, index=True)
    added_at: datetime = Field(default_factory=utc_now, sa_type=TZDateTime)
