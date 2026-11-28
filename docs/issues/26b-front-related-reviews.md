---
id: 26b-front-related-reviews
title: "front: produtos relacionados e avaliações (parte 2 da issue 26)"
depends: [26a-front-product, 15-reviews-create-list, 16-reviews-helpful, 18-catalog-related]
provides: [frontend/src/components/product/RelatedProducts.tsx, frontend/src/components/product/ProductReviews.tsx, frontend/src/api/types.ts]
context_files: [frontend/DESIGN.md, frontend/src/styles/tokens.css, frontend/src/pages/Product.tsx, frontend/src/components/ProductCard.tsx, frontend/src/components/ui/Input.tsx, frontend/src/api/client.ts, frontend/src/api/types.ts, frontend/src/__tests__/issue_26b_related_reviews.test.tsx]
test_cmd: python harness/export_openapi.py > frontend/openapi.json && cd frontend && npm install --no-audit --no-fund --silent && npm run gen:api && { DEBUG_PRINT_LIMIT=1500 npx vitest run src/__tests__/issue_26a_product.test.tsx src/__tests__/issue_26b_related_reviews.test.tsx src/__tests__/issue_27_cart.test.tsx src/__tests__/issue_24a_layout_home.test.tsx; t=$?; npm run build; b=$?; [ $t -eq 0 ] && [ $b -eq 0 ]; }
max_iters: 4
---
# front: produtos relacionados e avaliações (parte 2 da issue 26)

Corresponde à issue #58 no GitHub. O backend já tem as rotas: avaliações (issues 15 e 16) e
relacionados (issue 18).

Os testes estão em `frontend/src/__tests__/issue_26b_related_reviews.test.tsx` e **não podem
ser alterados**. Os testes da 26a, da 27 (o buy-box fica na mesma página) e da 24a (layout)
também rodam e precisam continuar passando.

A interface é em **inglês**: os textos entre aspas abaixo são exatos (os testes procuram por eles).

**Estrutura:** as duas seções ficam em componentes novos, em `src/components/product/`, e a
página `src/pages/Product.tsx` (da 26a) só os renderiza depois do `</Card>`, dentro da `<div>`
raiz. Cada seção é um `<section aria-labelledby="...">` com um `<h2>` de mesmo `id` (os testes
procuram a seção pelo nome, como `region`). Não mexa no `App.tsx`, no `BuyBox` nem no resto da
página.

**Estilos:** não há Tailwind nem nenhuma biblioteca de CSS no projeto. Cada componente tem o seu
`.css`, importado no `.tsx`, com classes próprias que usam só `var(--token)` de `tokens.css`. O
CSS é global: use os prefixos `.related-` e `.reviews-` e não estilize elementos soltos (`li`,
`button`, `label`). Um teste da 24a confere que **toda `className` usada em `src/` existe em
algum `.css`**.

**Como escrever os arquivos:**
- com `### FILE` (arquivo inteiro, todos novos): `src/components/product/RelatedProducts.tsx`,
  `RelatedProducts.css`, `ProductReviews.tsx` e `ProductReviews.css`;
- com `### EDIT`: `src/pages/Product.tsx` (dois imports, a função de recarregar o produto e as
  duas linhas depois do `</Card>`) e `src/api/types.ts` (dois tipos novos).

Um bloco `### FILE` nunca leva marcadores `<<<<<<< SEARCH` / `>>>>>>> REPLACE`.

## O que já existe (importe, não reescreva)

- `../ProductCard`: `ProductCard({ product })`.
- `../ui`: `Button` (`variant?`, `loading?`), `Input` (`label` obrigatório; o `<label>` já fica
  ligado ao campo), `StarRating({ value, count? })` (rótulo acessível "Rated 4.0 out of 5"),
  `Spinner`, `ErrorMessage({ children })` (tem `role="alert"`).
- `../../auth/AuthContext`: `useAuth()` → `{ user }` (`null` deslogado).
- `../../api/client`: `api<T>(path, { method?, body? })`. O `body` é um **objeto**: o `api` já faz
  o `JSON.stringify`.

## `src/api/types.ts`

Acrescente, no mesmo estilo dos outros:

```ts
export type Review = components["schemas"]["ReviewView"];
export type RelatedProduct = components["schemas"]["RelatedProductOut"];
```

## Relacionados (`RelatedProducts({ productId })`)

`GET /api/catalog/products/:id/related?limit=6`. Seção "Related products" (`<h2>`) com um
`ProductCard` por produto, na ordem da API. Abaixo de cada card vai o motivo principal
(`primary_reason`), traduzido:

| `primary_reason` | Texto |
|---|---|
| `TOP_RATED_IN_CATEGORY` | Top rated in category |
| `LOWER_PRICE` | Lower price |
| `SAME_BRAND` | Same brand |
| `SIMILAR_NAME` | Similar |
| `HIGHER_RATED` | Higher rated |
| `SAME_CATEGORY` | Same category |

- `primary_reason` nulo → só o card, sem texto de motivo.
- Lista vazia **ou erro** na requisição → o componente devolve `null` (nem o título aparece).

## Avaliações (`ProductReviews({ product, onReviewPosted })`)

`GET /api/reviews/products/:id`. Seção "Reviews" (`<h2>`).

- Resumo, só se `product.review_count > 0`: `"<média> out of 5"` com `average_rating.toFixed(1)`
  (ex.: "4.5 out of 5") e `"<N> reviews"` ("1 review" no singular). Vem do **produto**, não da
  lista.
- Lista: um `<ul>` com um `<li>` por avaliação, na ordem da API. Cada `<li>` tem o autor
  (`author_name`), `StarRating` com `stars`, o título, o texto (se houver) e a data
  (`new Date(created_at).toLocaleDateString("en-US")`). Nada mais na seção usa `<li>`.
- Cada avaliação tem o botão "Helpful (N)", que chama `POST /api/reviews/:id/helpful` e troca a
  avaliação na lista pela que a API devolve (o número atualiza; as outras não mudam).
- Sem avaliações → "No reviews yet" (sem resumo e sem `<ul>`).
- Logado: formulário com o título "Write a review" (`<h3>`).
  - Nota de 1 a 5 em `<input type="radio">` (mesmo `name`), com rótulos "1 star", "2 stars" …
    "5 stars".
  - Campos "Title" (`Input`) e "Comment" (`<textarea>` com `<label>`; opcional) e o botão
    "Submit review".
  - Sem nota → `ErrorMessage` "Choose a rating", sem chamar a API.
  - Ao publicar: `POST /api/reviews/products/:id` com `{ stars, title, text }` (`text` é `null`
    se o comentário estiver vazio). A avaliação devolvida entra no **topo** da lista, o formulário
    é limpo e chama `onReviewPosted()`.
- Deslogado: link "Sign in to write a review" para `/signin?next=/products/:id`, sem formulário.

## `src/pages/Product.tsx`

`onReviewPosted` recarrega o produto (`GET /api/catalog/products/:id`) **sem** voltar ao
`Spinner` (só `setProduct` com o resultado), para o resumo da nota média atualizar. Depois do
`</Card>`:

```tsx
<RelatedProducts productId={product.id} />
<ProductReviews product={product} onReviewPosted={reloadProduct} />
```
