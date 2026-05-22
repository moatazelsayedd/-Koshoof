import re
from typing import Optional
from pydantic import BaseModel, EmailStr, field_validator

from app.schemas.user import UserOut
from app.models.user import UserRole

_PASSWORD_RULES = (
    "Password must be at least 8 characters and include "
    "at least one uppercase letter, one lowercase letter, and one digit."
)

def validate_password_strength(password: str) -> str:
    if len(password) < 8:
        raise ValueError(_PASSWORD_RULES)
    if not re.search(r"[A-Z]", password):
        raise ValueError(_PASSWORD_RULES)
    if not re.search(r"[a-z]", password):
        raise ValueError(_PASSWORD_RULES)
    if not re.search(r"\d", password):
        raise ValueError(_PASSWORD_RULES)
    return password


class LoginRequest(BaseModel):
    email:    str
    password: str


class TokenResponse(BaseModel):
    access_token:  str
    refresh_token: str | None = None
    token_type:    str = "bearer"
    user:          UserOut


class RefreshTokenRequest(BaseModel):
    refresh_token: str


class RegisterRequest(BaseModel):
    full_name: str
    email:     EmailStr
    password:  str
    role:      UserRole = UserRole.teacher   # teacher / ta only (not student)

    @field_validator("password")
    @classmethod
    def check_password(cls, v: str) -> str:
        return validate_password_strength(v)


class StudentRegisterRequest(BaseModel):
    """Student self-registration: email must already exist in students table."""
    student_code:     str
    email:            EmailStr
    password:         str
    confirm_password: str

    @field_validator("password")
    @classmethod
    def check_password(cls, v: str) -> str:
        return validate_password_strength(v)


class TeacherStats(BaseModel):
    total_students: int
    total_courses:  int
    total_sessions: int
    total_users:    int


class AdminPasswordReset(BaseModel):
    new_password: str

    @field_validator("new_password")
    @classmethod
    def check_password(cls, v: str) -> str:
        return validate_password_strength(v)


class ForgotPasswordRequest(BaseModel):
    identifier: str


class ResetPasswordRequest(BaseModel):
    token:        str
    new_password: str

    @field_validator("new_password")
    @classmethod
    def check_password(cls, v: str) -> str:
        return validate_password_strength(v)