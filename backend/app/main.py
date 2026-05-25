from dotenv import load_dotenv
load_dotenv()

from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.openapi.utils import get_openapi
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError
import logging
import sys
import traceback

from app.config import settings
from app.database import Base, engine
from app.db_schema import ensure_sqlite_columns
import app.models

Base.metadata.create_all(bind=engine)
ensure_sqlite_columns(engine)

from app.storage import get_profiles_dir, get_uploads_dir

from app.routers.health      import router as health_router
from app.routers.features    import router as features_router
from app.routers.auth        import router as auth_router
from app.routers.students    import router as students_router
from app.routers.courses     import router as courses_router
from app.routers.sessions    import router as sessions_router
from app.routers.attendance  import router as attendance_router
from app.routers.teacher     import router as teacher_router
from app.routers.appeals     import router as appeals_router
from app.routers.grades      import router as grades_router
from app.routers.quizzes     import router as quizzes_router
from app.routers.fees        import router as fees_router
from app.routers.telegram    import router as telegram_router
from app.routers.analytics   import router as analytics_router
from app.routers.groups      import router as groups_router

from slowapi.errors import RateLimitExceeded
from slowapi import _rate_limit_exceeded_handler
from app.core.limiter import limiter

# ── Logging ───────────────────────────────────────────────────
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


