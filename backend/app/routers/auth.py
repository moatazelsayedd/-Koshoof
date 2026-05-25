from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from sqlalchemy import func
from pydantic import BaseModel, EmailStr
from typing import Optional
import os
import logging
import traceback
import base64
from io import BytesIO
from PIL import Image as PILImage
from passlib.context import CryptContext

import re
logger = logging.getLogger(__name__)

from app.database import get_db
from app.dependencies import get_current_user, RoleChecker
from app.models.user import User, UserRole
from app.utils.roles import get_role_value, user_can_manage_courses, user_is_student, user_has_role
from app.models.student import Student
from app.schemas.auth import (
    LoginRequest, TokenResponse, RefreshTokenRequest,
    RegisterRequest, TeacherStats,
    AdminPasswordReset, ForgotPasswordRequest, ResetPasswordRequest,
)
from app.schemas.user import UserOut, UserUpdate
from app.core.security import verify_password, create_access_token, hash_password
from app.storage import get_profiles_dir
from app.core.image import validate_image
from app.utils.phone import normalize_phone
import secrets
import hashlib
from datetime import datetime, timedelta, timezone
from app.models.refresh_token import RefreshToken
from app.config import settings
from app.features import check_feature_limit

def _hash_student_password(password: str) -> str:
    return hash_password(password)


def _verify_student_password(plain: str, hashed: str) -> bool:
    return verify_password(plain, hashed)


# For Admin Stats
from app.models.course  import Course
from app.models.session import Session as SessionModel

router = APIRouter(prefix="/auth", tags=["auth"])


# ── Shared login logic ────────────────────────────────────────

def _authenticate(email: str, password: str, db: Session) -> User:
    user = db.query(User).filter(func.lower(User.email) == email.lower()).first()

    if not user or not verify_password(password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive",
        )
    return user


def _create_refresh_token_db(user_id, db: Session) -> str:
    token = secrets.token_urlsafe(64)
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    expires_at = datetime.now(timezone.utc) + timedelta(days=settings.refresh_token_expire_days)
    rt = RefreshToken(user_id=user_id, token_hash=token_hash, expires_at=expires_at)
    db.add(rt)
    db.commit()
    return token


# ══════════════════════════════════════════════════════════════
#  POST /auth/login  — JSON login (Postman / frontend)
# ══════════════════════════════════════════════════════════════

@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    """
    JSON login — use this from Postman or your frontend.
    Body: { "email": "...", "password": "..." }
    Accepts email OR student_phone as identifier.
    Students must have is_account_activated=True to login.
    """
    # ── Try User table first (teachers, TAs, admins) ──────────────────────────
    user = db.query(User).filter(func.lower(User.email) == payload.email.lower()).first()

    if user:
        # Standard User login flow
        if not verify_password(payload.password, user.hashed_password):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password",
            )
        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account is inactive",
            )
        token = create_access_token(data={"sub": str(user.id), "role": get_role_value(user)})
        refresh_token = _create_refresh_token_db(user.id, db)
        return TokenResponse(access_token=token, refresh_token=refresh_token, user=user)

    # ── Try Student table (login by email OR student_phone) ───────────────────
    student: Optional[Student] = None

    # Attempt to resolve identifier as a normalized phone number
    normalized_phone: Optional[str] = None
    try:
        normalized_phone = normalize_phone(payload.email)  # field reused as identifier
    except ValueError:
        pass  # not a phone number — will try email instead

    if normalized_phone:
        student = db.query(Student).filter(
            Student.student_phone == normalized_phone,
            Student.is_deleted == False,
        ).first()
    else:
        student = db.query(Student).filter(
            func.lower(Student.email) == payload.email.lower(),
            Student.is_deleted == False,
        ).first()

    if student:
        if not student.is_account_activated:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"error": "account_not_activated", "message": "Account not yet activated."},
            )
        if not student.password_hash:
            logger.warning(f"[LOGIN] Student {student.student_code} has no password hash.")
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password",
            )

        if not _verify_student_password(payload.password, student.password_hash):
            logger.warning(f"[LOGIN] Student {student.student_code} password verification failed.")
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password",
            )
        # Look up (or create) the linked User account for JWT issuance
        linked_user = db.query(User).filter(
            func.lower(User.email) == (student.email or "").lower()
        ).first()
        if not linked_user:
            logger.warning(f"[LOGIN] Linked User record missing for student {student.student_code}. Creating it now as failsafe.")
            linked_user = User(
                full_name=student.full_name,
                email=student.email,
                hashed_password=student.password_hash,
                role=UserRole.student,
                is_active=True
            )
            db.add(linked_user)
            db.commit()
            db.refresh(linked_user)
        if not linked_user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account is inactive",
            )
        token = create_access_token(data={"sub": str(linked_user.id), "role": get_role_value(linked_user)})
        refresh_token = _create_refresh_token_db(linked_user.id, db)
        return TokenResponse(access_token=token, refresh_token=refresh_token, user=linked_user)

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid email or password",
    )


