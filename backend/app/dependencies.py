from typing import List

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.database import get_db
from app.core.security import decode_access_token
from app.models.user import User, UserRole

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/token")


def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    payload = decode_access_token(token)
    if not payload or "sub" not in payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        )

    user = db.query(User).filter(User.id == payload["sub"]).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive",
        )

    return user


class RoleChecker:
    """Dependency that restricts access to users with one of the allowed roles."""
    def __init__(self, allowed_roles: List[str]):
        self.allowed_roles = allowed_roles

    def __call__(self, user: User = Depends(get_current_user)):
        role_str = user.role.value if hasattr(user.role, "value") else str(user.role)
        if role_str not in self.allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Operation not permitted"
            )
        return user


# ── Pre-built role dependencies ───────────────────────────────────────────────

require_admin           = RoleChecker(["admin"])
require_teacher         = RoleChecker(["admin", "teacher"])
require_teacher_or_ta   = RoleChecker(["admin", "teacher", "ta"])
require_student         = RoleChecker(["student"])
require_any_auth        = RoleChecker(["admin", "teacher", "ta", "student"])


def require_teacher_user(current_user: User = Depends(get_current_user)) -> User:
    """Dependency that allows admin or teacher users."""
    role_val = current_user.role.value if hasattr(current_user.role, "value") else str(current_user.role)
    if role_val not in (UserRole.admin.value, UserRole.teacher.value):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Teacher access required for this operation",
        )
    return current_user


# ── Feature dependencies (license-controlled via attendai_features.json) ─────

from app.features import is_feature_enabled


def require_feature(feature_name: str, error_detail: str):
    def dependency():
        if not is_feature_enabled(feature_name):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=error_detail,
            )
    return dependency


require_appeals_feature = require_feature("appeals", "Appeals feature is not enabled")
require_fees_feature = require_feature("fees", "Fees feature is not enabled")
require_grades_feature = require_feature("grades", "Grades feature is not enabled")
require_quizzes_feature = require_feature("quizzes", "Quizzes feature is not enabled")
require_telegram_bot_feature = require_feature("telegram_bot", "Telegram bot is not enabled")
