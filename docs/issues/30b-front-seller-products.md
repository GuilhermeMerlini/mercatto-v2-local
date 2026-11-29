---
id: 30b-front-seller-products
title: "front: painel do vendedor, produtos (parte 2 da issue 30)"
depends: [30a-front-seller-panel]
provides: [frontend/src/components/seller/SellerProducts.tsx, frontend/src/components/seller/SellerProducts.css]
context_files: [frontend/DESIGN.md, frontend/src/styles/tokens.css, frontend/src/api/client.ts, frontend/src/api/types.ts, frontend/src/components/ui/Input.tsx, frontend/src/components/seller/SellerProducts.tsx, backend/app/modules/catalog/schemas.py, frontend/src/__tests__/issue_30b_seller_products.test.tsx]
test_cmd: python harness/export_openapi.py > frontend/openapi.json && cd frontend && npm install --no-audit --no-fund --silent && npm run gen:api && { DEBUG_PRINT_LIMIT=1500 npx vitest run src/__tests__/issue_30b_seller_products.test.tsx src/__tests__/issue_30a_seller_panel.test.tsx src/__tests__/issue_24a_layout_home.test.tsx; t=$?; npm run build; b=$?; [ $t -eq 0 ] && [ $b -eq 0 ]; }
max_iters: 4
---
# front: painel do vendedor, produtos (parte 2 da issue 30)

Os testes estão em `frontend/src/__tests__/issue_30b_seller_products.test.tsx` e **não podem ser
alterados**. Os testes da 30a e da 24a (layout) também rodam e precisam continuar passando.

A interface é em **inglês**: os textos entre aspas abaixo são exatos (os testes procuram por eles).

**Onde fica:** a 30a já fez a página `/seller` com as abas. O painel da aba Products renderiza
`<SellerProducts sellerId={user!.id} />`, de `src/components/seller/SellerProducts.tsx`, que hoje
devolve `null`. Implemente só esse componente, com **export nomeado**
(`export function SellerProducts({ sellerId }: { sellerId: number })`). Não mexa no
`SellerPanel.tsx` nem no `App.tsx`. A raiz do componente é uma `<div>` (o `<form>`, quando o
formulário está aberto).

**Estilos:** não há Tailwind nem nenhuma biblioteca de CSS no projeto. O componente tem o seu
`.css`, importado no `.tsx`, com classes próprias que usam só `var(--token)` de `tokens.css`. O
CSS é global: use o prefixo `.seller-products` e não estilize elementos soltos (`table`, `td`,
`button`, `label`). Um teste da 24a confere que **toda `className` usada em `src/` existe em algum
`.css`**.

**Como escrever os arquivos:** com `### FILE` (arquivo inteiro):
`src/components/seller/SellerProducts.tsx` (hoje devolve `null`) e
`src/components/seller/SellerProducts.css` (novo). Não altere `money.ts`, `types.ts` nem os
componentes de `components/ui`: só importe. Um bloco `### FILE` nunca leva marcadores
`<<<<<<< SEARCH` / `>>>>>>> REPLACE`.

## O que já existe (importe, não reescreva)

- `../ui`: `Button` (props de `<button>` + `variant?: "primary" | "secondary" | "ghost"`,
  `loading?`; com `loading` fica `disabled`), `Input` (props de `<input>` + `label: string`
  obrigatório), `Spinner`, `ErrorMessage({ children })` (tem `role="alert"`),
  `EmptyState({ title, children? })` (o `title` vira um `<h2>`) e
  `Pagination({ page, total, pageSize, onChange })` (botões "Previous" e "Next"; some com uma
  página só).
- `../../lib/money`: `formatCents(cents)` → "$1,234.56".
- `../../api/client`: `api<T>(path, { method?, body? })` e `ApiError` (com `.status` e `.detail`;
  num 422 o `detail` já vem com as mensagens juntas).
- `../../api/types`: `SellerProductPage` (`{ items, total, page, page_size }`; cada item tem os
  campos de `Product`: `id`, `name`, `description`, `price_cents`, `list_price_cents`, `stock`,
  `category`, `image_url`, `brand`, `model_number`, `warranty_months`, `average_rating`, …).