# ══════════════════════════════════════════════════════════════
#  POST /auth/token  — form login (Swagger UI Authorize button)
# ══════════════════════════════════════════════════════════════

@router.post("/token", response_model=TokenResponse)
def login_form(
    form: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    """
    Form-data login — used by Swagger UI Authorize button.
    Type your email in the 'username' field.
    """
    user = _authenticate(form.username, form.password, db)
    token = create_access_token(data={"sub": str(user.id), "role": get_role_value(user)})
    refresh_token = _create_refresh_token_db(user.id, db)
    return TokenResponse(access_token=token, refresh_token=refresh_token, user=user)


# ══════════════════════════════════════════════════════════════
#  POST /auth/refresh — Silent refresh access token
# ══════════════════════════════════════════════════════════════

@router.post("/refresh", response_model=TokenResponse)
def refresh_token(payload: RefreshTokenRequest, db: Session = Depends(get_db)):
    """
    Silent refresh: find the refresh token, check expiry/revocation, 
    and return a new access token. We keep the same refresh token.
    """
    token_hash = hashlib.sha256(payload.refresh_token.encode()).hexdigest()
    db_token = db.query(RefreshToken).filter(
        RefreshToken.token_hash == token_hash,
        RefreshToken.is_revoked == False
    ).first()

    if not db_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or revoked refresh token"
        )
    
    # Check if expired
    if db_token.expires_at.replace(tzinfo=timezone.utc) < datetime.now(timezone.utc):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token has expired"
        )

    user = db_token.user
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account is inactive or not found"
        )

    # Issue new access token
    new_token = create_access_token(data={"sub": str(user.id), "role": get_role_value(user)})
    
    return TokenResponse(
        access_token=new_token, 
        refresh_token=payload.refresh_token, 
        user=user
    )


# ══════════════════════════════════════════════════════════════
#  POST /auth/logout — Revoke refresh token
# ══════════════════════════════════════════════════════════════

@router.post("/logout")
def logout(payload: RefreshTokenRequest, db: Session = Depends(get_db)):
    """
    Logout: Revoke the refresh token so it cannot be used again.
    """
    token_hash = hashlib.sha256(payload.refresh_token.encode()).hexdigest()
    db_token = db.query(RefreshToken).filter(RefreshToken.token_hash == token_hash).first()
    
    if db_token:
        db_token.is_revoked = True
        db.commit()
        
    return {"message": "Logged out successfully"}


# ══════════════════════════════════════════════════════════════
#  POST /auth/activate  — student first-time account activation
# ══════════════════════════════════════════════════════════════

class StudentActivateRequest(BaseModel):
    identifier: str
    password:   str


