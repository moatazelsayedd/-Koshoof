# ─────────────────────────────────────────────────────────────
# services/trust_engine.py
#
# Rule-based anti-fraud engine for QR check-ins.
# Runs after every QR check-in to calculate a trust score
# and generate AttendanceFlag records for suspicious activity.
#
# Rules:
#   1. GPS_OUT_OF_RANGE     → GPS too far from expected location
#   2. NO_GPS_PROVIDED      → Student didn't send GPS at all
#   3. OUTSIDE_SESSION_TIME → Check-in >15 min after session start
#   4. IMPOSSIBLE_VELOCITY  → Same student in 2 sessions within 10 min
# ─────────────────────────────────────────────────────────────

import math
from datetime import datetime, timezone, timedelta
from typing import Optional

from sqlalchemy.orm import Session as DBSession

from app.models.attendance import Attendance, AttendanceStatus
from app.models.attendance_flag import AttendanceFlag
from app.models.session import Session as SessionModel


# ══════════════════════════════════════════════════════════════
#  HAVERSINE FORMULA
# ══════════════════════════════════════════════════════════════

def haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """
    Calculate the great-circle distance between two points
    on Earth using the Haversine formula.
    Returns distance in meters.
    """
    R = 6_371_000  # Earth radius in meters

    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)

    a = (
        math.sin(d_phi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    )
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))

    return R * c


def effective_allowed_radius_meters(
    base_radius: int,
    anchor_accuracy: Optional[float],
    student_accuracy: Optional[float],
) -> float:
    """
    Allowed distance = configured radius + GPS uncertainty on both sides.
    Uses RSS (root sum of squares) so one bad reading does not dominate entirely.
    """
    anchor = max(0.0, float(anchor_accuracy or 0.0))
    student = max(0.0, float(student_accuracy or 0.0))
    uncertainty = math.sqrt(anchor * anchor + student * student)
    return float(base_radius) + uncertainty


# ══════════════════════════════════════════════════════════════
#  TRUST ENGINE
# ══════════════════════════════════════════════════════════════

def evaluate_trust(
    db: DBSession,
    attendance: Attendance,
    session: SessionModel,
    latitude: Optional[float],
    longitude: Optional[float],
    student_accuracy: Optional[float] = None,
) -> tuple[int, list[AttendanceFlag]]:
    """
    Evaluate the trustworthiness of a QR check-in.

    Returns:
        (trust_score, flags) — score 0-100, list of AttendanceFlag objects
    """
    from app.features import is_feature_enabled

    if not is_feature_enabled("trust_engine"):
        # Trust engine is disabled in current license plan.
        # Mark location as verified to bypass downstream warnings.
        attendance.location_verified = True
        return 100, []

    trust_score = 100
    flags: list[AttendanceFlag] = []

    # ── GPS validation rules (only evaluated if gps_validation feature is enabled) ──
    if is_feature_enabled("gps_validation"):
        # ── Rule 1: GPS_OUT_OF_RANGE ─────────────────────────────
        if (
            latitude is not None
            and longitude is not None
            and session.expected_latitude is not None
            and session.expected_longitude is not None
        ):
            distance = haversine_distance(
                session.expected_latitude,
                session.expected_longitude,
                latitude,
                longitude,
            )
            anchor_accuracy = getattr(session, "location_anchor_accuracy_meters", None)
            allowed = effective_allowed_radius_meters(
                session.location_radius_meters,
                anchor_accuracy,
                student_accuracy,
            )
            if distance > allowed:
                trust_score -= 30
                attendance.location_verified = False
                flags.append(
                    AttendanceFlag(
                        attendance_id=attendance.id,
                        rule_id="GPS_OUT_OF_RANGE",
                        confidence=min(
                            100,
                            int(distance / max(allowed, 1) * 50),
                        ),
                        evidence_json={
                            "expected": [session.expected_latitude, session.expected_longitude],
                            "actual": [latitude, longitude],
                            "distance_meters": round(distance, 2),
                            "radius_meters": session.location_radius_meters,
                            "allowed_radius_meters": round(allowed, 2),
                            "anchor_accuracy_meters": anchor_accuracy,
                            "student_accuracy_meters": student_accuracy,
                        },
                    )
                )
            else:
                # GPS provided and within range — mark as location verified
                attendance.location_verified = True

        # ── Rule 2: NO_GPS_PROVIDED ──────────────────────────────
        if latitude is None or longitude is None:
            trust_score -= 20
            attendance.location_verified = False
            flags.append(
                AttendanceFlag(
                    attendance_id=attendance.id,
                    rule_id="NO_GPS_PROVIDED",
                    confidence=100,
                    evidence_json={
                        "reason": "Student did not provide GPS coordinates",
                    },
                )
            )
    else:
        # GPS validation disabled, default location to verified
        attendance.location_verified = True

    # ── Rule 3: OUTSIDE_SESSION_TIME ─────────────────────────
    if session.opened_at is not None:
        opened = session.opened_at
        # Make sure both are timezone-aware for comparison
        now = datetime.now(timezone.utc)
        if opened.tzinfo is None:
            from datetime import timezone as tz
            opened = opened.replace(tzinfo=tz.utc)

        elapsed_minutes = (now - opened).total_seconds() / 60
        if elapsed_minutes > 15:
            trust_score -= 15
            flags.append(
                AttendanceFlag(
                    attendance_id=attendance.id,
                    rule_id="OUTSIDE_SESSION_TIME",
                    confidence=min(100, int(elapsed_minutes * 3)),
                    evidence_json={
                        "session_opened_at": opened.isoformat(),
                        "check_in_at": now.isoformat(),
                        "minutes_late": round(elapsed_minutes, 1),
                    },
                )
            )

    # ── Rule 4: IMPOSSIBLE_VELOCITY ──────────────────────────
    ten_minutes_ago = datetime.now(timezone.utc) - timedelta(minutes=10)
    recent_checkin = (
        db.query(Attendance)
        .filter(
            Attendance.student_id == attendance.student_id,
            Attendance.session_id != attendance.session_id,
            Attendance.recorded_at >= ten_minutes_ago,
        )
        .first()
    )
    if recent_checkin is not None:
        trust_score -= 40
        flags.append(
            AttendanceFlag(
                attendance_id=attendance.id,
                rule_id="IMPOSSIBLE_VELOCITY",
                confidence=90,
                evidence_json={
                    "other_session_id": str(recent_checkin.session_id),
                    "other_recorded_at": (
                        recent_checkin.recorded_at.isoformat()
                        if recent_checkin.recorded_at
                        else None
                    ),
                    "current_session_id": str(attendance.session_id),
                },
            )
        )

    # ── Clamp score to 0 minimum ─────────────────────────────
    trust_score = max(0, trust_score)

    return trust_score, flags
