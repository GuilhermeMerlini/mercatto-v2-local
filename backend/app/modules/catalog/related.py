from __future__ import annotations

import re
from dataclasses import dataclass
from enum import Enum
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from app.modules.catalog.service import ProductView

# Stop words para nomes e marcas
NAME_STOP_WORDS = {
    "the", "and", "for", "with", "from", "into", "your", "you", "our", "this", "that", "are", "all",
    "pack", "packs", "set", "sets", "new", "inch", "inches", "piece", "pieces", "pcs", "count", "size",
    "men", "mens", "women", "womens", "kids", "kid", "boys", "girls", "baby", "unisex", "adult", "adults"
}

BRAND_STOP_WORDS = {
    "women's", "womens", "men's", "mens", "kids", "kids'", "kid's", "boys", "boys'", "boy's", "girls",
    "girls'", "girl's", "children's", "baby", "toddler", "unisex", "adult", "the", "a", "an", "new",
    "pack", "set", "wireless", "portable", "premium", "large", "small", "mini", "stainless", "adjustable",
    "universal", "professional", "original"
}


class RelatedReason(str, Enum):
    TOP_RATED_IN_CATEGORY = "TOP_RATED_IN_CATEGORY"
    LOWER_PRICE = "LOWER_PRICE"
    SAME_BRAND = "SAME_BRAND"
    SIMILAR_NAME = "SIMILAR_NAME"
    HIGHER_RATED = "HIGHER_RATED"
    SAME_CATEGORY = "SAME_CATEGORY"


def name_tokens(name: str | None) -> set[str]:
    if not name:
        return set()
    tokens = re.split(r"[\W_]+", name.lower())
    return {t for t in tokens if len(t) >= 3 and not t.isdigit() and t not in NAME_STOP_WORDS}


def longest_name_tokens(name: str, limit: int) -> list[str]:
    tokens = name_tokens(name)
    return sorted(tokens, key=lambda t: (-len(t), t))[:limit]


def is_real_brand(brand: str | None) -> bool:
    if not brand or not brand.strip():
        return False
    clean_brand = brand.strip().lower().replace("’", "'")
    if any(char.isdigit() for char in clean_brand):
        return False
    if clean_brand in NAME_STOP_WORDS | BRAND_STOP_WORDS:
        return False
    return True


def same_brand(a: str | None, b: str | None) -> bool:
    if not a or not b:
        return False
    return is_real_brand(a) and is_real_brand(b) and a.strip().lower() == b.strip().lower()


@dataclass(frozen=True)
class Scored:
    product: ProductView
    score: float
    reasons: list[RelatedReason]


def score(current: ProductView, candidate: ProductView, category_top_rating: float | None) -> Scored:
    same_category = current.category == candidate.category
    brand_match = same_brand(current.brand, candidate.brand)
    reviewed = candidate.review_count > 0
    current_tokens = name_tokens(current.name)
    candidate_tokens = name_tokens(candidate.name)
    common = current_tokens & candidate_tokens
    union = current_tokens | candidate_tokens

    points = 0.0
    if same_category:
        points += 3.0
    if brand_match:
        points += 2.0
    if union:
        points += 2.0 * len(common) / len(union)
    if current.price_cents > 0:
        diff = abs(candidate.price_cents - current.price_cents) / current.price_cents
        points += 1.5 * max(0.0, 1 - diff)
    if reviewed:
        points += 1.0 * candidate.average_rating / 5

    # na ordem do enum, que é a prioridade
    checks = {
        RelatedReason.TOP_RATED_IN_CATEGORY: same_category and reviewed and category_top_rating is not None
        and candidate.average_rating >= category_top_rating,
        RelatedReason.LOWER_PRICE: same_category and candidate.price_cents < current.price_cents,
        RelatedReason.SAME_BRAND: brand_match,
        RelatedReason.SIMILAR_NAME: len(common) >= 2,
        RelatedReason.HIGHER_RATED: reviewed and candidate.average_rating > current.average_rating,
        RelatedReason.SAME_CATEGORY: same_category,
    }
    reasons = [reason for reason in RelatedReason if checks[reason]]
    return Scored(product=candidate, score=points, reasons=reasons)


def sort_key(scored: Scored) -> tuple[float, int, int]:
    return (-scored.score, -scored.product.review_count, scored.product.id)
