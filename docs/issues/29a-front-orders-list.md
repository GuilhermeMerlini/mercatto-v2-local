---
id: 29a-front-orders-list
title: "front: status, datas e meus pedidos (parte 1 da issue 29)"
depends: [28-front-checkout]
provides: [frontend/src/lib/orderStatus.ts, frontend/src/lib/date.ts]
context_files: [frontend/DESIGN.md, frontend/src/styles/tokens.css, frontend/src/api/client.ts, frontend/src/api/types.ts, frontend/src/pages/Orders.tsx, backend/app/modules/orders/schemas.py, frontend/src/__tests__/issue_29a_orders_list.test.tsx]
test_cmd: python harness/export_openapi.py > frontend/openapi.json && cd frontend && npm install --no-audit --no-fund --silent && npm run gen:api && { DEBUG_PRINT_LIMIT=1500 npx vitest run src/__tests__/issue_29a_orders_list.test.tsx src/__tests__/issue_24a_layout_home.test.tsx; t=$?; npm run build; b=$?; [ $t -eq 0 ] && [ $b -eq 0 ]; }
max_iters: 4
---
# front: status, datas e meus pedidos (parte 1 da issue 29)

Os testes estão em `frontend/src/__tests__/issue_29a_orders_list.test.tsx` e **não podem ser
alterados**. Os testes da 24a (layout) também rodam e precisam continuar passando.

A interface é em **inglês**: os textos entre aspas abaixo são exatos (os testes procuram por eles).

**Estrutura das páginas:** o `App.tsx` já tem a rota `/orders` (com `RequireAuth`) e importa a
página como **default** (`import Orders from "./pages/Orders"`), então o arquivo termina em
`export default`. Não mexa no `App.tsx`. O `Layout` já renderiza o `<main>` em volta da página: a
raiz da página é uma `<div>`, **nunca** outro `<main>`.

**Estilos:** não há Tailwind nem nenhuma biblioteca de CSS no projeto. Cada página tem o seu
`.css`, importado no `.tsx`, com classes próprias que usam só `var(--token)` de `tokens.css`. O
CSS é global: use o prefixo `.orders-` e não estilize elementos soltos (`li`, `button`, `h2`).
Um teste da 24a confere que **toda `className` usada em `src/` existe em algum `.css`**.

**Como escrever os arquivos:** todos com `### FILE` (arquivo inteiro): `src/lib/orderStatus.ts`
(novo), `src/lib/date.ts` (novo), `src/pages/Orders.tsx` (hoje é só um placeholder de 5 linhas) e
`src/pages/Orders.css` (novo). Um bloco `### FILE` nunca leva marcadores `<<<<<<< SEARCH` /
`>>>>>>> REPLACE`.

## API dos componentes de `components/ui` (importe de `../components/ui`)

- `Card`: `as?: "div" | "article" | "section"`, `className?`, `children`.
- `Price`: `cents: number`, `listCents?: number | null`.
- `Spinner`, `ErrorMessage({ children })` (tem `role="alert"`), `EmptyState({ title, children? })`.

O tipo `Order` já existe em `src/api/types.ts` (`import type { Order } from "../api/types"`).

## `src/lib/orderStatus.ts`

Funções com **export nomeado**, usadas também na 29b:

| Função | Entrada | Saída |
|---|---|---|
| `statusLabel(status)` | `PENDING`, `PROCESSING` | "Processing" |
| | `PAID` | "Paid" |
| | `FAILED` | "Payment declined" |
| | `CANCELLED` | "Cancelled" |
| `fulfillmentLabel(fulfillment)` | `NOT_SHIPPED` | "Preparing shipment" |
| | `SHIPPED` | "Shipped" |
| | `OUT_FOR_DELIVERY` | "Out for delivery" |
| | `DELIVERED` | "Delivered" |
| `shippingLabel(method)` | `STANDARD` / `EXPRESS` / `PICKUP` | "Standard" / "Express" / "Store pickup" |
| `paymentLabel(method)` | `CARD` / `STORE` / `GIFT` | "Card" / "Store credit" / "Gift card" |

```ts
statusLabel(status: Order["status"]): string
fulfillmentLabel(fulfillment: Order["fulfillment_status"]): string
shippingLabel(method: Order["shipping_method"]): string
paymentLabel(method: Order["payment_method"]): string
// O texto do status de um pedido: se PAID, o da entrega; senão, o do pagamento.
orderStatusText(order: Pick<Order, "status" | "fulfillment_status">): string
```

## `src/lib/date.ts`

Exatamente assim (datas sem hora, como `estimated_delivery_date`, são o próprio dia; datas com
hora são mostradas no fuso de São Paulo):

```ts
export function formatDate(value: string): string {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  return new Intl.DateTimeFormat("en-US", {
    month: "short", day: "numeric", year: "numeric",
    timeZone: dateOnly ? "UTC" : "America/Sao_Paulo",
  }).format(new Date(value));
}
```

`formatDate("2026-12-03")` → "Dec 3, 2026"; `formatDate("2026-11-28T15:00:00Z")` → "Nov 28, 2026".

## Meus pedidos (`/orders`)

A página tem um `<h1>` "My orders" e chama `GET /api/orders` (com `api<Order[]>` de
`../api/client`) ao montar.

- Enquanto carrega: o `Spinner`.
- Erro ao carregar → `ErrorMessage` com "Could not load your orders".
- Lista vazia → `EmptyState` com o título "You have no orders yet" e, dentro dele, um link
  "Start shopping" para `/`.
- Senão, um `Card as="article"` por pedido, **na ordem da API**, com:
  - um `<h2>` "Order #<id>" (o único título do card);
  - "Placed on <formatDate(created_at)>" (ex.: "Placed on Nov 28, 2026");
  - o total (`total_cents`, com `Price`);
  - o status, com `orderStatusText(order)`, num elemento só seu;
  - "Estimated delivery: <formatDate(estimated_delivery_date)>", **só** se o pedido está `PAID`,
    ainda não foi entregue (`fulfillment_status !== "DELIVERED"`) e `estimated_delivery_date`
    não é `null`;
  - um `<Link>` "View details" para `/orders/<id>`.
