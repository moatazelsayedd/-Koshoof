"""Public feature API — re-exports from app.core.features (do not add logic here)."""
from app.core.features import (  # noqa: F401
    check_feature_limit,
    get_feature_limit,
    is_feature_enabled,
    load_features,
)

__all__ = [
    "load_features",
    "is_feature_enabled",
    "check_feature_limit",
    "get_feature_limit",
]
