from uuid import UUID
from typing import Optional
from pydantic import BaseModel, Field

class CourseBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    code: str = Field(..., min_length=1, max_length=20, pattern=r"^[A-Za-z0-9\-]+$")
    semester: str = Field(..., min_length=1, max_length=20)
    year: int = Field(..., ge=2000, le=2100)


class CourseCreate(CourseBase):
    pass


class CourseUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    code: Optional[str] = Field(None, min_length=1, max_length=20, pattern=r"^[A-Za-z0-9\-]+$")
    semester: Optional[str] = Field(None, min_length=1, max_length=20)
    year: Optional[int] = Field(None, ge=2000, le=2100)


class CourseAssignInstructor(BaseModel):
    user_id: UUID


class CourseOut(CourseBase):
    id: UUID

    model_config = {"from_attributes": True}