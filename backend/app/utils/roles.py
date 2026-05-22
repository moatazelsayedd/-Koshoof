"""Normalize user.role whether stored as plain string or Python enum."""
from app.models.user import User, UserRole


def get_role_value(user: User) -> str:
    role = user.role
    if isinstance(role, str):
        return role.strip().lower()
    return role.value.strip().lower()


def user_has_role(user: User, *roles: str) -> bool:
    return get_role_value(user) in {r.lower() for r in roles}


def user_is_admin(user: User) -> bool:
    return get_role_value(user) == UserRole.admin.value


def user_is_teacher(user: User) -> bool:
    return get_role_value(user) == UserRole.teacher.value


def user_is_ta(user: User) -> bool:
    return get_role_value(user) == UserRole.ta.value


def user_is_student(user: User) -> bool:
    return get_role_value(user) == UserRole.student.value


def user_is_staff(user: User) -> bool:
    return user_has_role(user, UserRole.admin.value, UserRole.teacher.value, UserRole.ta.value)


def user_can_manage_courses(user: User) -> bool:
    return user_has_role(user, UserRole.admin.value, UserRole.teacher.value)