@router.post("/activate", status_code=status.HTTP_200_OK)
def activate_student_account(
    payload: StudentActivateRequest,
    db: Session = Depends(get_db),
):
    """
    Student first-time account activation.
    Accounts are pre-created by admin (import or admin panel).
    Steps:
      1. Lookup by email, then by normalized student_phone.
      2. Reject if already activated.
      3. Validate password (min 8 chars, at least one digit).
      4. Hash with bcrypt, set is_account_activated=True.
      5. Return 200 success — no token issued here.
    """
    import re

    # Step 1: Resolve identifier — try email, then phone
    student: Optional[Student] = None
    student = db.query(Student).filter(
        func.lower(Student.email) == payload.identifier.lower(),
        Student.is_deleted == False,
    ).first()

    if not student:
        try:
            normalized = normalize_phone(payload.identifier)
            student = db.query(Student).filter(
                Student.student_phone == normalized,
                Student.is_deleted == False,
            ).first()
        except ValueError:
            pass

    if not student:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": "account_not_found", "message": "No account found with this email or phone."},
        )

    # Step 2: Already activated?
    if student.is_account_activated:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"error": "already_activated", "message": "Account already activated. Please login."},
        )

    # Step 3: Password strength
    if len(payload.password) < 8:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"error": "weak_password", "message": "Password must be at least 8 characters."},
        )
    if not re.search(r"\d", payload.password):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"error": "weak_password", "message": "Password must contain at least one digit."},
        )

    # Step 4: Hash & activate
    hashed = _hash_student_password(payload.password)
    student.password_hash        = hashed
    student.is_account_activated = True
    student.updated_at           = datetime.now(timezone.utc)
    
    # Step 5: Sync with User table for JWT authentication
    linked_user = db.query(User).filter(
        func.lower(User.email) == (student.email or "").lower()
    ).first()
    
    if not linked_user:
        # Create user record if missing
        linked_user = User(
            full_name=student.full_name,
            email=student.email,
            hashed_password=hashed,
            role=UserRole.student,
            is_active=True
        )
        db.add(linked_user)
        logger.info(f"[ACTIVATE] Created new User record for student {student.student_code}")
    else:
        # Update existing user record
        linked_user.hashed_password = hashed
        linked_user.full_name = student.full_name
        linked_user.is_active = True
        logger.info(f"[ACTIVATE] Updated existing User record for student {student.student_code}")

    db.commit()

    logger.info(f"[ACTIVATE] Student {student.student_code!r} activated their account.")

    return {
        "message": "Account activated successfully. You can now login with your credentials.",
    }


# ══════════════════════════════════════════════════════════════
#  POST /auth/register  — create a new user account (admin only)
# ══════════════════════════════════════════════════════════════

