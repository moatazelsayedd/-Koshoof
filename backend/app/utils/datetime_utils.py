"""Normalize datetimes for SQLite (naive) vs PostgreSQL (aware) compatibility."""
from datetime import datetime, timezone


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def as_utc_aware(dt: datetime | None) -> datetime | None:
    """Ensure a datetime is timezone-aware in UTC for safe comparisons."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def isoformat_utc(dt: datetime | None) -> str | None:
    """Serialize a UTC instant for JSON/API (SQLite returns naive UTC datetimes)."""
    if dt is None:
        return None
    return as_utc_aware(dt).isoformat().replace("+00:00", "Z")