# ── Lifespan ─────────────────────────────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize storage, DB tables, and Telegram bot on startup."""
    import asyncio

    # ── DB + Storage ─────────────────────────────────────────
    try:
        Base.metadata.create_all(bind=engine)
        ensure_sqlite_columns(engine)
        logger.info("[OK] Database tables verified/created")

        # ── Auto-seed essential data on first run ──────────────
        from app.database import SessionLocal
        from app.models.user import User, UserRole
        from app.models.course import Course
        from app.models.course_assignment import CourseAssignment
        from app.models.seed_version import SeedVersion
        from app.core.security import hash_password
        import os as _os
        import traceback as _tb

        _admin_pw = _os.environ.get("DEFAULT_ADMIN_PASSWORD", "admin123")
        db = SessionLocal()
        try:
            # ── Step 0: Create SeedVersion table ──────────────
            from app.database import Base as _Base
            _Base.metadata.create_all(bind=engine)

            # Check which seed steps have already run
            seeded_steps = {row.step for row in db.query(SeedVersion.step).all()}

            def _is_seeded(step: str) -> bool:
                return step in seeded_steps

            def _mark_seeded(step: str) -> None:
                if step not in seeded_steps:
                    db.add(SeedVersion(step=step))
                    seeded_steps.add(step)
                    db.flush()
                    logger.info("[SEED] Completed step: %s", step)

            # ── Step 1: Admin user ────────────────────────────
            if not _is_seeded("admin"):
                admin = db.query(User).filter(User.email == "admin@admin.com").first()
                if not admin:
                    admin = User(
                        full_name="System Admin",
                        email="admin@admin.com",
                        hashed_password=hash_password(_admin_pw),
                        role=UserRole.admin,
                        is_active=True
                    )
                    db.add(admin)
                    db.flush()
                    logger.info("[SEED] Created default admin (email=admin@admin.com)")
                _mark_seeded("admin")

            # ── Step 2: Default teacher ───────────────────────
            if not _is_seeded("teacher"):
                teacher = db.query(User).filter(User.email == "teacher@teacher.com").first()
                if not teacher:
                    teacher = User(
                        full_name="Dr. Mohamed Ahmed",
                        email="teacher@teacher.com",
                        hashed_password=hash_password(_admin_pw),
                        role=UserRole.teacher,
                        is_active=True
                    )
                    db.add(teacher)
                    db.flush()
                    logger.info("[SEED] Created default teacher (email=teacher@teacher.com)")
                _mark_seeded("teacher")

            # ── Step 3: Default TA ────────────────────────────
            if not _is_seeded("ta"):
                ta = db.query(User).filter(User.email == "ta@fci.tanta.edu.eg").first()
                if not ta:
                    ta = User(
                        full_name="TA Ali",
                        email="ta@fci.tanta.edu.eg",
                        hashed_password=hash_password(_admin_pw),
                        role=UserRole.ta,
                        is_active=True
                    )
                    db.add(ta)
                    db.flush()
                    logger.info("[SEED] Created default TA (email=ta@fci.tanta.edu.eg)")
                _mark_seeded("ta")

            # ── Step 4: Default course ────────────────────────
            if not _is_seeded("course_cs101"):
                course = db.query(Course).filter(Course.code == "CS101").first()
                if not course:
                    course = Course(
                        name="Introduction to Programming",
                        code="CS101",
                        semester="Fall",
                        year=2026
                    )
                    db.add(course)
                    db.flush()
                    logger.info("[SEED] Created default course (CS101)")
                _mark_seeded("course_cs101")

            # ── Step 5: Assign teacher to course ──────────────
            if not _is_seeded("assignment_cs101"):
                teacher = db.query(User).filter(User.email == "teacher@teacher.com").first()
                course = db.query(Course).filter(Course.code == "CS101").first()
                if teacher and course:
                    existing = db.query(CourseAssignment).filter(
                        CourseAssignment.user_id == teacher.id,
                        CourseAssignment.course_id == course.id
                    ).first()
                    if not existing:
                        db.add(CourseAssignment(user_id=teacher.id, course_id=course.id))
                        db.flush()
                        logger.info("[SEED] Assigned teacher to CS101")
                _mark_seeded("assignment_cs101")

            db.commit()
            logger.info("[OK] Auto-seed completed — seeded steps: %s", sorted(seeded_steps))

            # ── Warn if default admin password is still active ──
            _admin_record = db.query(User).filter(User.email == "admin@admin.com").first()
            if _admin_record and _admin_pw == "admin123":
                from app.core.security import verify_password as _verify_pw
                if _verify_pw("admin123", _admin_record.hashed_password):
                    logger.warning(
                        "========================================================\n"
                        "  DEFAULT CREDENTIALS ARE ACTIVE.\n"
                        "  admin@admin.com / admin123\n"
                        "  Change this password immediately from the Users page.\n"
                        "========================================================"
                    )
        except Exception as seed_err:
            db.rollback()
            logger.warning("[WARN] Auto-seed failed: %s\n%s", seed_err, _tb.format_exc())
        finally:
            db.close()

        get_profiles_dir()
        get_uploads_dir()
        logger.info("[OK] Storage initialized")
    except Exception as e:
        logger.error(f"[ERROR] Startup initialization failed: {e}")

    # ── Telegram Bot ─────────────────────────────────────────
    bot_app = None
    from app.features import is_feature_enabled
    if settings.telegram_bot_token and is_feature_enabled("telegram_bot"):
        try:
            from bot.telegram_bot import build_application
            bot_app = build_application(settings.telegram_bot_token)
            await bot_app.initialize()
            await bot_app.start()
            await bot_app.updater.start_polling(drop_pending_updates=True)
            logger.info("[OK] Telegram Bot started in background")
        except Exception as e:
            logger.error(f"[ERROR] Failed to start Telegram Bot: {e}")
    elif settings.telegram_bot_token:
        logger.warning("Telegram bot token configured but telegram_bot feature is disabled; bot will not start.")
    else:
        logger.warning("No TELEGRAM_BOT_TOKEN found; bot will not start.")

    yield

    # ── Shutdown ──────────────────────────────────────────────
    if bot_app:
        try:
            await bot_app.updater.stop()
            await bot_app.stop()
            await bot_app.shutdown()
            logger.info("[STOP] Telegram Bot stopped")
        except Exception as e:
            logger.error(f"[ERROR] Failed to stop Telegram Bot cleanly: {e}")
            
    logger.info("[STOP] Server shutdown")


