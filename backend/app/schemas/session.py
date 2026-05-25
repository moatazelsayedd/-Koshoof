from uuid import UUID
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field, field_validator

from app.models.session import SessionStatus
from app.schemas.course import CourseOut


class SessionBase(BaseModel):
    course_id:    UUID
    session_name: str = Field(..., min_length=1, max_length=200)


class SessionCreate(SessionBase):
    group_id:                Optional[UUID] = None
    expected_latitude:      Optional[float] = None
    expected_longitude:     Optional[float] = None
    location_anchor_accuracy_meters: Optional[float] = Field(None, ge=0, le=2000)
    location_radius_meters: int = Field(50, ge=40, le=200)

    @field_validator("expected_latitude")
    @classmethod
    def validate_latitude(cls, v: Optional[float]) -> Optional[float]:
        if v is not None and not (-90.0 <= v <= 90.0):
            raise ValueError("expected_latitude must be between -90 and 90")
        return v

    @field_validator("expected_longitude")
    @classmethod
    def validate_longitude(cls, v: Optional[float]) -> Optional[float]:
        if v is not None and not (-180.0 <= v <= 180.0):
            raise ValueError("expected_longitude must be between -180 and 180")
        return v


class SessionUpdate(BaseModel):
    session_name: Optional[str] = Field(None, min_length=1, max_length=200)


class SessionOut(SessionBase):
    id:         UUID
    created_by: UUID
    status:     SessionStatus
    opened_at:  datetime
    closed_at:  Optional[datetime]       = None
    group_id:               Optional[UUID]  = None
    expected_latitude:      Optional[float] = None
    expected_longitude:     Optional[float] = None
    location_anchor_accuracy_meters: Optional[float] = None
    location_radius_meters: int             = 200

    model_config = {"from_attributes": True}


class SessionWithCourse(SessionOut):
    course: CourseOut

    model_config = {"from_attributes": True}