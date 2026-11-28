from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.db import get_session
from app.core.deps import AuthUser, get_current_user
from app.modules.reviews import service
from app.modules.reviews.schemas import ReviewCreate

router = APIRouter(prefix="/api/reviews")


@router.get("/products/{product_id}")
def list_reviews_by_product(
    product_id: int,
    session: Session = Depends(get_session),
) -> list[service.ReviewView]:
    return service.list_by_product(session, product_id)


@router.post("/products/{product_id}", status_code=status.HTTP_201_CREATED)
def create_review(
    product_id: int,
    review: ReviewCreate,
    current_user: AuthUser = Depends(get_current_user),
    session: Session = Depends(get_session),
) -> service.ReviewView:
    return service.create_review(
        session, product_id, current_user.id, review.stars, review.title, review.text
    )


@router.post("/{review_id}/helpful")
def mark_review_helpful(
    review_id: int,
    session: Session = Depends(get_session),
) -> service.ReviewView:
    return service.mark_helpful(session, review_id)
