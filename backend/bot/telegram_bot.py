"""
Telegram Bot — phone-contact verification handler.

Strategy: python-telegram-bot v20+ async polling.
The bot is launched from main.py lifespan as a background asyncio task.

Verification flow:
  /start  → Welcome message + "Share my phone number" contact button
  contact → Normalize phone → match student_phone or parent_phone → link and reply

Security rule: ONLY accept Telegram contact shares (request_contact=True).
               NEVER trust manually typed phone numbers.
"""

import logging
from datetime import datetime, timezone

from telegram import (
    Update,
    ReplyKeyboardMarkup,
    KeyboardButton,
    ReplyKeyboardRemove,
)
from telegram.ext import (
    Application,
    CommandHandler,
    MessageHandler,
    filters,
    ContextTypes,
)

from app.utils.phone import normalize_phone
from app.database import SessionLocal
from app.models.student import Student

logger = logging.getLogger(__name__)

# ── Module-level singleton ─────────────────────────────────────────────────────
# Populated once by build_application(); prevents duplicate polling loops.
_app: "Application | None" = None


def build_application(token: str) -> Application:
    """Build (once) and return the telegram Application object."""
    global _app
    if _app is not None:
        logger.warning("[TelegramBot] Application already built — returning existing instance.")
        return _app

    application = Application.builder().token(token).build()
    application.add_handler(CommandHandler("start",  _handle_start))
    application.add_handler(CommandHandler("unlink", _handle_unlink))
    application.add_handler(CommandHandler("help",   _handle_help))
    application.add_handler(MessageHandler(filters.CONTACT, _handle_contact))
    
    # Catch-all text handler for common phrases
    application.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, _handle_text))

    _app = application
    logger.info("[TelegramBot] Application built and handlers registered.")
    return _app


# ── /start handler ─────────────────────────────────────────────────────────────

async def _handle_start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """
    Welcome the user and request their phone number via a contact share button.
    Role (student / parent) is auto-detected from the DB — we do NOT ask the user.
    """
    try:
        if not update.message:
            logger.warning("Received /start update without message payload.")
            return

        keyboard = ReplyKeyboardMarkup(
            [[KeyboardButton("📱 مشاركة جهة الاتصال", request_contact=True)]],
            resize_keyboard=True,
            one_time_keyboard=True,
        )
        await update.message.reply_text(
            "👋 مرحباً بك في Attendance System .\n\n"
            "برجاء الضغط على الزر بالأسفل لمشاركة رقم هاتفك.\n"
            "سيتم مطابقة رقمك مع سجلاتنا تلقائياً.",
            reply_markup=keyboard,
        )
    except Exception as e:
        logger.error(f"Error in /start handler: {e}", exc_info=True)


# ── Contact handler ────────────────────────────────────────────────────────────

