from typing import Optional

from pydantic import BaseModel, Field, validator


class ReviewCreate(BaseModel):
    stars: int = Field(..., ge=1, le=5)
    title: str = Field(..., min_length=1, max_length=255)
    text: Optional[str] = Field(None, max_length=2000)

    @validator("title")
    def title_must_not_be_empty(cls, v):
        if not v or not v.strip():
            raise ValueError("Title must not be empty")
        return v.strip()
