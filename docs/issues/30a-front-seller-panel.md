---
id: 30a-front-seller-panel
title: "front: painel do vendedor, abas, visão geral e pedidos (parte 1 da issue 30)"
depends: [29a-front-orders-list, 17-sellers-dashboard]
provides: [frontend/src/pages/SellerPanel.tsx, frontend/src/pages/SellerPanel.css, frontend/src/api/types.ts, frontend/src/components/seller/SellerProducts.tsx]
context_files: [frontend/DESIGN.md, frontend/src/styles/tokens.css, frontend/src/api/client.ts, frontend/src/api/types.ts, frontend/src/lib/orderStatus.ts, frontend/src/pages/SellerPanel.tsx, backend/app/modules/sellers/schemas.py, frontend/src/__tests__/issue_30a_seller_panel.test.tsx]
test_cmd: python harness/export_openapi.py > frontend/openapi.json && cd frontend && npm install --no-audit --no-fund --silent && npm run gen:api && { DEBUG_PRINT_LIMIT=1500 npx vitest run src/__tests__/issue_30a_seller_panel.test.tsx src/__tests__/issue_24a_layout_home.test.tsx; t=$?; npm run build; b=$?; [ $t -eq 0 ] && [ $b -eq 0 ]; }
max_iters: 4
---
# front: painel do vendedor, abas, visão geral e pedidos (parte 1 da issue 30)

Os testes estão em `frontend/src/__tests__/issue_30a_seller_panel.test.tsx` e **não podem ser
alterados**. Os testes da 24a (layout) também rodam e precisam continuar passando. O backend dos
vendedores (issue 17) já existe. A aba Products fica para a 30b: aqui ela só ganha um componente
vazio.

A interface é em **inglês**: os textos entre aspas abaixo são exatos (os testes procuram por eles).

**Estrutura das páginas:** o `App.tsx` já tem a rota `/seller` (com `RequireAuth role="SELLER"`,
que manda quem não é vendedor para `/`) e importa a página como **default**
(`import SellerPanel from "./pages/SellerPanel"`), então o arquivo termina em `export default`.
Não mexa no `App.tsx`. O `Layout` já renderiza o `<main>` em volta da página: a raiz da página é
uma `<div>`, **nunca** outro `<main>`.

**Estilos:** não há Tailwind nem nenhuma biblioteca de CSS no projeto. A página tem o seu `.css`,
importado no `.tsx`, com classes próprias que usam só `var(--token)` de `tokens.css`. O CSS é
global: use o prefixo `.seller-` e não estilize elementos soltos (`li`, `button`, `dl`,
`label`). Um teste da 24a confere que **toda `className` usada em `src/` existe em algum `.css`**.

**Como escrever os arquivos:**
- com `### FILE` (arquivo inteiro): `src/pages/SellerPanel.tsx` (hoje é só um placeholder de 5
  linhas), `src/pages/SellerPanel.css` (novo) e `src/components/seller/SellerProducts.tsx` (novo,
  exatamente com o conteúdo abaixo);
- com `### EDIT`: `src/api/types.ts`.

```tsx
// src/components/seller/SellerProducts.tsx (a 30b implementa)
export function SellerProducts(_props: { sellerId: number }) {
  return null;
}
```

Não altere `orderStatus.ts`, `date.ts`, `money.ts` nem os componentes de `components/ui`: só
importe. Um bloco `### FILE` nunca leva marcadores `<<<<<<< SEARCH` / `>>>>>>> REPLACE`.

## O que já existe (importe, não reescreva)

- `../components/ui`: `Button` (props de `<button>` + `variant?: "primary" | "secondary" |
  "ghost"`, `loading?`; com `loading` fica `disabled`), `Card` (`as?: "div" | "article" |
  "section"`), `Spinner`, `ErrorMessage({ children })` (tem `role="alert"`) e
  `EmptyState({ title, children? })` (o `title` vira um `<h2>`).
- `../auth/AuthContext`: `useAuth()` → `{ user }`. Dentro da rota, `user` nunca é `null`: o id
  do vendedor é `user!.id`.
- `../lib/money`: `formatCents(cents)` → "$1,234.56".
- `../lib/date`: `formatDate(value)` → "Nov 28, 2026".
- `../lib/orderStatus`: `orderStatusText(order)` → "Preparing shipment", "Shipped", "Payment
  declined"…
- `../api/client`: `api<T>(path, { method?, body? })` e `ApiError` (com `.status` e `.detail`).

## Tipos

Acrescente em `src/api/types.ts`:

```ts
export type SellerProductPage = components["schemas"]["Page_SellerProductOut_"];
export type SellerOrder = components["schemas"]["SellerOrderOut"];
export type SellerMetrics = components["schemas"]["SellerMetricsOut"];
```

