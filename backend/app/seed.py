import csv
import random
from datetime import timedelta
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Optional

from sqlmodel import Session

from app.core.clock import utcnow
from app.core.db import engine
from app.core.errors import ConflictError
from app.modules.catalog import service as catalog
from app.modules.reviews import service as reviews
from app.modules.users import service as users


def seed(session: Session, limit: Optional[int] = None) -> dict:
    # O seller1 funciona como marcador: se já existe, o seed já rodou.
    try:
        seller1 = users.register(session, "Seller 1", "seller1@mercatto.dev", "mercatto123", "SELLER")
    except ConflictError:
        return {"users": 0, "products": 0}
    seller2 = users.register(session, "Seller 2", "seller2@mercatto.dev", "mercatto123", "SELLER")
    users.register(session, "Buyer", "buyer@mercatto.dev", "mercatto123", "BUYER")

    # Read and create products
    products_created = 0
    seller_ids = [seller1.id, seller2.id]
    seller_index = 0

    csv_path = Path(__file__).parent / "seed_data" / "products.csv"
    with csv_path.open(newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            if limit is not None and products_created >= limit:
                break

            try:
                price = Decimal(row["price"])
            except (InvalidOperation, KeyError, TypeError):
                continue
            if not price.is_finite() or price <= 0:
                continue

            price_cents = round(price * 100)
            name = row["name"]
            brand = name.split()[0] if name else None

            product_data = catalog.ProductData(
                name=name,
                price_cents=price_cents,
                stock=int(row["stock_quantity"]),
                category=row["category"],
                image_url=row["image_url"],
                brand=brand,
            )

            seller_id = seller_ids[seller_index]
            catalog.create_product(session, seller_id, product_data)
            products_created += 1
            seller_index = (seller_index + 1) % len(seller_ids)

    return {"users": 3, "products": products_created}


# ---------- reviews de exemplo ----------

# Produto que fica sem nenhuma review, para mostrar ao vivo a nota e a média mudando.
DEMO_PRODUCT_NAME = "Women's Classic Ultra Mini Fashion Boot"

REVIEWERS = [
    "Alice Moreira", "Bruno Tavares", "Carla Nunes", "Diego Prado",
    "Elisa Rocha", "Felipe Arantes", "Gabriela Lins", "Henrique Sales",
]

# Distribuição típica de lojas online: muitas notas altas e uma cauda de notas baixas.
STAR_WEIGHTS = {5: 45, 4: 30, 3: 12, 2: 7, 1: 6}

REVIEW_TEXTS = {
    5: [
        ("Excellent", "Exactly as described and arrived well packed. Would buy again."),
        ("Love it", "Great quality for the price. Using it every day."),
        ("Highly recommend", "Exceeded my expectations. Worth every penny."),
        ("Perfect", None),
    ],
    4: [
        ("Very good", "Good quality overall, just took a few extra days to arrive."),
        ("Happy with it", "Does the job well. Minor details could be better."),
        ("Solid purchase", None),
    ],
    3: [
        ("It's okay", "Works, but feels a bit cheaper than in the pictures."),
        ("Average", "Nothing special. Fine for the price."),
    ],
    2: [
        ("Disappointed", "Quality is below what I expected from the description."),
        ("Not great", "Had some issues after the first week."),
    ],
    1: [
        ("Would not buy again", "Arrived damaged and the replacement took weeks."),
        ("Poor quality", "Stopped working almost right away."),
    ],
}


def seed_reviews(session: Session, rng_seed: int = 42) -> dict:
    """Cria 8 usuários avaliadores e de 1 a 6 reviews por produto, menos no DEMO_PRODUCT_NAME.

    Fica fora de `seed()` porque o contrato dele (issue 19) é só usuários e produtos.
    O primeiro avaliador funciona como marcador: se já existe, as reviews já foram criadas.
    """
    rng = random.Random(rng_seed)
    reviewer_ids = []
    for i, name in enumerate(REVIEWERS, start=1):
        try:
            user = users.register(session, name, f"reviewer{i}@mercatto.dev", "mercatto123", "BUYER")
        except ConflictError:
            if i == 1:
                return {"reviewers": 0, "reviews": 0}
            raise
        reviewer_ids.append(user.id)

    now = utcnow()
    stars_choices, stars_weights = list(STAR_WEIGHTS), list(STAR_WEIGHTS.values())
    created = 0
    page = 1
    while True:
        items, total = catalog.list_products(session, page=page, page_size=100)
        for product in items:
            if product.name == DEMO_PRODUCT_NAME:
                continue
            for author_id in rng.sample(reviewer_ids, rng.randint(1, 6)):
                stars = rng.choices(stars_choices, stars_weights)[0]
                title, text = rng.choice(REVIEW_TEXTS[stars])
                created_at = now - timedelta(days=rng.randint(1, 365), minutes=rng.randint(0, 1439))
                reviews.create_review(
                    session, product.id, author_id, stars, title, text, created_at=created_at
                )
                created += 1
        if page * 100 >= total:
            break
        page += 1

    return {"reviewers": len(reviewer_ids), "reviews": created}


if __name__ == "__main__":
    from app.core.db import init_db

    init_db()
    with Session(engine) as session:
        print(seed(session))
        print(seed_reviews(session))
