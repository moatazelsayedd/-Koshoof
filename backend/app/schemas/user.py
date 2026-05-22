from uuid import UUID
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, EmailStr, field_validator
from app.models.user import UserRole


def _validate_password_strength(password: str) -> str:
    import re
    msg = (
        "Password must be at least 8 characters and include "
        "at least one uppercase letter, one lowercase letter, and one digit."
    )
    if len(password) < 8:
        raise ValueError(msg)
    if not re.search(r"[A-Z]", password):
        raise ValueError(msg)
    if not re.search(r"[a-z]", password):
        raise ValueError(msg)
    if not re.search(r"\d", password):
        raise ValueError(msg)
    return password


class UserBase(BaseModel):
    full_name: str
    email:     EmailStr
    role:      UserRole
    is_active: bool = True


class UserCreate(UserBase):
    password: str

    @field_validator("password")
    @classmethod
    def check_password(cls, v: str) -> str:
        return _validate_password_strength(v)


class UserUpdate(BaseModel):
    full_name:        Optional[str]       = None
    email:            Optional[EmailStr]  = None
    role:             Optional[UserRole]  = None
    is_active:        Optional[bool]      = None
    password:         Optional[str]       = None
    current_password: Optional[str]       = None
    bio:              Optional[str]       = None

    @field_validator("password")
    @classmethod
    def check_password(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        return _validate_password_strength(v)


class UserOut(UserBase):
    id:         UUID
    created_at: datetime
    photo_url:  Optional[str] = None
    bio:        Optional[str] = None

    @field_validator("role", mode="before")
    @classmethod
    def coerce_role(cls, v):
        if isinstance(v, str):
            return UserRole(v)
        return v

    model_config = {"from_attributes": True}