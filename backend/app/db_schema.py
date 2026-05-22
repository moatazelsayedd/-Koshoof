"""Lightweight SQLite column migrations for desktop installs (no Alembic versions)."""
import logging
from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine

logger = logging.getLogger(__name__)

_COLUMNS = {
    "sessions": [
        ("location_anchor_accuracy_meters", "REAL"),
    ],
    "attendance": [
        ("checkin_accuracy_meters", "REAL"),
    ],
}


def ensure_sqlite_columns(engine: Engine) -> None:
    if engine.dialect.name != "sqlite":
        return

    inspector = inspect(engine)
    with engine.begin() as conn:
        for table, columns in _COLUMNS.items():
            if table not in inspector.get_table_names():
                continue
            existing = {c["name"] for c in inspector.get_columns(table)}
            for col_name, col_type in columns:
                if col_name in existing:
                    continue
                conn.execute(
                    text(f'ALTER TABLE "{table}" ADD COLUMN {col_name} {col_type}')
                )
                logger.info("[schema] Added %s.%s", table, col_name)
