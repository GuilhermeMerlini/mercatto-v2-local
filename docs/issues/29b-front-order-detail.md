---
id: 29b-front-order-detail
title: "front: detalhes do pedido (parte 2 da issue 29)"
depends: [29a-front-orders-list, 28-front-checkout, 27-front-cart]
provides: [frontend/src/pages/Order.tsx]
context_files: [frontend/DESIGN.md, frontend/src/styles/tokens.css, frontend/src/api/client.ts, frontend/src/api/types.ts, frontend/src/pages/Order.tsx, backend/app/modules/orders/schemas.py, frontend/src/__tests__/issue_29b_order_detail.test.tsx]
test_cmd: python harness/export_openapi.py > frontend/openapi.json && cd frontend && npm install --no-audit --no-fund --silent && npm run gen:api && { DEBUG_PRINT_LIMIT=1500 npx vitest run src/__tests__/issue_29b_order_detail.test.tsx src/__tests__/issue_29a_orders_list.test.tsx src/__tests__/issue_24a_layout_home.test.tsx; t=$?; npm run build; b=$?; [ $t -eq 0 ] && [ $b -eq 0 ]; }
max_iters: 4
---
# front: detalhes do pedido (parte 2 da issue 29)

Os testes estão em `frontend/src/__tests__/issue_29b_order_detail.test.tsx` e **não podem ser
alterados**. Os testes da 29a e da 24a (layout) também rodam e precisam continuar passando.

A interface é em **inglês**: os textos entre aspas abaixo são exatos (os testes procuram por eles).

**Estrutura das páginas:** o `App.tsx` já tem a rota `/orders/:id` (com `RequireAuth`) e importa
a página como **default** (`import Order from "./pages/Order"`), então o arquivo termina em
`export default`. Como o componente se chama `Order`, importe o tipo com outro nome:
`import type { Order as OrderData, Product } from "../api/types"`. Não mexa no `App.tsx`. O
`Layout` já renderiza o `<main>` em volta da página: a raiz da página é uma `<div>`, **nunca**
outro `<main>`.

**Estilos:** não há Tailwind nem nenhuma biblioteca de CSS no projeto. A página tem o seu `.css`,
importado no `.tsx`, com classes próprias que usam só `var(--token)` de `tokens.css`. O CSS é
global: use o prefixo `.order-` e não estilize elementos soltos (`li`, `button`, `label`). Um
teste da 24a confere que **toda `className` usada em `src/` existe em algum `.css`**.

**Como escrever os arquivos:** com `### FILE` (arquivo inteiro): `src/pages/Order.tsx` (hoje é só
um placeholder de 5 linhas) e `src/pages/Order.css` (novo). Não altere `orderStatus.ts`,
`date.ts` nem `AddressFields.tsx`: só importe. Um bloco `### FILE` nunca leva marcadores
`<<<<<<< SEARCH` / `>>>>>>> REPLACE`.

## O que já existe (importe, não reescreva)

- `../components/ui`: `Button` (`variant?`, `loading?`; com `loading` fica `disabled`), `Price`
  (`cents`), `Spinner`, `ErrorMessage({ children })` (tem `role="alert"`),
  `EmptyState({ title, children? })`.
- `../lib/orderStatus`: `orderStatusText(order)`, `fulfillmentLabel(f)`, `shippingLabel(m)`,
  `paymentLabel(m)`.
- `../lib/date`: `formatDate(value)` → "Nov 28, 2026".
- `../components/orders/AddressFields`: `AddressFields({ value, onChange, errors? })`,
  `validateAddress(address)` e o tipo `AddressErrors`.
- `../cart/CartContext`: `useCart()` → `{ cart, removeItem(productId) }`.
- `../api/client`: `api<T>(path, { method?, body? })` e `ApiError` (com `.status` e `.detail`).
- Tipos: `Order`, `Product`, `Address` em `../api/types`.

## Carregamento

`useParams()` dá o `id`. Ao montar, `GET /api/orders/:id` (`api<OrderData>`).

