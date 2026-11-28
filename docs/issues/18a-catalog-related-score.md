---
id: 18a-catalog-related-score
title: "catalog: pontuação de produtos relacionados (parte 1 da issue 18)"
depends: [06-catalog-read]
provides: [backend/app/modules/catalog/related.py]
context_files: [backend/tests/test_issue_18_catalog_related.py]
test_cmd: cd backend && python -m pytest tests/test_issue_18_catalog_related.py -q -k "reason_priority or name_tokens or brand or score or reasons_ or sort_key"
max_iters: 4
---
# catalog: pontuação de produtos relacionados (parte 1 da issue 18)

Testes: as funções puras de `backend/tests/test_issue_18_catalog_related.py`, selecionadas com
`-k "reason_priority or name_tokens or brand or score or reasons_ or sort_key"` (não podem ser
alterados). A busca no banco e o endpoint são da parte 2 (`18b`): **crie só o arquivo
`backend/app/modules/catalog/related.py`** e não mexa em `service.py`, `router.py` nem `schemas.py`.

## `catalog/related.py` (puro: sem banco, sem FastAPI)

Os produtos são objetos com os atributos de `ProductView` (`id`, `name`, `category`, `brand`,
`price_cents`, `average_rating`, `review_count`, `stock`); os testes passam um `SimpleNamespace`.
Para tipá-los sem import circular, use `from __future__ import annotations` e
`if TYPE_CHECKING: from app.modules.catalog.service import ProductView`. **Não importe nada de
`service` fora do `if TYPE_CHECKING`.**

- `RelatedReason(str, Enum)`, nesta ordem (é a prioridade): `TOP_RATED_IN_CATEGORY`,
  `LOWER_PRICE`, `SAME_BRAND`, `SIMILAR_NAME`, `HIGHER_RATED`, `SAME_CATEGORY`. O valor de cada
  membro é o próprio nome.
- `name_tokens(name: str | None) -> set[str]`: `None` ou vazio → `set()`. Minúsculas, divididas
  em não-alfanuméricos (`re.split(r"[\W_]+", name.lower())`).
  - Mantém tokens com 3+ caracteres.
  - Descarta números puros (`token.isdigit()`) e as stop words: `the and for with from into
    your you our this that are all pack packs set sets new inch inches piece pieces pcs count
    size men mens women womens kids kid boys girls baby unisex adult adults`.
- `longest_name_tokens(name, limit) -> list[str]`: os `limit` tokens de `name_tokens` mais
  longos; empate em ordem alfabética (`sorted(tokens, key=lambda t: (-len(t), t))[:limit]`).
- `is_real_brand(brand: str | None) -> bool`. Compare `brand.strip().lower()`, com `’` trocado
  por `'`. Falso se:
  - for `None`, vazio ou tiver dígito;
  - for uma das stop words acima;
  - estiver em `women's womens men's mens kids kids' kid's boys boys' boy's girls girls' girl's
    children's baby toddler unisex adult the a an new pack set wireless portable premium large
    small mini stainless adjustable universal professional original`.
- `same_brand(a, b) -> bool`: `is_real_brand(a)` e `is_real_brand(b)` e
  `a.strip().lower() == b.strip().lower()`.
- `Scored`: dataclass com `product`, `score: float` e `reasons: list[RelatedReason]`.
- `score(current, candidate, category_top_rating: float | None) -> Scored`.

  Pontos (some tudo):
  - mesma categoria: +3.0;
  - `same_brand`: +2.0;
  - nome: +2.0 × Jaccard dos `name_tokens` (`len(a & b) / len(a | b)`; 0 se a união é vazia);
  - preço: +1.5 × `max(0, 1 − |p_cand − p_atual| / p_atual)`, com `p = price_cents`; 0 se
    `p_atual <= 0`;
  - nota: +1.0 × `candidate.average_rating / 5`, só se `candidate.review_count > 0`.

  Motivos: monte `reasons` testando nesta ordem, que é a do enum:
  1. `TOP_RATED_IN_CATEGORY`: mesma categoria, `candidate.review_count > 0`,
     `category_top_rating is not None` e `candidate.average_rating >= category_top_rating`;
  2. `LOWER_PRICE`: mesma categoria e `candidate.price_cents < current.price_cents`;
  3. `SAME_BRAND`: `same_brand`;
  4. `SIMILAR_NAME`: 2+ tokens em comum (`len(a & b) >= 2`);
  5. `HIGHER_RATED`: `candidate.review_count > 0` e
     `candidate.average_rating > current.average_rating`;
  6. `SAME_CATEGORY`: mesma categoria.
- `sort_key(scored: Scored)`: score desc, `review_count` do produto desc, `id` asc
  (`(-scored.score, -scored.product.review_count, scored.product.id)`).