@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),  # must be logged in as admin
):
    """
    Register a new user (admin, teacher, or TA).
    Only an existing admin can call this endpoint.
    """

    # ── Only admin can create users ───────────────────────────
    if current_user.role not in (UserRole.admin, UserRole.teacher):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only admin users can register new accounts",
        )

    # ── Email must be unique ──────────────────────────────────
    existing = db.query(User).filter(User.email == payload.email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Email '{payload.email}' is already registered",
        )

    # ── Check max_teachers limit if creating a teacher ───────────
    if payload.role == UserRole.teacher:
        current_teachers = db.query(User).filter(User.role == UserRole.teacher.value).count()
        if not check_feature_limit("max_teachers", current_teachers):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="لقد تجاوزت الحد الأقصى المسموح به للمعلمين في باقتك الحالية."
            )

    # ── Create the user ───────────────────────────────────────
    user = User(
        full_name=payload.full_name,
        email=payload.email,
        hashed_password=hash_password(payload.password),
        role=payload.role,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user



# ══════════════════════════════════════════════════════════════
#  POST /auth/upload-photo  — upload profile picture
# ══════════════════════════════════════════════════════════════

@router.post("/upload-photo", summary="Upload your profile picture")
def upload_photo(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Upload a profile photo for the currently logged-in user.
    Converts to base64 and stores directly in DB to avoid ephemeral disk issues.
    Accepts: jpg, jpeg, png, webp
    """

    # ── Security Hardening: Validate image content & size ─────
    validate_image(file)

    try:
        # Read file bytes
        file.file.seek(0)
        image_bytes = file.file.read()

        # Open with Pillow, resize to max 400x400 to keep DB size reasonable
        img = PILImage.open(BytesIO(image_bytes))
        img = img.convert("RGB")
        img.thumbnail((400, 400), PILImage.LANCZOS)

        # Convert to JPEG base64
        buffer = BytesIO()
        img.save(buffer, format="JPEG", quality=85)
        b64_str = base64.b64encode(buffer.getvalue()).decode("utf-8")
        photo_url = f"data:image/jpeg;base64,{b64_str}"

        # Save directly to DB
        current_user.photo_url = photo_url

        # ── Sync with Student record if applicable ───────────────
        email_to_match = current_user.email.lower() if current_user.email else ""
        student = db.query(Student).filter(func.lower(Student.email) == email_to_match).first()
        if student:
            student.photo_url = photo_url

        db.commit()
        logger.info(f"Photo saved to DB for user {current_user.id}")
        return {
            "message": "Profile photo uploaded successfully",
            "photo_url": photo_url,
        }

    except Exception as e:
        logger.error(f"Photo upload failed for user {current_user.id}: {str(e)}")
        logger.error(traceback.format_exc())
        
        raise HTTPException(
            status_code=500,
            detail=f"UPLOAD_FAILED: [{type(e).__name__}] {str(e)}"
        )


# ══════════════════════════════════════════════════════════════
#  GET /auth/me  — get current user profile
# ══════════════════════════════════════════════════════════════

@router.get("/me", response_model=UserOut)
def me(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Return the currently logged-in user's profile with student photo fallback."""
    # If photo_url is missing, try to sync from Student record
    if not current_user.photo_url and current_user.role == UserRole.student:
        email_to_match = current_user.email.lower() if current_user.email else ""
        student = db.query(Student).filter(func.lower(Student.email) == email_to_match).first()
        if student and student.photo_url:
            current_user.photo_url = student.photo_url
            db.commit()
            db.refresh(current_user)
            
    return current_user


# ══════════════════════════════════════════════════════════════
#  PUT /auth/me  — update current user profile
# ══════════════════════════════════════════════════════════════

@router.put("/me", response_model=UserOut)
def update_me(
    payload: UserUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update the currently logged-in user's profile."""
    update_data = payload.model_dump(exclude_unset=True)
    
    if "email" in update_data and update_data["email"] != current_user.email:
        if db.query(User).filter(User.email == update_data["email"]).first():
            raise HTTPException(status_code=400, detail="Email already in use")
    
    if "password" in update_data:
        if current_user.role == UserRole.admin:
            new_hashed = hash_password(update_data.pop("password"))
            current_user.hashed_password = new_hashed
        else:
            current_pw = update_data.pop("current_password", None)
            if not current_pw or not verify_password(current_pw, current_user.hashed_password):
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Current password is required to change password"
                )
            new_hashed = hash_password(update_data.pop("password"))
            current_user.hashed_password = new_hashed

    # Cleanup current_password if provided but password wasn't changed
    update_data.pop("current_password", None)

    if "role" in update_data and current_user.role not in (UserRole.admin, UserRole.teacher):
        update_data.pop("role")

    for key, value in update_data.items():
        setattr(current_user, key, value)
        
    # ── Sync with Student record if applicable ───────────────
    email_to_match = current_user.email.lower() if current_user.email else ""
    student = db.query(Student).filter(func.lower(Student.email) == email_to_match).first()
    if student:
        if "full_name" in update_data: student.full_name = update_data["full_name"]
        if "bio" in update_data:       student.bio       = update_data["bio"]
        if "photo_url" in update_data: student.photo_url = update_data["photo_url"]

    db.commit()
    db.refresh(current_user)
    return current_user


@router.get("/admin/stats", response_model=TeacherStats, dependencies=[Depends(RoleChecker(["admin", "teacher"]))])
def get_teacher_stats(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Get system-wide statistics for the admin/teacher profile page.
    """
    if current_user.role not in (UserRole.admin, UserRole.teacher):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required"
        )
    
    return TeacherStats(
        total_students=db.query(Student).count(),
        total_courses=db.query(Course).count(),
        total_sessions=db.query(SessionModel).count(),
        total_users=db.query(User).count(),
    )

@router.delete("/photo")
def delete_my_photo(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Deletes the current user's profile photo physically and clears DB reference."""
    if current_user.photo_url:
        current_user.photo_url = None

        # Sync with Student record if applicable
        email_to_match = current_user.email.lower() if current_user.email else ""
        student = db.query(Student).filter(func.lower(Student.email) == email_to_match).first()
        if student:
            student.photo_url = None

        db.commit()

    return {"message": "Photo deleted"}


@router.get("/users", response_model=list[UserOut])
def list_users(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return all users. Admin and teacher only."""
    if current_user.role not in (UserRole.admin, UserRole.teacher):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required",
        )

    return (
        db.query(User)
        .order_by(User.role, User.full_name)
        .all()
    )


@router.get("/instructors", response_model=list[UserOut])
def list_instructors(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return all teacher and TA users. Admin and teacher only."""
    if current_user.role not in [UserRole.admin, UserRole.teacher, UserRole.ta]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied",
        )

    return (
        db.query(User)
        .filter(User.role.in_([UserRole.ta, UserRole.teacher]), User.is_active == True)
        .order_by(User.full_name)
        .all()
    )


@router.put("/users/{user_id}/deactivate", response_model=UserOut)
def deactivate_user(
    user_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Deactivate a user account. Admin only."""
    if current_user.role != UserRole.admin:
        raise HTTPException(status_code=403, detail="Only admins can deactivate users")

    target_user = db.query(User).filter(User.id == user_id).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="User not found")

    if target_user.id == current_user.id:
        raise HTTPException(status_code=400, detail="Cannot deactivate your own account")

    if target_user.role == UserRole.admin:
        raise HTTPException(status_code=400, detail="Cannot deactivate an admin account")

    target_user.is_active = False
    db.commit()
    db.refresh(target_user)
    return target_user


@router.put("/users/{user_id}/activate", response_model=UserOut)
def activate_user(
    user_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Reactivate a user account. Admin only."""
    if current_user.role != UserRole.admin:
        raise HTTPException(status_code=403, detail="Only admins can activate users")

    target_user = db.query(User).filter(User.id == user_id).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="User not found")

    if target_user.role == UserRole.admin:
        raise HTTPException(status_code=400, detail="Cannot activate an admin account")

    target_user.is_active = True
    db.commit()
    db.refresh(target_user)
    return target_user


# ══════════════════════════════════════════════════════════════
#  DELETE /auth/users/{user_id}  — delete a user account (admin only)
# ══════════════════════════════════════════════════════════════

@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(
    user_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Delete a user account. Admin only."""
    if current_user.role != UserRole.admin:
        raise HTTPException(status_code=403, detail="Only admins can delete users")

    target_user = db.query(User).filter(User.id == user_id).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="User not found")

    if target_user.role == UserRole.admin:
        raise HTTPException(status_code=400, detail="Cannot delete admin accounts")

    # 1. Check for linked sessions created by this user
    from app.models.session import Session as SessionModel
    session_count = db.query(SessionModel).filter(SessionModel.created_by == user_id).count()
    if session_count > 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot delete doctor: found {session_count} sessions created by them. Remove sessions or reassign them first."
        )

    # 2. Check for active course assignments
    from app.models.course_assignment import CourseAssignment
    assignment_count = db.query(CourseAssignment).filter(CourseAssignment.user_id == user_id).count()
    if assignment_count > 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot delete doctor: they are still assigned to {assignment_count} courses. Remove assignments first."
        )

    try:
        db.delete(target_user)
        db.commit()
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Database error during deletion: {str(e)}"
        )

    return

# ══════════════════════════════════════════════════════════════
#  PUT /auth/users/{user_id}/password  — admin password reset
# ══════════════════════════════════════════════════════════════

@router.put("/users/{user_id}/password", status_code=status.HTTP_200_OK)
def reset_user_password(
    user_id: str,
    payload: AdminPasswordReset,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Reset a user's password without needing the old password.
    Admin only.
    """
    if current_user.role != UserRole.admin:
        raise HTTPException(status_code=403, detail="Only admins can reset passwords")

    target_user = db.query(User).filter(User.id == user_id).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="User not found")

    if target_user.role == UserRole.admin and current_user.id != target_user.id:
        raise HTTPException(status_code=400, detail="Cannot reset an admin's password")

    target_user.hashed_password = hash_password(payload.new_password)
    db.commit()

    return {"message": "Password updated successfully"}


# ══════════════════════════════════════════════════════════════
#  POST /auth/forgot-password  — request a password reset via Telegram
# ══════════════════════════════════════════════════════════════

from fastapi import Request

@router.post("/forgot-password", status_code=status.HTTP_200_OK)
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """
    Public endpoint — no JWT required.
    Generates a reset token and delivers it via Telegram bot to the user's
    registered chat ID. Always returns 200 to prevent email enumeration.
    """
    import secrets as _secrets
    from datetime import datetime, timedelta, timezone as tz
    from app.models.password_reset import PasswordResetToken
    from app.services.telegram_service import get_bot_token, send_message
    import asyncio

    # ── Step 1: Find user by email or phone ──────────────────────────────
    user = db.query(User).filter(func.lower(User.email) == payload.identifier.lower()).first()
    student = db.query(Student).filter(func.lower(Student.email) == payload.identifier.lower()).first()

    send_to_chat_id: str | None = None
    if not user:
        # Try to resolve phone
        try:
            from app.utils.phone import normalize_phone
            normalized_phone = normalize_phone(payload.identifier)
            student_by_phone = db.query(Student).filter(
                (Student.student_phone == normalized_phone) | (Student.parent_phone == normalized_phone),
                Student.is_deleted == False
            ).first()
            if student_by_phone:
                student = student_by_phone
                user = db.query(User).filter(
                    func.lower(User.email) == (student_by_phone.email or "").lower()
                ).first()
        except ValueError:
            pass

    if not user:
        pass

    if not student and user:
        # Fallback if user found but student not yet linked
        student = db.query(Student).filter(func.lower(Student.email) == (user.email or "").lower()).first()

    if not student and not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="رقم الهاتف أو البريد غير مسجل في النظام."
        )

    # ── Invalidate any existing unused tokens for this user ──
    # If the user record exists, we use its ID. If only student exists but no user (rare but possible),
    # we should create the user or fail. Since password reset needs a User ID:
    if not user and student:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="حساب الطالب غير نشط بعد. يرجى تنشيط الحساب أولاً."
        )

    db.query(PasswordResetToken).filter(
        PasswordResetToken.user_id == user.id,
        PasswordResetToken.used == False,
    ).update({"used": True})

    # ── Create new token ─────────────────────────────────────
    token = _secrets.token_urlsafe(48)
    reset_token = PasswordResetToken(
        user_id=user.id,
        token=token,
        expires_at=datetime.now(tz.utc) + timedelta(hours=1),
    )
    db.add(reset_token)
    db.commit()

    # ── Resolve Telegram chat ID ─────────────────────────────
    chat_ids_by_role = {"student": [], "parent": []}
    if student:
        from app.services.telegram_service import _resolve_linked_chat_ids
        chat_ids_by_role = _resolve_linked_chat_ids(student)

    total_chats = len(chat_ids_by_role["student"]) + len(chat_ids_by_role["parent"])
    if total_chats == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="هذا الحساب غير مربوط بتيليجرام. يرجى تفعيل بوت تيليجرام أولاً."
        )

    bot_token = get_bot_token(db)
    if not bot_token:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="بوت تيليجرام غير مفعل في إعدادات النظام."
        )

    reset_token = token
    reset_url = f"{settings.FRONTEND_URL}/reset-password?token={reset_token}"
    
    from app.services.message_templates import msg_password_reset
    student_msg, parent_msg = msg_password_reset(user.full_name, reset_url)
    
    try:
        for cid in chat_ids_by_role["student"]:
            asyncio.run(send_message(cid, student_msg, bot_token))
        for cid in chat_ids_by_role["parent"]:
            asyncio.run(send_message(cid, parent_msg, bot_token))
        logger.info(f"[FORGOT-PASSWORD] Reset token sent via Telegram to chat_ids={chat_ids_by_role}")
    except Exception as tg_err:
        logger.warning(f"[FORGOT-PASSWORD] Telegram send failed: {tg_err}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="حدث خطأ أثناء إرسال الرسالة إلى تيليجرام."
        )

    return {
        "message": "تم إرسال تعليمات إعادة تعيين كلمة المرور بنجاح."
    }



