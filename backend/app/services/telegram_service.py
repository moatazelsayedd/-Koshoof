"""Telegram notification service."""
import logging
import httpx
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

from app.features import is_feature_enabled


from app.config import settings
from app.services.message_templates import (
    msg_attendance,
    msg_grade_added,
    msg_fee_reminder,
    msg_fee_paid,
    msg_appeal_response,
)

def get_bot_token(db: Session) -> str | None:
    """Fetch the active bot token from settings."""
    return settings.telegram_bot_token if settings.telegram_bot_token else None


async def send_message(chat_id: str, text: str, bot_token: str) -> bool:
    """Send a Telegram message and return delivery success."""
    if not chat_id or not bot_token:
        return False
    url = f"https://api.telegram.org/bot{bot_token}/sendMessage"
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            response = await client.post(url, json={
                "chat_id": chat_id,
                "text": text,
                "parse_mode": "HTML",
            })
            response.raise_for_status()
            payload = response.json()
            if not payload.get("ok"):
                logger.warning("[Telegram] API returned ok=false for chat_id=%s payload=%s", chat_id, payload)
                return False
            return True
    except Exception as e:
        logger.warning(f"[Telegram] Failed to send message to {chat_id}: {e}")
        return False


def _resolve_linked_chat_ids(student) -> dict[str, list[str]]:
    """Return linked Telegram chat IDs separated by role with no duplicates."""
    res = {"student": [], "parent": []}
    
    if student.telegram_student_id:
        res["student"].append(str(student.telegram_student_id))
    if student.student_telegram_chat_id and student.student_telegram_chat_id not in res["student"]:
        res["student"].append(student.student_telegram_chat_id)
        
    if student.telegram_parent_id:
        res["parent"].append(str(student.telegram_parent_id))
    if student.parent_telegram_chat_id and student.parent_telegram_chat_id not in res["parent"]:
        res["parent"].append(student.parent_telegram_chat_id)
        
    return res


async def _send_to_linked_accounts(db: Session, student, student_text: str, parent_text: str) -> dict:
    if not is_feature_enabled("telegram_notifications"):
        return {"sent_count": 0, "attempted_count": 0, "missing_bot_token": False}

    token = get_bot_token(db)
    if not token:
        return {"sent_count": 0, "attempted_count": 0, "missing_bot_token": True}

    chat_ids_by_role = _resolve_linked_chat_ids(student)
    total_attempted = len(chat_ids_by_role["student"]) + len(chat_ids_by_role["parent"])
    if total_attempted == 0:
        return {"sent_count": 0, "attempted_count": 0, "missing_bot_token": False}

    sent_count = 0
    for chat_id in chat_ids_by_role["student"]:
        delivered = await send_message(chat_id, student_text, token)
        if delivered:
            sent_count += 1
            
    for chat_id in chat_ids_by_role["parent"]:
        delivered = await send_message(chat_id, parent_text, token)
        if delivered:
            sent_count += 1

    return {
        "sent_count": sent_count,
        "attempted_count": total_attempted,
        "missing_bot_token": False,
    }


async def notify_attendance(db: Session, student, course_name: str, status: str) -> dict:
    """Notify student + parent when attendance is marked."""
    student_text, parent_text = msg_attendance(student.full_name, course_name, status)
    return await _send_to_linked_accounts(db, student, student_text, parent_text)


async def notify_grade_added(db: Session, student, course_name: str, grade_title: str,
                               score: float, max_score: float) -> dict:
    """Notify student + parent when a grade is added."""
    student_text, parent_text = msg_grade_added(student.full_name, course_name, grade_title, score, max_score)
    return await _send_to_linked_accounts(db, student, student_text, parent_text)


async def notify_fee_reminder(db: Session, student, amount: float, due_date: str,
                                label: str = "") -> dict:
    """Manual fee reminder triggered by teacher/TA."""
    student_text, parent_text = msg_fee_reminder(student.full_name, amount, due_date, label)
    return await _send_to_linked_accounts(db, student, student_text, parent_text)


async def notify_fee_paid(db: Session, student, amount: float, label: str = "") -> dict:
    """Notify student + parent when fee is marked as paid."""
    student_text, parent_text = msg_fee_paid(student.full_name, amount, label)
    return await _send_to_linked_accounts(db, student, student_text, parent_text)


async def notify_appeal_response(db: Session, student, status: str, reason: str = "") -> dict:
    """Notify student only when teacher responds to an appeal."""
    student_text, parent_text = msg_appeal_response(student.full_name, status, reason)
    return await _send_to_linked_accounts(db, student, student_text, parent_text)
