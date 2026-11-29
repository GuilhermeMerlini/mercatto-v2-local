---
id: 30-front-seller
title: "front: painel do vendedor"
depends: [29a-front-orders-list, 17-sellers-dashboard]
provides: []
context_files: [frontend/DESIGN.md, frontend/src/styles/tokens.css, frontend/src/lib/orderStatus.ts, backend/app/modules/sellers/schemas.py, backend/app/modules/catalog/schemas.py, frontend/src/__tests__/issue_30a_seller_panel.test.tsx, frontend/src/__tests__/issue_30b_seller_products.test.tsx]
test_cmd: python harness/export_openapi.py > frontend/openapi.json && cd frontend && npm install --no-audit --no-fund --silent && npm run gen:api && { DEBUG_PRINT_LIMIT=1500 npx vitest run src/__tests__/issue_30a_seller_panel.test.tsx src/__tests__/issue_30b_seller_products.test.tsx src/__tests__/issue_24a_layout_home.test.tsx; t=$?; npm run build; b=$?; [ $t -eq 0 ] && [ $b -eq 0 ]; }
max_iters: 4
---
# front: painel do vendedor

Dividida em **30a** (a página `/seller`, as abas, a visão geral e os pedidos) e **30b** (a aba de
produtos). Os testes estão em `frontend/src/__tests__/issue_30a_seller_panel.test.tsx` e
`issue_30b_seller_products.test.tsx` e **não podem ser alterados**. Os detalhes estão em
`30a-front-seller-panel.md` e `30b-front-seller-products.md`.

A interface é em **inglês**: os textos entre aspas são exatos (os testes procuram por eles).

Rota `/seller`, só `SELLER`. Três abas acessíveis (`role="tablist"`, `role="tab"` e
`role="tabpanel"`): "Overview", "Products" e "Orders". A aba ativa fica na URL
(`?tab=overview|products|orders`).

## Overview e Orders — 30a

- **Overview**: `GET /api/sellers/:id/metrics`. "Revenue", "Orders received" (a quantidade, de
  `GET /api/sellers/:id/orders`) e a lista "Low stock", ou "No products with low stock".
- **Orders**: `GET /api/sellers/:id/orders`. Um card por pedido, com o número, a data, os itens do
  vendedor, o subtotal e o status, e o botão da próxima etapa ("Mark as shipped", "Mark as out for
  delivery", "Mark as delivered"), que chama `POST /api/sellers/:id/orders/:order_id/fulfillment`.

## Products — 30b

`GET /api/sellers/:id/products` com `Pagination`. Tabela com Product, Price, Stock, Rating e as
ações "Edit" e "Delete". "New product" e "Edit" abrem o formulário, que salva com `POST` ou
`PUT /api/catalog/products[/:id]` e mostra os erros 400/422 com o `detail`. "Delete" pede
confirmação ("Delete <name>?") e chama `DELETE`.
