---
id: 29-front-orders
title: "front: meus pedidos e detalhes do pedido"
depends: [28-front-checkout]
provides: []
context_files: [frontend/DESIGN.md, frontend/src/styles/tokens.css, backend/app/modules/orders/schemas.py, frontend/src/__tests__/issue_29a_orders_list.test.tsx, frontend/src/__tests__/issue_29b_order_detail.test.tsx]
test_cmd: python harness/export_openapi.py > frontend/openapi.json && cd frontend && npm install --no-audit --no-fund --silent && npm run gen:api && { DEBUG_PRINT_LIMIT=1500 npx vitest run src/__tests__/issue_29a_orders_list.test.tsx src/__tests__/issue_29b_order_detail.test.tsx; t=$?; npm run build; b=$?; [ $t -eq 0 ] && [ $b -eq 0 ]; }
max_iters: 4
---
# front: meus pedidos e detalhes do pedido

Dividida em **29a** (status, datas e a lista `/orders`) e **29b** (a página `/orders/:id`). Os
testes estão em `frontend/src/__tests__/issue_29a_orders_list.test.tsx` e
`issue_29b_order_detail.test.tsx` e **não podem ser alterados**. Os detalhes estão em
`29a-front-orders-list.md` e `29b-front-order-detail.md`.

A interface é em **inglês**: os textos entre aspas são exatos (os testes procuram por eles).

## Meus pedidos (`/orders`) — 29a

`src/lib/orderStatus.ts` traduz os status, e `src/lib/date.ts` formata as datas.
`GET /api/orders`, com um card por pedido ("Order #<id>", a data, o total, o status, a previsão
de entrega e o link "View details"). Sem pedidos → "You have no orders yet".

## Pedido (`/orders/:id`) — 29b

`GET /api/orders/:id`. 404 ou 403 → "Order not found". Com `?placed=1`, "Order placed!" ou
"Payment declined". Itens com nome e imagem do catálogo ("Product unavailable" se o produto não
existir mais), total, endereço, entrega e pagamento, a linha do tempo da entrega, "Change
address" (`PATCH /api/orders/:id/address`) e, se o pagamento foi recusado, "Retry payment"
(`POST /api/orders/:id/payment`).