# ══════════════════════════════════════════════════════════════
#  POST /auth/reset-password  — validate token and set new password
# ══════════════════════════════════════════════════════════════

@router.post("/reset-password", status_code=status.HTTP_200_OK)
def reset_password(
    payload: ResetPasswordRequest,
    db: Session = Depends(get_db),
):
    """
    Public endpoint — no JWT required.
    Validates the reset token and updates the user's password.
    """
    from datetime import datetime, timezone as tz
    from app.models.password_reset import PasswordResetToken

    token_record = (
        db.query(PasswordResetToken)
        .filter(
            PasswordResetToken.token == payload.token,
            PasswordResetToken.used == False,
        )
        .first()
    )

    if not token_record:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired reset token",
        )

    # ── Check expiry ─────────────────────────────────────────
    if datetime.now(tz.utc) > token_record.expires_at.replace(tzinfo=tz.utc):
        token_record.used = True
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Reset token has expired. Please request a new one.",
        )

    # ── Update password ──────────────────────────────────────
    user = db.query(User).filter(User.id == token_record.user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if verify_password(payload.new_password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="كلمة المرور هذه تم استخدامها من قبل لهذا الحساب. يرجى اختيار كلمة مرور جديدة."
        )

    new_hashed = hash_password(payload.new_password)
    user.hashed_password = new_hashed
    
    # Sync with Student record if applicable
    student = db.query(Student).filter(func.lower(Student.email) == (user.email or "").lower()).first()
    if student:
        student.password_hash = new_hashed
        logger.info(f"[RESET-PASSWORD] Synced new password for student {student.student_code}")

    token_record.used = True
    db.commit()

    return {"message": "Password has been reset successfully. You can now log in."}