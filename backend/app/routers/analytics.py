import logging
import traceback
from datetime import date, datetime
from typing import Optional, List

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session as DBSession
from sqlalchemy import func

from app.database import get_db
from app.dependencies import get_current_user, require_teacher
from app.models.user import User
from app.models.fee import Fee
from app.models.attendance import Attendance, AttendanceStatus
from app.models.session import Session as SessionModel
from app.models.student import Student

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/analytics",
    tags=["Analytics"],
    dependencies=[Depends(require_teacher)],
)

YEAR_LABELS = {
    "first": "الفرقة الأولى",
    "second": "الفرقة الثانية",
    "third": "الفرقة الثالثة",
    "fourth": "الفرقة الرابعة",
}


def _parse_month(month_str: str) -> tuple[int, int]:
    try:
        parts = month_str.split("-")
        return int(parts[0]), int(parts[1])
    except (IndexError, ValueError):
        raise HTTPException(status_code=400, detail="Invalid month format. Use YYYY-MM")


def _get_month_range(year: int, month_num: int) -> str:
    return f"{year}-{month_num:02d}"


def _generate_month_list(year: int, month_num: int, count: int) -> List[str]:
    months = []
    for i in range(count - 1, -1, -1):
        m = month_num - i
        y = year
        while m < 1:
            m += 12
            y -= 1
        while m > 12:
            m -= 12
            y += 1
        months.append(f"{y}-{m:02d}")
    return months