- `SellerProductPage`: `{ items, total, page, page_size }`; cada item tem os campos de `Product`
  (`id`, `name`, `description`, `price_cents`, `list_price_cents`, `stock`, `category`,
  `image_url`, `brand`, `model_number`, `warranty_months`, `average_rating`, …).
- `SellerOrder`: `{ id, buyer_id, status, fulfillment_status, created_at, items, subtotal_cents }`;
  cada item é `{ product_id, quantity, unit_price_cents }`. `status` e `fulfillment_status` são
  `string` no tipo gerado, então importe também o `Order` de `../api/types` e chame
  `orderStatusText(order as Pick<Order, "status" | "fulfillment_status">)`.
- `SellerMetrics`: `{ total_revenue_cents, low_stock_products }` (lista de produtos).

## Página e abas

Um `<h1>` "Seller dashboard" e três abas acessíveis:

- um elemento com `role="tablist"` com três `<button role="tab">`, nesta ordem: "Overview",
  "Products" e "Orders". Cada aba tem um `id` (ex.: `seller-tab-products`) e
  `aria-selected={ativa}` (`true` só na ativa, `false` nas outras);
- **um só** `role="tabpanel"`, o da aba ativa, com `aria-labelledby` apontando para o `id` da
  aba (assim o painel tem o nome da aba). Não renderize os painéis das outras abas.

A aba ativa vem de `useSearchParams()`: `?tab=overview|products|orders`. Sem `tab` ou com um valor
desconhecido, a ativa é "Overview". Clicar numa aba chama `setSearchParams({ tab: "products" })`
(ou `overview` / `orders`). Cada aba carrega os próprios dados quando aparece (um componente por
aba, cada um com o seu `useEffect`). O painel da aba Products renderiza só
`<SellerProducts sellerId={user!.id} />`, que a 30b vai implementar.

## Overview

Ao montar, chama `GET /api/sellers/:id/metrics` e `GET /api/sellers/:id/orders`.

- Enquanto carrega: o `Spinner`. Se uma das duas falhar: `ErrorMessage` com
  "Could not load your dashboard".
- Um `<dl>` com dois pares `<dt>`/`<dd>`, o `<dd>` **logo depois** do seu `<dt>`:
  - `<dt>` "Revenue" → `<dd>` com `formatCents(total_revenue_cents)`;
  - `<dt>` "Orders received" → `<dd>` só com a quantidade de pedidos (ex.: "3").
- Um `<section aria-labelledby="...">` com um `<h2>` "Low stock" e:
  - com produtos: um `<ul>`, cada produto num `<li>` com o nome e o texto `"Stock: " + stock`
    (ex.: "Stock: 4");
  - sem produtos: o texto "No products with low stock", sem `<ul>`.

## Orders

Ao montar, `GET /api/sellers/:id/orders` (`api<SellerOrder[]>`). Enquanto carrega: o `Spinner`.
Sem pedidos: `EmptyState` com o título "No orders yet".

Cada pedido, na ordem da API, num `<Card as="article">` com:

- um `<h2>` "Order #<id>";
- "Placed on <formatDate(created_at)>" (ex.: "Placed on Nov 28, 2026"), num elemento só seu;
- os itens num `<ul>`, cada item num `<li>` com `"Product #" + product_id` e
  `"Qty: " + quantity` (ex.: "Product #7" e "Qty: 2"). Não ponha outros `<li>` no `<article>`;
- "Subtotal: <formatCents(subtotal_cents)>" (ex.: "Subtotal: $80.00"), num elemento só seu;
- o status, com `orderStatusText`, num elemento só seu;
- o botão da próxima etapa, **só** se `status === "PAID"` e ainda não entregue:

  | `fulfillment_status` | Botão | Envia |
  |---|---|---|
  | `NOT_SHIPPED` | "Mark as shipped" | `SHIPPED` |
  | `SHIPPED` | "Mark as out for delivery" | `OUT_FOR_DELIVERY` |
  | `OUT_FOR_DELIVERY` | "Mark as delivered" | `DELIVERED` |

  Sem botão nos outros casos (entregue, `FAILED`, `CANCELLED`…): o `<article>` fica sem nenhum
  botão.

Ao clicar: limpa o erro anterior e chama `POST /api/sellers/:id/orders/:order_id/fulfillment` com
`{ status }`. Sucesso → troca **só aquele** pedido na lista pela resposta. Erro (`ApiError`, ex.:
409) → um único `ErrorMessage` na aba com o `err.detail`; o pedido continua como estava e o botão
volta a ficar habilitado.
