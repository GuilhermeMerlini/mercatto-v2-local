---
id: 32-front-css-polish
title: "front: acabamento (abas, espaço dos títulos, quantidade, spinner e selo de status)"
depends: []
provides: [frontend/src/styles/global.css, frontend/src/pages/SellerPanel.tsx, frontend/src/pages/SellerPanel.css, frontend/src/pages/Product.tsx, frontend/src/pages/Product.css, frontend/src/components/ui/Spinner.css]
context_files: [frontend/src/styles/tokens.css, frontend/src/styles/global.css, frontend/src/pages/SellerPanel.tsx, frontend/src/pages/SellerPanel.css, frontend/src/pages/Product.tsx, frontend/src/pages/Product.css, frontend/src/components/ui/Spinner.css]
test_cmd: python harness/export_openapi.py > frontend/openapi.json && cd frontend && npm install --no-audit --no-fund --silent && npm run gen:api && { DEBUG_PRINT_LIMIT=1500 npx vitest run; t=$?; npm run build; b=$?; [ $t -eq 0 ] && [ $b -eq 0 ]; }
max_iters: 4
---
# front: acabamento (abas, espaço dos títulos, quantidade, spinner e selo de status)

Issue de **design**: não há teste novo. O `test_cmd` roda **todos** os testes do front e o build, que
precisam continuar passando. Os testes existentes **não podem ser alterados**. Use `### EDIT` em
todos os arquivos. Só `var(--token)`: nada de hex, `rgb()` ou `px` soltos. Toda `className` nova
precisa existir em algum `.css` (um teste confere). Não mude nenhum texto visível.

## 1. Abas do painel do vendedor (`SellerPanel.css`)

`.seller-tabs button` usa a fonte padrão do navegador (13px, outra família), porque `<button>` não
herda a fonte. Acrescente `font-family: var(--font-family);` e `font-size: var(--font-size-body);`.

## 2. Espaço acima dos títulos (`global.css`)

O padding do `main`, o da página e a margem do `<h1>` se somam: sobram uns 70px vazios entre o
cabeçalho e o título. Na regra `h1` do `global.css`, acrescente `margin-top: 0;`.

## 3. Quantidade na página do produto (`Product.tsx` e `Product.css`)

O seletor "Quantity" ocupa a coluna inteira. Na `<div data-slot="buy-box">`, acrescente
`className="product-buy-box"` (**mantenha** o `data-slot`, um teste procura por ele). No CSS:

```css
.product-buy-box {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--spacing-sm);
}
```

## 4. Spinner (`Spinner.css`)

Troque o `2px` da borda por `calc(var(--border-width) * 2)`.

## 5. Selo de status nos pedidos do vendedor (`SellerPanel.tsx` e `SellerPanel.css`)

Hoje o status ("Delivered", "Preparing shipment"…) é um `<p>` simples. Ponha o texto num `<span>`
dentro desse `<p>`, com a classe do tom: `seller-status seller-status--success` quando
`order.fulfillment_status === "DELIVERED"`; `seller-status seller-status--error` quando
`order.status` é `"FAILED"` ou `"CANCELLED"`; `seller-status seller-status--info` nos outros
casos. Calcule o tom numa função `statusTone(order)` fora do componente. O texto continua sendo
`orderStatusText(...)`, sozinho no `<span>` (os testes procuram por ele).

- `.seller-status`: `display: inline-block`, `padding: var(--spacing-xs) var(--spacing-sm)`,
  `border-radius: var(--radius-small)`, `font-size: var(--font-size-body-small)`,
  `font-weight: var(--font-weight-semibold)`.
- `--success`: fundo `--color-success`, texto `--color-on-primary`.
- `--error`: fundo `--color-error`, texto `--color-on-primary`.
- `--info`: fundo `--color-background`, texto `--color-text`, borda
  `var(--border-width) solid var(--color-border)`.
