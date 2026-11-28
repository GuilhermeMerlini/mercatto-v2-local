from datetime import datetime

from sqlmodel import Field, SQLModel

from app.core.clock import utcnow


class Review(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    product_id: int = Field(index=True)
    author_id: int
    stars: int
    title: str
    text: str | None = None
    helpful_count: int = 0
    created_at: datetime = Field(default_factory=utcnow)
