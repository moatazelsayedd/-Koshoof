import sys
import os
from pathlib import Path

sys.stdout.reconfigure(encoding='utf-8')
sys.stderr.reconfigure(encoding='utf-8')


def run_migrations():
    from alembic.config import Config
    from alembic import command
    from app.database import DATABASE_URL, get_db_path

    if getattr(sys, 'frozen', False):
        base_path = Path(sys._MEIPASS)
    else:
        base_path = Path(__file__).parent

    versions_dir = base_path / "alembic" / "versions"
    migration_files = list(versions_dir.glob("*.py")) if versions_dir.exists() else []
    if not migration_files:
        print(f"[كُشُوف || Koshoof] No Alembic migrations; using create_all at {get_db_path()}")
        return

    alembic_cfg = Config(str(base_path / "alembic.ini"))
    alembic_cfg.set_main_option("sqlalchemy.url", DATABASE_URL)
    alembic_cfg.set_main_option("script_location", str(base_path / "alembic"))

    try:
        command.upgrade(alembic_cfg, "head")
        print(f"[كُشُوف || Koshoof] Database ready at {get_db_path()}")
    except Exception as e:
        print(f"[كُشُوف || Koshoof] Migration warning (safe to ignore if DB exists): {e}")


run_migrations()

import uvicorn
import argparse
from app.main import app

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--port",
        type=int,
        default=int(os.environ.get("PORT", 8000))
    )
    parser.add_argument(
        "--host",
        type=str,
        default="127.0.0.1"
    )
    args = parser.parse_args()

    uvicorn.run(
        app,
        host=args.host,
        port=args.port,
        reload=False,
    )
