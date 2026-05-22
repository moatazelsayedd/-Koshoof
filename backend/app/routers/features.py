from fastapi import APIRouter

from app.features import load_features

router = APIRouter(prefix="/features", tags=["features"])


@router.get("")
def get_features():
    """Return active license features (no auth — read by Electron on startup)."""
    return load_features()