app = FastAPI(
    title=settings.app_title,
    version=settings.app_version,
    lifespan=lifespan,
    servers=[{"url": f"http://127.0.0.1:{settings.port}"}]
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


# ── Error handlers ────────────────────────────────────────────
@app.exception_handler(IntegrityError)
async def integrity_error_handler(request: Request, exc: IntegrityError):
    error_msg = str(exc.orig) if hasattr(exc, "orig") and exc.orig else str(exc)
    logger.error(f"IntegrityError on {request.method} {request.url.path}: {error_msg}")
    if "email" in error_msg:
        return JSONResponse(status_code=409, content={"detail": "Email already registered."})
    if "student_code" in error_msg:
        return JSONResponse(status_code=409, content={"detail": "Student code already registered."})
    if "ForeignKeyViolation" in error_msg or "foreign key constraint" in error_msg.lower():
        if "courses" in error_msg:
            return JSONResponse(status_code=422, content={"detail": "Course not found or still has enrolled students."})
        if "students" in error_msg or "attendance" in error_msg:
            return JSONResponse(status_code=400, content={
                "detail": "لا يمكن مسح الطالب لأنه يمتلك سجلات حضور أو غياب."
            })
        if "users" in error_msg:
            return JSONResponse(status_code=422, content={"detail": "User reference not found."})
        return JSONResponse(status_code=422, content={"detail": "Invalid reference or foreign key violation."})
    return JSONResponse(status_code=409, content={"detail": "Resource already exists or constraint violation"})


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error(f"Global exception: {exc}")
    logger.error(traceback.format_exc())
    return JSONResponse(status_code=500, content={"detail": "Internal Server Error"})


# ── CORS ──────────────────────────────────────────────────────
origins = settings.cors_origins_list
is_allow_all = "*" in origins

app.add_middleware(
    CORSMiddleware,
    allow_origins=[] if is_allow_all else origins,
    allow_origin_regex=".*" if is_allow_all else None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def log_requests(request: Request, call_next):
    import time
    start = time.time()
    sys.stdout.write(f">>> {request.method} {request.url.path}\n")
    sys.stdout.flush()
    response = await call_next(request)
    duration = time.time() - start
    sys.stdout.write(f"<<< {response.status_code} ({duration:.3f}s)\n")
    sys.stdout.flush()
    return response


# ── Routers ───────────────────────────────────────────────────
app.include_router(health_router)
app.include_router(features_router)
app.include_router(auth_router)
app.include_router(students_router)
app.include_router(courses_router)
app.include_router(sessions_router)
app.include_router(attendance_router)
app.include_router(teacher_router)
app.include_router(appeals_router)
app.include_router(grades_router)
app.include_router(quizzes_router)
app.include_router(fees_router)
app.include_router(telegram_router)
app.include_router(analytics_router)
app.include_router(groups_router)


# ── Static files ──────────────────────────────────────────────
try:
    app.mount("/uploads", StaticFiles(directory=str(get_uploads_dir())), name="uploads")
except Exception:
    pass

# ── Frontend (built SPA) ──────────────────────────────────────
import sys as _sys
from pathlib import Path as _Path
from starlette.responses import FileResponse as _FileResponse

_frontend_dirs = []
if getattr(_sys, 'frozen', False):
    _frontend_dirs.append(_Path(_sys._MEIPASS) / "frontend_dist")
_frontend_dirs.append(_Path(__file__).resolve().parent.parent.parent / "frontend" / "dist")

_frontend_dir = None
for _d in _frontend_dirs:
    if _d.is_dir():
        _frontend_dir = _d
        break

if _frontend_dir:
    app.mount("/assets", StaticFiles(directory=str(_frontend_dir / "assets")), name="frontend_assets")
    for _f in ["favicon.svg", "potsdamer_platz_1k.hdr"]:
        _fp = _frontend_dir / _f
        if _fp.exists():
            from fastapi.staticfiles import StaticFiles as _SM
            app.mount(f"/{_f}", _SM(directory=str(_frontend_dir), html=True), name=f"static_{_f}")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_frontend(full_path: str):
        _idx = _frontend_dir / "index.html"
        if _idx.exists():
            return _FileResponse(str(_idx))
        return JSONResponse(status_code=404, content={"detail": "Not found"})


# ── Swagger Bearer Auth ───────────────────────────────────────
def custom_openapi():
    if app.openapi_schema:
        return app.openapi_schema
    schema = get_openapi(
        title=settings.app_title,
        version=settings.app_version,
        routes=app.routes,
    )
    schema["components"]["securitySchemes"]["BearerAuth"] = {
        "type": "http",
        "scheme": "bearer",
        "bearerFormat": "JWT",
    }
    for path in schema.get("paths", {}).values():
        for operation in path.values():
            operation.setdefault("security", []).append({"BearerAuth": []})
    app.openapi_schema = schema
    return schema

app.openapi = custom_openapi