@router.get("/financial")
def get_financial_analytics(
    month: Optional[str] = Query(None, description="Month in YYYY-MM format"),
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        now = datetime.utcnow()
        if month:
            year, month_num = _parse_month(month)
        else:
            year, month_num = now.year, now.month

        month_str = _get_month_range(year, month_num)

        base_fees = db.query(Fee).filter(
            Fee.is_deleted == False,
            func.strftime("%Y-%m", Fee.due_date) == month_str,
        )

        total_expected = base_fees.with_entities(
            func.sum(Fee.amount)
        ).scalar() or 0

        total_collected = db.query(func.sum(Fee.amount)).filter(
            Fee.is_deleted == False,
            Fee.is_paid == True,
            func.strftime("%Y-%m", Fee.paid_at) == month_str,
        ).scalar() or 0

        paid_students = db.query(func.count(func.distinct(Fee.student_id))).filter(
            Fee.is_deleted == False,
            Fee.is_paid == True,
            func.strftime("%Y-%m", Fee.paid_at) == month_str,
        ).scalar() or 0

        unpaid_students = db.query(func.count(func.distinct(Fee.student_id))).filter(
            Fee.is_deleted == False,
            Fee.is_paid == False,
            func.strftime("%Y-%m", Fee.due_date) == month_str,
        ).scalar() or 0

        total_collected_f = float(total_collected)
        total_expected_f = float(total_expected)
        total_pending = max(0, total_expected_f - total_collected_f)
        collection_rate = (
            round((total_collected_f / total_expected_f) * 100, 1)
            if total_expected_f > 0
            else 0.0
        )

        top_group_row = (
            db.query(
                Student.year,
                func.sum(Fee.amount).label("revenue"),
            )
            .join(Fee, Fee.student_id == Student.id)
            .filter(
                Fee.is_deleted == False,
                func.strftime("%Y-%m", Fee.due_date) == month_str,
                Student.year != None,
            )
            .group_by(Student.year)
            .order_by(func.sum(Fee.amount).desc())
            .first()
        )

        top_group = None
        if top_group_row and top_group_row.year:
            top_group = {
                "name": YEAR_LABELS.get(top_group_row.year, top_group_row.year),
                "revenue": float(top_group_row.revenue),
            }

        trend_months = _generate_month_list(year, month_num, 6)
        monthly_trend = []
        for tm in trend_months:
            collected = (
                db.query(func.sum(Fee.amount))
                .filter(
                    Fee.is_deleted == False,
                    Fee.is_paid == True,
                    func.strftime("%Y-%m", Fee.paid_at) == tm,
                )
                .scalar()
                or 0
            )
            monthly_trend.append({"month": tm, "collected": float(collected)})

        return {
            "month": month_str,
            "total_expected": total_expected_f,
            "total_collected": total_collected_f,
            "total_pending": total_pending,
            "collection_rate": collection_rate,
            "paid_students": paid_students,
            "unpaid_students": unpaid_students,
            "top_group": top_group,
            "monthly_trend": monthly_trend,
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Financial analytics error: {e}\n{traceback.format_exc()}")
        raise HTTPException(status_code=500, detail="Internal server error")


@router.get("/attendance")
def get_attendance_analytics(
    month: Optional[str] = Query(None, description="Month in YYYY-MM format"),
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        now = datetime.utcnow()
        if month:
            year, month_num = _parse_month(month)
        else:
            year, month_num = now.year, now.month

        month_str = _get_month_range(year, month_num)

        total_sessions = (
            db.query(func.count(SessionModel.id))
            .filter(func.strftime("%Y-%m", SessionModel.opened_at) == month_str)
            .scalar()
            or 0
        )

        sessions = (
            db.query(SessionModel)
            .filter(func.strftime("%Y-%m", SessionModel.opened_at) == month_str)
            .all()
        )

        session_rates = []
        for s in sessions:
            total = (
                db.query(func.count(Attendance.id))
                .filter(Attendance.session_id == s.id)
                .scalar()
                or 0
            )
            if total > 0:
                present = (
                    db.query(func.count(Attendance.id))
                    .filter(
                        Attendance.session_id == s.id,
                        Attendance.status == AttendanceStatus.present,
                    )
                    .scalar()
                    or 0
                )
                session_rates.append(present / total * 100)

        avg_attendance_rate = (
            round(sum(session_rates) / len(session_rates), 1)
            if session_rates
            else 0.0
        )

        most_absent = (
            db.query(
                Student.id,
                Student.full_name,
                func.count(Attendance.id).label("absences"),
            )
            .join(Attendance, Attendance.student_id == Student.id)
            .join(SessionModel, SessionModel.id == Attendance.session_id)
            .filter(
                Attendance.status == AttendanceStatus.absent,
                func.strftime("%Y-%m", SessionModel.opened_at) == month_str,
            )
            .group_by(Student.id, Student.full_name)
            .order_by(func.count(Attendance.id).desc())
            .limit(10)
            .all()
        )

        most_absent_students = [
            {"id": s.id, "full_name": s.full_name, "absences": s.absences}
            for s in most_absent
        ]

        trend_months = _generate_month_list(year, month_num, 6)
        attendance_trend = []
        for tm in trend_months:
            trend_sessions = (
                db.query(SessionModel)
                .filter(func.strftime("%Y-%m", SessionModel.opened_at) == tm)
                .all()
            )
            trend_rates = []
            for s in trend_sessions:
                total = (
                    db.query(func.count(Attendance.id))
                    .filter(Attendance.session_id == s.id)
                    .scalar()
                    or 0
                )
                if total > 0:
                    present = (
                        db.query(func.count(Attendance.id))
                        .filter(
                            Attendance.session_id == s.id,
                            Attendance.status == AttendanceStatus.present,
                        )
                        .scalar()
                        or 0
                    )
                    trend_rates.append(present / total * 100)
            avg = round(sum(trend_rates) / len(trend_rates), 1) if trend_rates else 0.0
            attendance_trend.append({"month": tm, "rate": avg})

        return {
            "month": month_str,
            "total_sessions": total_sessions,
            "avg_attendance_rate": avg_attendance_rate,
            "most_absent_students": most_absent_students,
            "attendance_trend": attendance_trend,
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Attendance analytics error: {e}\n{traceback.format_exc()}")
        raise HTTPException(status_code=500, detail="Internal server error")