async def _handle_contact(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """
    Handle a Telegram contact share message.

    Security: contact.user_id MUST equal effective_user.id.
              This prevents a user from sharing someone else's contact.
    """
    if not update.message or not update.message.contact or not update.effective_user:
        return

    contact = update.message.contact
    user = update.effective_user
    ts      = datetime.now(timezone.utc).isoformat()
    logger.info(f"[TelegramBot] [{ts}] Verification attempt: user_id={user.id}")

    # ── SECURITY CHECK ─────────────────────────────────────────────────────────
    if contact.user_id != user.id:
        logger.warning(
            f"[TelegramBot] [{ts}] SECURITY: user_id={user.id} tried to share "
            f"contact of user_id={contact.user_id}. Rejected."
        )
        await update.message.reply_text(
            "⚠️ فشل التحقق. برجاء مشاركة جهة الاتصال الخاصة بك فقط.",
            reply_markup=ReplyKeyboardRemove(),
        )
        return

    raw_phone = contact.phone_number or ""
    logger.info(
        f"[TelegramBot] [{ts}] Contact received: user_id={user.id}, "
        f"raw_phone={raw_phone!r}"
    )

    # ── Normalize phone ─────────────────────────────────────────────────────────
    try:
        phone = normalize_phone(raw_phone)
    except ValueError as exc:
        logger.warning(
            f"[TelegramBot] [{ts}] Phone normalization failed for "
            f"user_id={user.id}: {exc}"
        )
        await update.message.reply_text(
            "❌ تنسيق رقم الهاتف غير معروف. "
            "برجاء التواصل مع المشرف.",
            reply_markup=ReplyKeyboardRemove(),
        )
        return

    # ── DB lookup + linking ─────────────────────────────────────────────────────
    db = SessionLocal()
    try:
        # ── Case A: phone matches student_phone ───────────────────────────────
        student_match = db.query(Student).filter(
            Student.student_phone == phone,
            Student.is_deleted == False,
        ).first()

        if student_match:
            if student_match.telegram_student_id is not None:
                logger.info(
                    f"[TelegramBot] [{ts}] user_id={user.id} already linked as "
                    f"student {student_match.student_code!r}."
                )
                await update.message.reply_text(
                    "✅ هذا الحساب مرتبط بالفعل.",
                    reply_markup=ReplyKeyboardRemove(),
                )
                return

            student_match.telegram_student_id = user.id
            db.commit()

            logger.info(
                f"[TelegramBot] [{ts}] LINKED: user_id={user.id} → "
                f"student {student_match.student_code!r} ({student_match.full_name!r})"
            )
            await update.message.reply_text(
                f"✅ تم التحقق بنجاح كطالب: {student_match.full_name}\n"
                "ستتلقى إشعارات الحضور والانصراف و المتابعة عبر هذه المحادثة.",
                reply_markup=ReplyKeyboardRemove(),
            )
            return

        # ── Case B: phone matches parent_phone ────────────────────────────────
        parent_students = db.query(Student).filter(
            Student.parent_phone == phone,
            Student.is_deleted == False,
        ).all()

        if parent_students:
            # Check if already linked on ANY of these students
            if any(s.telegram_parent_id is not None for s in parent_students):
                logger.info(
                    f"[TelegramBot] [{ts}] user_id={user.id} already linked as parent."
                )
                await update.message.reply_text(
                    "✅ هذا الحساب مرتبط بالفعل.",
                    reply_markup=ReplyKeyboardRemove(),
                )
                return

            # Link all matching students
            names = []
            for s in parent_students:
                s.telegram_parent_id = user.id
                names.append(s.full_name)
            db.commit()

            names_str = ", ".join(names)
            logger.info(
                f"[TelegramBot] [{ts}] LINKED: user_id={user.id} → "
                f"parent of {len(parent_students)} student(s): {names_str}"
            )
            await update.message.reply_text(
                f"✅ تم التحقق بنجاح كولي أمر. أنت مرتبط بـ "
                f"{len(parent_students)} طالب/طلاب: {names_str}.",
                reply_markup=ReplyKeyboardRemove(),
            )
            return

        # ── Case C: no match ──────────────────────────────────────────────────
        logger.info(
            f"[TelegramBot] [{ts}] No match for phone={phone!r}, "
            f"user_id={user.id}"
        )
        await update.message.reply_text(
            "رقم الهاتف هذا غير مسجل في النظام. برجاء التواصل مع المشرف.",
            reply_markup=ReplyKeyboardRemove(),
        )

    except Exception as exc:
        logger.error(
            f"[TelegramBot] [{ts}] DB error for user_id={user.id}: {exc}",
            exc_info=True,
        )
        await update.message.reply_text(
            "⚠️ حدث خطأ داخلي. برجاء المحاولة مرة أخرى لاحقاً.",
            reply_markup=ReplyKeyboardRemove(),
        )
    finally:
        db.close()
# ── Unlink handler ────────────────────────────────────────────────────────────

async def _handle_unlink(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Unlink the user's Telegram ID from any student/parent records."""
    if not update.effective_user or not update.message:
        return

    user_id = update.effective_user.id
    db = SessionLocal()
    try:
        # Find any students where this user is linked
        matches = db.query(Student).filter(
            (Student.telegram_student_id == user_id) | 
            (Student.telegram_parent_id == user_id)
        ).all()

        if not matches:
            await update.message.reply_text("أنت غير مرتبط بأي حساب في النظام.")
            return

        for s in matches:
            if s.telegram_student_id == user_id:
                s.telegram_student_id = None
            if s.telegram_parent_id == user_id:
                s.telegram_parent_id = None
        
        db.commit()
        await update.message.reply_text("✅ تم إلغاء ربط حسابك بنجاح من جميع سجلات الطلاب.")
    except Exception as e:
        logger.error(f"Error in /unlink: {e}")
        await update.message.reply_text("❌ حدث خطأ أثناء إلغاء الربط.")
    finally:
        db.close()


# ── Help handler ──────────────────────────────────────────────────────────────

async def _handle_help(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Show help information."""
    if not update.message:
        return
    
    text = (
        "🤖 *مساعدة بوت الحضور*\n\n"
        "الأوامر المتاحة:\n"
        "/start - لبدء عملية التحقق والربط\n"
        "/unlink - لإلغاء ربط حساب التليجرام\n"
        "/help - لعرض هذه الرسالة\n\n"
        "لربط حسابك، استخدم الأمر /start ثم اضغط على زر مشاركة جهة الاتصال."
    )
    await update.message.reply_text(text, parse_mode="Markdown")


# ── CLI Runner ────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    import os
    import sys
    # Add parent dir to sys.path to allow absolute imports
    sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    
    from app.config import settings
    token = settings.telegram_bot_token
    if not token:
        print("Error: TELEGRAM_BOT_TOKEN not found in environment.")
        sys.exit(1)
    
    print("Starting bot in standalone mode...")
    app = build_application(token)
    app.run_polling(drop_pending_updates=True)


# ── Text handler ──────────────────────────────────────────────────────────────

async def _handle_text(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Handle plain text messages to guide the user."""
    if not update.message or not update.message.text:
        return
    
    text = update.message.text.lower().strip()
    
    # Check for "unlink" variations
    if any(x in text for x in ["unlink", "un link", "مسح", "إلغاء"]):
        await update.message.reply_text(
            "إلغاء الربط؟ يرجى استخدام الأمر: /unlink\n"
            "Unlink account? Please use the command: /unlink"
        )
        return

    await update.message.reply_text(
        "يرجى استخدام الأوامر المتاحة:\n"
        "/start - لبدء الربط\n"
        "/unlink - لإلغاء الربط\n"
        "/help - للمساعدة"
    )
