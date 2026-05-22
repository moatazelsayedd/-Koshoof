# ─────────────────────────────────────────────────────────────
# core/limiter.py
# Shared slowapi rate-limiter instance.
# Import this in main.py (to attach the exception handler) AND
# in any router that uses @limiter.limit(...).
#
# Key function: uses X-Device-ID header for RFID devices so that
# each physical device has its own rate-limit bucket. Falls back
# to client IP for requests without the header.
# ─────────────────────────────────────────────────────────────

from slowapi import Limiter
from slowapi.util import get_remote_address
from starlette.requests import Request


def _device_or_ip_key(request: Request) -> str:
    """
    Rate-limit key function.
    - RFID devices send X-Device-ID → each device gets its own bucket.
    - All other clients fall back to client IP address.
    """
    return request.headers.get("X-Device-ID") or get_remote_address(request)


limiter = Limiter(key_func=_device_or_ip_key)
