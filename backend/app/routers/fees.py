from uuid import UUID
from datetime import date, datetime, timezone
from typing import List, Optional
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, status, Body
from sqlalchemy.orm import Session as DBSession, joinedload

from app.database import get_db
from app.dependencies import get_current_user, RoleChecker, require_fees_feature
from app.models.user    import User, UserRole
from app.models.student import Student
from app.models.fee     import Fee

router = APIRouter(prefix="/fees", tags=["Fees"], dependencies=[Depends(require_fees_feature)])
require_staff = RoleChecker(["admin", "teacher", "ta"])


class FeeCreate(BaseModel):
    student_id: str  # Can be UUID or student code
    due_date:   date
    amount:     float
    label:      str  # REQUIRED description
    course_id:  Optional[UUID] = None


class FeeUpdate(BaseModel):
    due_date: Optional[date]  = None
    amount:   Optional[float] = None
    label:    Optional[str]   = None


class FeeOut(BaseModel):
    id:         UUID
    student_id: Optional[UUID]
    course_id:  Optional[UUID]
    due_date:   date
    amount:     float
    label:      Optional[str]
    is_paid:    bool
    paid_at:    Optional[datetime]
    confirmed_at: Optional[datetime]
    is_deleted: bool
    created_at: Optional[datetime] = None
    created_by_name: Optional[str] = None
    confirmed_by_name: Optional[str] = None

    model_config = {"from_attributes": True}