- Enquanto carrega: o `Spinner`.
- Erro (404 ou 403) → `EmptyState` com o título "Order not found".
- Depois do pedido, busca cada produto em `GET /api/catalog/products/:product_id`
  (`Promise.all`, com `.catch(() => null)` em cada um, para um produto apagado não derrubar os
  outros).

## Página

Um `<h1>` "Order #<id>" e:

1. **Confirmação** (só com `?placed=1`, de `useSearchParams()`):
   - pedido `PAID` → "Order placed!" num elemento com `role="status"`;
   - pedido `FAILED` → `ErrorMessage` com "Payment declined".
   Sem `?placed=1`, nenhum dos dois.
2. **Status:** `orderStatusText(order)`.
3. **Itens:** um `<ul>`, **cada item num `<li>`** com:
   - produto encontrado: `<img src={product.image_url} alt={product.name}>` (se houver imagem)
     e o nome como `<Link>` para `/products/:product_id`;
   - produto não encontrado: o texto "Product unavailable", sem link;
   - "Qty: <quantity>" e o total da linha (`unit_price_cents * quantity`, com `Price`).
4. **Resumo:** o total (`total_cents`, com `Price`), o endereço em três linhas (`full_name`;
   `street`; `"<city>, <state> <zip>"`, ex.: "Springfield, IL 62704"), a entrega
   (`shippingLabel`) e o pagamento (`paymentLabel`), cada valor num elemento só seu.
5. **Linha do tempo**, só se o pedido está `PAID`: um `<ol aria-label="Delivery progress">` com 4
   `<li>`, nesta ordem:

   | Etapa (`fulfillmentLabel`) | Data |
   |---|---|
   | `NOT_SHIPPED` "Preparing shipment" | `paid_at` |
   | `SHIPPED` "Shipped" | `shipped_at` |
   | `OUT_FOR_DELIVERY` "Out for delivery" | `out_for_delivery_at` |
   | `DELIVERED` "Delivered" | `delivered_at` |

   As etapas até a atual (`fulfillment_status`), inclusive, mostram a data com `formatDate`. As
   seguintes não mostram data. **Só** a etapa atual tem `aria-current="step"`.

## Trocar endereço

Botão "Change address", só se `fulfillment_status === "NOT_SHIPPED"` e `status !== "CANCELLED"`.

- Clicar abre um formulário (`<form noValidate>`) com o `AddressFields` preenchido com
  `order.address`, um botão "Save address" (`type="submit"`) e um botão "Cancel"
  (`type="button"`, fecha sem salvar). Enquanto o formulário está aberto, "Change address" some.
- "Save address": roda `validateAddress`; com erro, mostra no campo e **não chama a API**. Sem
  erro, `PATCH /api/orders/:id/address` com o endereço como `body`. Sucesso → troca o pedido pela
  resposta e fecha o formulário. Erro (`ApiError`, ex.: 409) → `ErrorMessage` com o `err.detail`,
  e o formulário continua aberto com o que foi digitado.

## Nova tentativa de pagamento

Só se o pedido está `FAILED`:

- um `<fieldset>` com `<legend>` "Payment method" e 3 rádios (mesmo `name`), cada um dentro do
  seu `<label>`: "Card" (`CARD`), "Store credit" (`STORE`) e "Gift card" (`GIFT`), começando com
  o `order.payment_method` marcado;
- o botão "Retry payment" (`Button` com `loading` enquanto envia).

Ao clicar: limpa os alertas anteriores e chama `POST /api/orders/:id/payment` com
`{ payment_method }` (o escolhido). Troca o pedido pela resposta e:

- `PAID` → a seção some (a linha do tempo aparece). Remove do carrinho, com `removeItem`, os
  itens do pedido que ainda estão em `cart.items` (compare pelo `product_id`; os que não estão
  no carrinho não chamam a API).
- ainda `FAILED` → `ErrorMessage` com "Payment declined", e o botão continua habilitado.
- erro (`ApiError`, ex.: 409) → `ErrorMessage` com o `err.detail`.
