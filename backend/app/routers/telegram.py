import uuid
import secrets
from typing import Optional
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session as DBSession

from app.database import get_db
from app.dependencies import get_current_user, require_teacher_user, require_telegram_bot_feature
from app.models.user            import User, UserRole
from app.models.student         import Student
from app.models.telegram_config import TelegramConfig
from app.models.telegram_link   import TelegramLink, TelegramLinkRole

router = APIRouter(prefix="/telegram", tags=["Telegram"], dependencies=[Depends(require_telegram_bot_feature)])


class BotConfigIn(BaseModel):
    bot_token:    str
    bot_username: Optional[str] = None


class BotConfigOut(BaseModel):
    bot_username: Optional[str]
    is_active:    bool
    token_preview: str   # only last 4 chars visible


class TelegramLinkWebhook(BaseModel):
    code:    str
    chat_id: str


class GenerateLinkResponse(BaseModel):
    student_code: str
    parent_code:  str


# ── Teacher-only: configure bot ────────────────────────────────

@router.get("/config", response_model=BotConfigOut)
def get_telegram_config(
    db: DBSession = Depends(get_db),
    current_user: User = Depends(require_teacher_user),
):
    config = db.query(TelegramConfig).filter_by(is_active=True).first()
    if not config:
        raise HTTPException(status_code=404, detail="Telegram bot not configured")
    masked = "****" + config.bot_token[-4:]
    return BotConfigOut(bot_username=config.bot_username, is_active=config.is_active, token_preview=masked)


@router.post("/config", status_code=201)
def save_telegram_config(
    payload: BotConfigIn,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(require_teacher_user),
):
    # Deactivate existing configs
    db.query(TelegramConfig).update({"is_active": False})
    config = TelegramConfig(
        id=str(uuid.uuid4()),
        bot_token=payload.bot_token,
        bot_username=payload.bot_username,
        is_active=True,
    )
    db.add(config)
    db.commit()
    return {"message": "Telegram bot configured successfully"}


@router.post("/test", status_code=200)
async def send_test_message(
    db: DBSession = Depends(get_db),
    current_user: User = Depends(require_teacher_user),
):
    from app.services.telegram_service import get_bot_token, send_message
    token = get_bot_token(db)
    if not token:
        raise HTTPException(status_code=400, detail="Telegram bot not configured")

    config = db.query(TelegramConfig).filter_by(is_active=True).first()
    chat_id = getattr(config, "test_chat_id", None)
    if not chat_id:
        raise HTTPException(status_code=400, detail="No test chat_id set. Link the teacher account first.")

    from app.services.message_templates import format_msg
    message = format_msg("✅ اتصال ناجح!", "نظام الحضور متصل بالبوت.", "gratitude")
    await send_message(chat_id, message, token)
    return {"message": "Test message sent"}


# ── Generate linking codes for a student ──────────────────────

@router.post("/students/{student_id}/generate-link", response_model=GenerateLinkResponse)
def generate_telegram_link(
    student_id: uuid.UUID,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role == UserRole.student:
        raise HTTPException(status_code=403, detail="Students cannot generate links")

    student = db.query(Student).filter(Student.id == student_id, Student.is_deleted == False).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    def _make_code(role: TelegramLinkRole) -> str:
        prefix = "TG-STUDENT" if role == TelegramLinkRole.student else "TG-PARENT"
        suffix = secrets.token_hex(4).upper()
        code   = f"{prefix}-{suffix}"
        # Invalidate old active codes for this student/role
        db.query(TelegramLink).filter(
            TelegramLink.student_id == student_id,
            TelegramLink.linked_role == role,
            TelegramLink.is_active == True,
        ).update({"is_active": False})
        link = TelegramLink(
            id=str(uuid.uuid4()),
            student_id=student_id,
            linked_role=role,
            link_code=code,
            is_active=True,
        )
        db.add(link)
        return code

    student_code = _make_code(TelegramLinkRole.student)
    parent_code  = _make_code(TelegramLinkRole.parent)
    db.commit()

    return GenerateLinkResponse(student_code=student_code, parent_code=parent_code)


# ── Webhook: bot calls this when user sends /start <code> ──────

@router.post("/link", status_code=200)
def handle_telegram_link(payload: TelegramLinkWebhook, db: DBSession = Depends(get_db)):
    """Called by the Telegram bot when a user sends /start <code>."""
    from datetime import datetime, timezone

    link = db.query(TelegramLink).filter(
        TelegramLink.link_code == payload.code,
        TelegramLink.is_active == True,
    ).first()

    if not link:
        raise HTTPException(status_code=404, detail="Invalid or expired link code")

    student = db.query(Student).filter(Student.id == link.student_id).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    # Save chat_id to the link record
    link.chat_id   = payload.chat_id
    link.linked_at = datetime.now(timezone.utc)
    link.is_active = False   # one-time use

    # Also update the student's column for fast access
    if link.linked_role == TelegramLinkRole.student:
        if student.parent_telegram_chat_id == payload.chat_id:
            raise HTTPException(status_code=400, detail="هذا الحساب مرتبط بالفعل كولي أمر لهذا الطالب")
        student.student_telegram_chat_id = payload.chat_id
    else:
        if student.student_telegram_chat_id == payload.chat_id:
            raise HTTPException(status_code=400, detail="هذا الحساب مرتبط بالفعل كطالب")
        student.parent_telegram_chat_id = payload.chat_id

    db.commit()
    return {"message": "Linked successfully", "student": student.full_name}


@router.post("/unlink", status_code=200)
def unlink_telegram(
    student_id: uuid.UUID,
    role: str, # "student" or "parent"
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Allows unlinking a Telegram account from a student profile."""
    # Only admins/teachers or the student themselves can unlink
    student = db.query(Student).filter(Student.id == student_id, Student.is_deleted == False).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    if current_user.role == UserRole.student:
        if current_user.email != student.email:
            raise HTTPException(status_code=403, detail="Not authorized")
    
    if role == "student":
        student.student_telegram_chat_id = None
    elif role == "parent":
        student.parent_telegram_chat_id = None
    else:
        raise HTTPException(status_code=400, detail="Invalid role")
    
    db.commit()
    return {"message": f"Successfully unlinked {role}"}


class UnlinkChatRequest(BaseModel):
    chat_id: str

@router.post("/unlink-chat", status_code=200)
def unlink_chat_id(
    payload: UnlinkChatRequest,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(require_teacher_user),
):
    """Unlinks a specific chat_id from ANY student records it might be associated with."""
    chat_id = payload.chat_id
    students = db.query(Student).filter(
        (Student.student_telegram_chat_id == chat_id) | 
        (Student.parent_telegram_chat_id == chat_id)
    ).all()
    
    for s in students:
        if s.student_telegram_chat_id == chat_id:
            s.student_telegram_chat_id = None
        if s.parent_telegram_chat_id == chat_id:
            s.parent_telegram_chat_id = None
            
    db.commit()
    return {"message": f"Unlinked {len(students)} records"}
