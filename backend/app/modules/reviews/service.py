from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal

from sqlalchemy import update
from sqlmodel import Session, select

from app.core.errors import InvalidInputError, NotFoundError
from app.modules.catalog.service import get_product, update_rating
from app.modules.reviews.models import Review
from app.modules.users.service import find_user


@dataclass(frozen=True)
class ReviewView:
    id: int
    product_id: int
    author_id: int
    author_name: str
    stars: int
    title: str
    text: str | None
    helpful_count: int
    created_at: datetime


@dataclass(frozen=True)
class RatingAggregate:
    product_id: int
    average_rating: float
    review_count: int


def _to_view(session: Session, review: Review) -> ReviewView:
    user = find_user(session, review.author_id)
    author_name = user.name if user and user.name else "Usuário"
    return ReviewView(
        id=review.id,
        product_id=review.product_id,
        author_id=review.author_id,
        author_name=author_name,
        stars=review.stars,
        title=review.title,
        text=review.text,
        helpful_count=review.helpful_count,
        created_at=review.created_at,
    )


def create_review(
    session: Session,
    product_id: int,
    author_id: int,
    stars: int,
    title: str,
    text: str | None = None,
    created_at: datetime | None = None,
) -> ReviewView:
    """`created_at` só é passado pelo seed, para espalhar as datas; a API usa a hora atual."""
    if stars < 1 or stars > 5:
        raise InvalidInputError("Stars must be between 1 and 5")
    if not title or not title.strip():
        raise InvalidInputError("Title must not be empty")

    get_product(session, product_id)  # NotFoundError se o produto não existe

    review = Review(product_id=product_id, author_id=author_id, stars=stars, title=title.strip(), text=text)
    if created_at is not None:
        review.created_at = created_at
    session.add(review)
    session.commit()
    session.refresh(review)

    aggregate = get_aggregate(session, product_id)
    update_rating(session, product_id, aggregate.average_rating, aggregate.review_count)

    return _to_view(session, review)


def list_by_product(session: Session, product_id: int) -> list[ReviewView]:
    stmt = (
        select(Review)
        .where(Review.product_id == product_id)
        .order_by(Review.created_at.desc(), Review.id.desc())
    )
    return [_to_view(session, review) for review in session.exec(stmt).all()]


def get_aggregate(session: Session, product_id: int) -> RatingAggregate:
    stars = session.exec(select(Review.stars).where(Review.product_id == product_id)).all()
    if not stars:
        return RatingAggregate(product_id=product_id, average_rating=0.0, review_count=0)

    average_rating = float(round(Decimal(sum(stars)) / Decimal(len(stars)), 2))
    return RatingAggregate(product_id=product_id, average_rating=average_rating, review_count=len(stars))


def mark_helpful(session: Session, review_id: int) -> ReviewView:
    result = session.execute(
        update(Review).where(Review.id == review_id).values(helpful_count=Review.helpful_count + 1)
    )
    session.commit()
    if result.rowcount == 0:
        raise NotFoundError("Review not found")
    return _to_view(session, session.get(Review, review_id))
