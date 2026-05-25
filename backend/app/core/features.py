import os
import json
import hmac as hmac_lib
import hashlib
import logging
from typing import Dict, Any

logger = logging.getLogger(__name__)

# Most restrictive fallback — used when HMAC verification fails (possible tampering).
# All booleans False, all limits at minimum.
MINIMAL_FEATURES: Dict[str, Any] = {
    "mobile_checkin": False,
    "qr_checkin": False,
    "offline_mode": False,
    "reports_export": False,
    "advanced_analytics": False,
    "custom_branding": False,
    "api_access": False,
    "whatsapp_notifications": False,
    "multiple_locations": False,
    "face_registration_app": False,
    "smart_scheduler": False,
    "telegram_notifications": False,
    "appeals": False,
    "grades": False,
    "quizzes": False,
    "fees": False,
    "telegram_bot": False,
    "gps_validation": False,
    "trust_engine": False,
    "manual_checkin": False,
    "max_students": 10,
    "max_teachers": 1,
    "max_devices": 0,
    "max_classes": 2,
    "max_sessions_per_day": 3,
}

# Fallback features configuration when the licensing features file is missing or invalid
DEFAULT_FEATURES: Dict[str, Any] = {
    # Boolean flags
    "mobile_checkin": True,
    "qr_checkin": True,
    "offline_mode": False,
    "reports_export": False,
    "advanced_analytics": False,
    "custom_branding": False,
    "api_access": False,
    "whatsapp_notifications": False,
    "multiple_locations": False,
    "face_registration_app": False,
    "smart_scheduler": False,
    "telegram_notifications": False,
    "appeals": False,
    "grades": False,
    "quizzes": False,
    "fees": False,
    "telegram_bot": False,
    "gps_validation": True,
    "trust_engine": True,
    "manual_checkin": False,
    # Integer limits (0 = unlimited)
    "max_students": 50,
    "max_teachers": 5,
    "max_devices": 1,
    "max_classes": 5,
    "max_sessions_per_day": 50,
}

# Features configuration when running in development mode (KOSHOOF_FEATURES_PATH is not set)
DEV_FEATURES: Dict[str, Any] = {
    "mobile_checkin": True,
    "qr_checkin": True,
    "offline_mode": True,
    "reports_export": True,
    "advanced_analytics": True,
    "custom_branding": True,
    "api_access": True,
    "whatsapp_notifications": True,
    "multiple_locations": True,
    "face_registration_app": True,
    "smart_scheduler": True,
    "telegram_notifications": True,
    "appeals": True,
    "grades": True,
    "quizzes": True,
    "fees": True,
    "telegram_bot": True,
    "gps_validation": True,
    "trust_engine": True,
    "manual_checkin": True,
    "max_students": 999999,
    "max_teachers": 999999,
    "max_devices": 999999,
    "max_classes": 999999,
    "max_sessions_per_day": 999999,
}

# License server may use different key names than the backend expects
_LICENSE_ALIASES = {
    "max_courses": "max_classes",
    "max_sessions": "max_sessions_per_day",
    "qr_checkin": "mobile_checkin",
}


def _normalize_license_features(data: Dict[str, Any]) -> Dict[str, Any]:
    """Map licensing-server keys onto backend feature keys."""
    out = dict(data)
    for src, dest in _LICENSE_ALIASES.items():
        if src in data and dest not in out:
            out[dest] = data[src]
    if "max_sessions_per_day" not in out:
        out["max_sessions_per_day"] = data.get("max_sessions", 50)
    return out


def get_default_features_path() -> str:
    import platform
    if platform.system() == "Windows":
        appdata = os.environ.get("APPDATA")
        if appdata:
            return os.path.join(appdata, "koshoof-desktop", "koshoof_features.json")
    elif platform.system() == "Darwin":
        return os.path.expanduser("~/Library/Application Support/koshoof-desktop/koshoof_features.json")
    else:
        return os.path.expanduser("~/.config/koshoof-desktop/koshoof_features.json")
    return ""


def load_features() -> Dict[str, Any]:
    features_path = os.environ.get("KOSHOOF_FEATURES_PATH")
    is_explicit_path = bool(features_path)

    if not features_path:
        features_path = get_default_features_path()

    if not features_path or not os.path.exists(features_path):
        if is_explicit_path:
            logger.warning(f"Features file not found at path: {features_path}. Using trial defaults.")
            return DEFAULT_FEATURES
        import platform
        license_path = ""
        if platform.system() == "Windows":
            appdata = os.environ.get("APPDATA")
            if appdata:
                license_path = os.path.join(appdata, "koshoof-desktop", "attendai-license.json")
        elif platform.system() == "Darwin":
            license_path = os.path.expanduser("~/Library/Application Support/koshoof-desktop/attendai-license.json")
        else:
            license_path = os.path.expanduser("~/.config/koshoof-desktop/attendai-license.json")

        if license_path and os.path.exists(license_path):
            logger.warning(f"License exists but features file is missing at: {features_path}. Using trial defaults.")
            return DEFAULT_FEATURES
        return DEV_FEATURES

    try:
        with open(features_path, "r", encoding="utf-8") as f:
            raw = json.load(f)

        received_hmac = raw.pop("_hmac", None)
        if received_hmac is None:
            logger.warning("Features file missing HMAC — using MINIMAL_FEATURES")
            return MINIMAL_FEATURES

        secret = os.environ.get("SECRET_KEY", "").encode()
        if not secret:
            logger.warning("SECRET_KEY not set — cannot verify features HMAC")
            return MINIMAL_FEATURES

        expected = hmac_lib.new(
            secret,
            json.dumps(raw, sort_keys=True, separators=(',', ':')).encode(),
            hashlib.sha256,
        ).hexdigest()

        if not hmac_lib.compare_digest(received_hmac, expected):
            logger.critical("Features file HMAC mismatch — possible tampering. Using MINIMAL_FEATURES.")
            return MINIMAL_FEATURES

        data = _normalize_license_features(raw)
        resolved = {}
        for k, val in DEFAULT_FEATURES.items():
            resolved[k] = data.get(k, val)
        return resolved
    except Exception as e:
        logger.error(f"Error reading features file: {e}. Using trial defaults.")
        return DEFAULT_FEATURES


def is_feature_enabled(feature_name: str) -> bool:
    features = load_features()
    val = features.get(feature_name, False)
    return bool(val)


def get_feature_limit(limit_name: str) -> int:
    features = load_features()
    val = features.get(limit_name, 0)
    try:
        return int(val)
    except (ValueError, TypeError):
        return 0


def check_feature_limit(limit_name: str, current_count: int) -> bool:
    """Return True if another item is allowed. Limit <= 0 means unlimited."""
    limit = get_feature_limit(limit_name)
    if limit <= 0:
        return True
    return current_count < limit
