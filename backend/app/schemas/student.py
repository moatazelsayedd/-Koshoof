from uuid import UUID
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, EmailStr, Field
from app.models.student import StudentYear


class StudentBase(BaseModel):
    full_name:    str = Field(..., min_length=1, max_length=150)
    student_code: str = Field(..., min_length=1, max_length=50) # Parent Telegram / Code
    bio:          Optional[str] = Field(None, max_length=500)
    photo_url:    Optional[str] = None
    student_telegram_chat_id: Optional[str] = None
    parent_telegram_chat_id:  Optional[str] = None


class StudentCreate(StudentBase):
    email:         Optional[EmailStr] = None
    year:          StudentYear
    student_phone: Optional[str] = None
    parent_phone:  Optional[str] = None


class StudentUpdate(BaseModel):
    full_name:                Optional[str]        = Field(None, min_length=1, max_length=150)
    student_code:             Optional[str]        = Field(None, min_length=1, max_length=50)
    email:                    Optional[str]        = None
    notification_email:       Optional[str]        = None
    year:                     Optional[StudentYear] = None
    bio:                      Optional[str]        = Field(None, max_length=500)
    photo_url:                Optional[str]        = None
    student_phone:            Optional[str]        = None
    parent_phone:             Optional[str]        = None
    student_telegram_chat_id: Optional[str]        = None
    parent_telegram_chat_id:  Optional[str]        = None


class StudentOut(StudentBase):
    id:                       UUID
    email:                    Optional[str]        = None
    notification_email:       Optional[str]        = None
    year:                     Optional[StudentYear] = None
    student_phone:            Optional[str]        = None
    parent_phone:             Optional[str]        = None
    is_account_activated:     bool                 = False
    telegram_student_id:      Optional[int]        = None
    telegram_parent_id:       Optional[int]        = None
    student_telegram_chat_id: Optional[str]        = None
    parent_telegram_chat_id:  Optional[str]        = None
    is_deleted:               bool                 = False
    registered_at:            datetime

    model_config = {"from_attributes": True}