## `SellerProducts({ sellerId })`

Estado: a página atual (começa em 1). Carrega
`GET /api/sellers/${sellerId}/products?page=<page>&page_size=10`
(`api<SellerProductPage>`) ao montar e sempre que a página muda.

- Enquanto carrega pela primeira vez: o `Spinner`.
- Um botão "New product" (sempre visível fora do formulário).
- Sem produtos: `EmptyState` com o título "You have no products yet", sem tabela.
- Com produtos: uma `<table>` com `<thead>` e estes `<th>`, nesta ordem: "Product", "Price",
  "Stock", "Rating", "Actions". Cada produto é um `<tr>` no `<tbody>` com:
  - o nome;
  - o preço (`formatCents(price_cents)`, ex.: "$30.00");
  - o estoque (ex.: "20");
  - a nota (`average_rating.toFixed(1)`, ex.: "4.5" ou "0.0");
  - os botões "Edit" e "Delete".

  Cada valor fica numa `<td>` só sua.
- `Pagination` com `page`, `total` da resposta, `pageSize={10}` e `onChange` trocando a página.

### Formulário (criar e editar)

"New product" abre o formulário vazio com o título `<h2>` "New product". "Edit" abre o formulário
preenchido com aquele produto e o título `<h2>` "Edit product". Enquanto o formulário está aberto,
a tabela, o "New product" e a paginação **não** aparecem.

O formulário é um `<form noValidate>` com `onSubmit` (`e.preventDefault()`), dez `Input` de
texto (todos `type="text"`, **nunca** `type="number"`; sem o atributo `required`), nesta ordem:

| `label` | Campo | Preenchido ao editar com | Enviado como |
|---|---|---|---|
| "Name" | `name` | `name` | o texto |
| "Description" | `description` | `description ?? ""` | texto, ou `null` se vazio |
| "Price" | `price_cents` | `(price_cents / 100).toFixed(2)` ("30.00") | `Math.round(parseFloat(v) * 100)` |
| "List price" | `list_price_cents` | igual ao Price, ou `""` se `null` | igual ao Price, ou `null` se vazio |
| "Stock" | `stock` | `String(stock)` | `parseInt(v, 10)` |
| "Category" | `category` | `category` | o texto |
| "Image URL" | `image_url` | `image_url ?? ""` | texto, ou `null` se vazio |
| "Brand" | `brand` | `brand ?? ""` | texto, ou `null` se vazio |
| "Model" | `model_number` | `model_number ?? ""` | texto, ou `null` se vazio |
| "Warranty (months)" | `warranty_months` | `String(...)`, ou `""` se `null` | `parseInt(v, 10)`, ou `null` se vazio |

"Vazio" é `!v.trim()`. Price e Stock vazios também viram `null` (a API responde 422 e a mensagem
aparece). O formulário novo começa com os dez campos `""`.

Botões: "Save product" (`type="submit"`, com `loading` enquanto envia) e "Cancel"
(`type="button"`: fecha o formulário sem chamar a API).

Ao salvar, o `body` tem **exatamente** estas dez chaves: `name`, `description`, `price_cents`,
`list_price_cents`, `stock`, `category`, `image_url`, `brand`, `model_number`,
`warranty_months`.

- Novo: `POST /api/catalog/products`. Editando: `PUT /api/catalog/products/:id`.
- Sucesso → fecha o formulário e recarrega a página atual da tabela (de novo o `GET` dos
  produtos).
- Erro (`ApiError`, ex.: 400 ou 422) → `ErrorMessage` com o `err.detail`, dentro do formulário,
  que continua aberto com o que foi digitado. Limpe a mensagem ao enviar de novo.

### Excluir

"Delete" numa linha abre uma confirmação: um `<div role="alertdialog">` **dentro da página** (não
use `window.confirm` nem portal), com o texto "Delete <name>?" (ex.: "Delete Caneca?") num
elemento só seu e os botões "Delete" e "Cancel".

- "Delete" → `DELETE /api/catalog/products/:id` (resposta 204, sem corpo), fecha a confirmação e
  tira a linha da tabela.
- "Cancel" → fecha a confirmação sem chamar a API.
