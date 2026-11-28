---
id: 18b-catalog-related-endpoint
title: "catalog: busca e endpoint de produtos relacionados (parte 2 da issue 18)"
depends: [06-catalog-read, 18a-catalog-related-score]
provides: [backend/app/modules/catalog/service.py]
context_files: [backend/app/modules/catalog/models.py, backend/app/modules/catalog/schemas.py, backend/app/modules/catalog/service.py, backend/app/modules/catalog/router.py, backend/tests/conftest.py, backend/tests/test_issue_18_catalog_related.py]
test_cmd: cd backend && python -m pytest tests/test_issue_18_catalog_related.py tests/test_issue_06_catalog_read.py -q
max_iters: 4
---
# catalog: busca e endpoint de produtos relacionados (parte 2 da issue 18)

Os testes estão em `backend/tests/test_issue_18_catalog_related.py` e **não podem ser
alterados**. Rodam todos, inclusive os da parte 1, junto com os da issue 06.

O arquivo `catalog/related.py` já existe (parte 1, `18a`): use `RelatedReason`, `name_tokens`,
`longest_name_tokens`, `is_real_brand`, `score` e `sort_key` dele e **não o altere**. Altere
`catalog/service.py`, `catalog/schemas.py` e `catalog/router.py` com blocos EDIT, sem mexer nas
funções que já existem.

## service.py

Siga o estilo do arquivo: `select` do `sqlalchemy`, `session.execute(stmt).scalars().all()` e
`_to_view` para converter `Product` em `ProductView`.

- `from app.modules.catalog import related` e `from app.modules.catalog.related import
  RelatedReason  # noqa: F401` (reexportado: os testes usam `service.RelatedReason`).
- `RelatedProduct`: dataclass congelada com `product: ProductView`, `score: float` (arredondado
  a 3 casas), `primary_reason: RelatedReason | None` (o primeiro de `reasons`, ou `None`) e
  `reasons: list[RelatedReason]`.
- `find_related(session, product_id, limit=6) -> list[RelatedProduct]`:
  1. `current = get_product(session, product_id)` (inexistente → `NotFoundError`).
  2. Candidatos da **mesma categoria**: `category == current.category`, `stock > 0`,
     `id != current.id`, ordem por `id`, `limit(200)`.
  3. Só se forem menos que `limit`, busque candidatos de **outras** categorias
     (`category != current.category`, `stock > 0`), sem repetir ids:
     - se `related.is_real_brand(current.brand)`: até 50 com
       `func.lower(func.trim(Product.brand)) == current.brand.strip().lower()`;
     - até 50 cujo nome contém um dos `related.longest_name_tokens(current.name, 3)`
       (`or_(*[Product.name.ilike(f"%{t}%") for t in tokens])`; pule se não houver tokens).

     Desses, ficam só os que têm `SAME_BRAND` ou `SIMILAR_NAME` em `reasons`. Nunca complete a
     lista com produtos sem relação.
  4. `category_top_rating`: `max(average_rating)` dos produtos da categoria de `current` com
     `review_count > 0` (`None` se não houver).
  5. Pontue todos com `related.score(current, candidato, category_top_rating)`, ordene por
     `related.sort_key`, corte em `limit` e devolva `RelatedProduct`.

## schemas.py

`RelatedProductOut(BaseModel)` com `product: ProductOut`, `score: float`,
`primary_reason: RelatedReason | None` e `reasons: list[RelatedReason]`, e a mesma
`class Config: from_attributes = True` do `ProductOut`.

## router.py

`GET "/products/{product_id}/related"` (público), `response_model=list[RelatedProductOut]`,
com `limit: int = Query(6, ge=1, le=20)` (fora disso → **422**), chamando
`service.find_related(session, product_id, limit)`. Produto inexistente → **404** (o
`NotFoundError` já vira 404 no handler global).
