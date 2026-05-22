"""
Profile photo storage. Uses UPLOAD_PROFILES_DIR when set; otherwise tries
./uploads/profiles, then falls back to TMPDIR (needed on read-only cwd).
"""
from __future__ import annotations

import logging
import os
import tempfile
from pathlib import Path

logger = logging.getLogger(__name__)

_profiles_dir: Path | None = None


def get_uploads_dir() -> Path:
    """Resolved base 'uploads' directory."""
    # We derive the base uploads dir as the parent of the profiles dir
    # to maintain consistency with the existing logic.
    return get_profiles_dir().parent


def get_profiles_dir() -> Path:
    """Resolved directory where profile image files are stored."""
    global _profiles_dir
    if _profiles_dir is not None:
        return _profiles_dir

    env = os.environ.get("UPLOAD_PROFILES_DIR", "").strip()
    candidates: list[Path] = []
    
    # 1. Environment variable if set
    if env:
        candidates.append(Path(env).resolve())
    
    # 2. Local uploads (might be read-only in production)
    base_proj = Path(__file__).resolve().parent.parent
    candidates.append(base_proj / "uploads" / "profiles")
    
    # 3. System temp directory (fallback for production read-only filesystems)
    candidates.append(Path(tempfile.gettempdir()).resolve() / "attendance_uploads" / "profiles")

    # In production environments (like Railway), we often MUST use /tmp
    # Let's try them in order and verify WRITABILITY specifically.
    last_err: Exception | None = None
    for path in candidates:
        try:
            # 1. Try to create the directory
            path.mkdir(parents=True, exist_ok=True)
            
            # 2. Try to write a probe file to verify it is NOT read-only
            probe = path / f".write_probe_{os.getpid()}"
            probe.write_text("ok", encoding="utf-8")
            probe.unlink()
            
            # 3. If we got here, it's writable!
            _profiles_dir = path.resolve()
            logger.info(f"Verified WRITABLE storage at: {_profiles_dir}")
            return _profiles_dir
            
        except (OSError, Exception) as e:
            logger.warning(f"Storage candidate {path} is not writable: {e}")
            last_err = e
            continue

    raise RuntimeError(f"CRITICAL: No writable storage found! Last error: {last_err}")
