---
id: 34-front-search-debounce-titles
title: "front: debounce nos filtros de preço e título da aba por página"
depends: []
provides: [frontend/src/lib/useDocumentTitle.ts, frontend/src/pages/Search.tsx, frontend/src/pages/Home.tsx, frontend/src/pages/Product.tsx, frontend/src/pages/Cart.tsx, frontend/src/pages/SellerPanel.tsx]
context_files: [frontend/src/pages/Search.tsx, frontend/src/pages/Home.tsx, frontend/src/pages/Product.tsx, frontend/src/pages/Cart.tsx, frontend/src/pages/SellerPanel.tsx]
test_cmd: python harness/export_openapi.py > frontend/openapi.json && cd frontend && npm install --no-audit --no-fund --silent && npm run gen:api && { DEBUG_PRINT_LIMIT=1500 npx vitest run; t=$?; npm run build; b=$?; [ $t -eq 0 ] && [ $b -eq 0 ]; }
max_iters: 4
---
# front: debounce nos filtros de preço e título da aba por página

Não há teste novo. O `test_cmd` roda **todos** os testes do front e o build, que precisam continuar
passando. Os testes existentes **não podem ser alterados**. Use `### FILE` para o arquivo novo e
`### EDIT` nos outros. Não mude nenhum texto visível.

## 1. Debounce em "Min price" e "Max price" (`Search.tsx`)

Hoje cada tecla atualiza a URL e faz uma busca: digitar "150" busca "1", "15" e "150". Os campos
passam a ter um rascunho local, e a URL só muda 400ms depois da última tecla. Para cada campo
(exemplo do mínimo; o máximo é igual, com `maxDraft` e `"max_price"`):

```tsx
const [minDraft, setMinDraft] = useState(minPrice);
useEffect(() => setMinDraft(minPrice), [minPrice]); // a URL mudou por fora: o campo acompanha
useEffect(() => {
  if (minDraft === minPrice) return;
  const timer = setTimeout(() => setPriceParam("min_price", minDraft), 400);
  return () => clearTimeout(timer);
}, [minDraft, minPrice]);
```

- `setPriceParam(name, value)` substitui `handleMinPriceChange` e `handleMaxPriceChange`: faz o
  mesmo `setSearchParams` deles (põe ou apaga o parâmetro e apaga o `page`).
- O `<Input>` usa `value={minDraft}` e `onChange={(e) => setMinDraft(e.target.value)}`.
- A busca (`fetchSearch`) continua lendo os valores da **URL**, não os rascunhos.

## 2. Título da aba por página

Crie `src/lib/useDocumentTitle.ts`:

```ts
import { useEffect } from "react";

/** Título da aba: "<título> · Mercatto", ou só "Mercatto" sem título. */
export function useDocumentTitle(title?: string | null) {
  useEffect(() => {
    document.title = title ? `${title} · Mercatto` : "Mercatto";
  }, [title]);
}
```

Chame o hook no começo de cada página, **antes de qualquer `return`** (regra dos hooks):

| Página | Chamada |
|---|---|
| `Home.tsx` | `useDocumentTitle(null)` |
| `Search.tsx` | `useDocumentTitle(title)` (a variável `title` que já existe; chame depois dela) |
| `Product.tsx` (componente `Product`, não o `BuyBox`) | `useDocumentTitle(product?.name)` |
| `Cart.tsx` | `useDocumentTitle("Cart")` |
| `SellerPanel.tsx` (o `export default`) | `useDocumentTitle("Seller dashboard")` |