@router.get("", response_model=List[FeeOut])
def list_fees(
    student_id: Optional[UUID] = None,
    student_name: Optional[str] = None,
    is_paid:    Optional[bool] = None,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    List fees. Staff sees all (with filters). Students see only their own.
    """
    q = db.query(Fee).filter(Fee.is_deleted == False).options(
        joinedload(Fee.created_by_user),
        joinedload(Fee.confirmed_by_user),
        joinedload(Fee.registered_by_user),
        joinedload(Fee.student)
    )

    if current_user.role == UserRole.student:
        student = db.query(Student).filter(Student.email == current_user.email).first()
        if not student:
             raise HTTPException(status_code=404, detail="Student record not found")
        q = q.filter(Fee.student_id == student.id)
    else:
        # Staff filters
        if student_id:
            q = q.filter(Fee.student_id == str(student_id))
        if student_name:
            q = q.join(Student).filter(Student.full_name.like(f"%{student_name}%"))
        if is_paid is not None:
            q = q.filter(Fee.is_paid == is_paid)
    
    records = q.order_by(Fee.due_date.desc()).all()
    for r in records:
        r.created_by_name = r.created_by_user.full_name if r.created_by_user else "نظام"
        r.confirmed_by_name = (
            r.confirmed_by_user.full_name
            if r.confirmed_by_user
            else (r.registered_by_user.full_name if r.registered_by_user else None)
        )
    return records


@router.get("/student/{student_id}", response_model=List[FeeOut])
def get_student_fees(
    student_id: UUID,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role == UserRole.student:
        student = db.query(Student).filter(Student.email == current_user.email).first()
        if not student or str(student.id) != str(student_id):
            raise HTTPException(status_code=403, detail="غير مسموح لك بالوصول لهذه البيانات")
    
    fees = db.query(Fee).filter(Fee.student_id == str(student_id), Fee.is_deleted == False).options(
        joinedload(Fee.created_by_user)
    ).all()
    for f in fees:
        f.created_by_name = f.created_by_user.full_name if f.created_by_user else "نظام"
    return fees


@router.post("", response_model=FeeOut, status_code=201, dependencies=[Depends(require_staff)])
def create_fee(
    payload: FeeCreate,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # Resolve Student
    student = None
    try:
        student_uuid = UUID(payload.student_id)
        student = db.query(Student).filter(Student.id == str(student_uuid), Student.is_deleted == False).first()
    except (ValueError, AttributeError):
        pass

    if not student:
        student = db.query(Student).filter(Student.student_code == payload.student_id, Student.is_deleted == False).first()

    if not student:
        raise HTTPException(status_code=404, detail="الطالب غير موجود")

    fee = Fee(
        student_id=student.id, course_id=str(payload.course_id) if payload.course_id else None,
        due_date=payload.due_date, amount=payload.amount, label=payload.label,
        created_by=current_user.id, updated_by=current_user.id,
    )
    db.add(fee)
    db.commit()
    db.refresh(fee)
    return fee


@router.put("/{fee_id}", response_model=FeeOut, dependencies=[Depends(require_staff)])
def update_fee(
    fee_id: UUID, payload: FeeUpdate,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    fee = db.query(Fee).filter(Fee.id == str(fee_id), Fee.is_deleted == False).first()
    if not fee:
        raise HTTPException(status_code=404, detail="الرسم غير موجود")
    for field, value in payload.model_dump(exclude_none=True).items():
        setattr(fee, field, value)
    fee.updated_by = current_user.id
    db.commit()
    db.refresh(fee)
    return fee


@router.put("/{fee_id}/pay", response_model=FeeOut, dependencies=[Depends(require_staff)])
async def mark_fee_paid(
    fee_id: UUID,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    fee = db.query(Fee).filter(Fee.id == str(fee_id), Fee.is_deleted == False).first()
    if not fee:
        raise HTTPException(status_code=404, detail="الرسم غير موجود")
    if fee.is_paid:
        raise HTTPException(status_code=409, detail="هذا الرسم مدفوع بالفعل")
    fee.is_paid = True
    fee.paid_at = datetime.now(timezone.utc)
    fee.confirmed_at = datetime.now(timezone.utc)
    fee.confirmed_by = current_user.id
    fee.updated_by = current_user.id
    db.commit()
    db.refresh(fee)
    student = db.query(Student).filter(Student.id == fee.student_id).first()
    if student:
        from app.services.telegram_service import notify_fee_paid
        notify_result = await notify_fee_paid(db, student, float(fee.amount), fee.label or "")
        if notify_result.get("attempted_count", 0) == 0:
            from logging import getLogger
            getLogger(__name__).warning(
                "Fee paid notification skipped for fee_id=%s student_id=%s (no linked Telegram account)",
                fee.id,
                student.id,
            )
    fee.confirmed_by_name = current_user.full_name
    return fee


class MonthlyFeeCreate(BaseModel):
    description: str
    amount:      float
    due_date:    date



@router.post("/generate-monthly", status_code=201, dependencies=[Depends(require_staff)])
def generate_monthly_fees(
    payload: MonthlyFeeCreate = Body(...),
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Automatically generate monthly fee records for ALL students in the system.
    """
    description = payload.description
    amount = payload.amount
    due_date = payload.due_date
    students = db.query(Student).filter(Student.is_deleted == False).all()
    created_count = 0
    
    for student in students:
        # Check if a fee with the same label already exists for this student to avoid duplicates
        existing = db.query(Fee).filter(
            Fee.student_id == student.id,
            Fee.label == description,
            Fee.is_deleted == False
        ).first()
        
        if not existing:
            fee = Fee(
                student_id=student.id,
                due_date=due_date,
                amount=amount,
                label=description,
                created_by=current_user.id,
                updated_by=current_user.id,
                is_paid=False
            )
            db.add(fee)
            created_count += 1
            
    db.commit()
    return {"message": f"تم إنشاء {created_count} سجل رسوم بنجاح", "count": created_count}


@router.post("/{fee_id}/remind", status_code=200, dependencies=[Depends(require_staff)])
async def send_fee_reminder(
    fee_id: UUID, 
    db: DBSession = Depends(get_db)
):
    fee = db.query(Fee).filter(Fee.id == str(fee_id), Fee.is_deleted == False).first()
    if not fee:
        raise HTTPException(status_code=404, detail="الرسم غير موجود")
    if fee.is_paid:
        raise HTTPException(status_code=400, detail="لا يمكن إرسال تذكير لرسم مدفوع")
    
    student = db.query(Student).filter(Student.id == fee.student_id).first()
    if not student:
        raise HTTPException(status_code=404, detail="الطالب غير موجود")

    from app.services.telegram_service import notify_fee_reminder
    result = await notify_fee_reminder(
        db,
        student,
        float(fee.amount),
        str(fee.due_date),
        fee.label or "",
    )

    if result.get("missing_bot_token"):
        raise HTTPException(status_code=503, detail="خدمة تيليجرام غير مفعلة حالياً")
    if result.get("attempted_count", 0) == 0:
        raise HTTPException(status_code=400, detail="لا يوجد حساب تيليجرام مرتبط لهذا الطالب أو ولي أمره")
    if result.get("sent_count", 0) == 0:
        raise HTTPException(status_code=502, detail="فشل إرسال الرسالة عبر تيليجرام")

    return {
        "message": "تم إرسال التذكير عبر تيليجرام بنجاح",
        "sent_count": result["sent_count"],
        "attempted_count": result["attempted_count"],
    }


@router.delete("/{fee_id}", status_code=204, dependencies=[Depends(require_staff)])
def delete_fee(
    fee_id: UUID,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    fee = db.query(Fee).filter(Fee.id == str(fee_id), Fee.is_deleted == False).first()
    if not fee:
        raise HTTPException(status_code=404, detail="الرسم غير موجود")
    fee.is_deleted = True
    fee.updated_by = current_user.id
    db.commit()
