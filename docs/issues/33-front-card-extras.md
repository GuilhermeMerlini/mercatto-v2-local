---
id: 33-front-card-extras
title: "front: motivo dentro do card dos relacionados e estoque baixo com miniatura e link"
depends: []
provides: [frontend/src/components/ProductCard.tsx, frontend/src/components/product/RelatedProducts.tsx, frontend/src/components/product/RelatedProducts.css, frontend/src/pages/SellerPanel.tsx, frontend/src/pages/SellerPanel.css]
context_files: [frontend/src/styles/tokens.css, frontend/src/components/ProductCard.tsx, frontend/src/components/ProductCard.css, frontend/src/components/product/RelatedProducts.tsx, frontend/src/components/product/RelatedProducts.css, frontend/src/pages/SellerPanel.tsx, frontend/src/pages/SellerPanel.css]
test_cmd: python harness/export_openapi.py > frontend/openapi.json && cd frontend && npm install --no-audit --no-fund --silent && npm run gen:api && { DEBUG_PRINT_LIMIT=1500 npx vitest run; t=$?; npm run build; b=$?; [ $t -eq 0 ] && [ $b -eq 0 ]; }
max_iters: 4
---
# front: motivo dentro do card dos relacionados e estoque baixo com miniatura e link

Issue de **design**: não há teste novo. O `test_cmd` roda **todos** os testes do front e o build, que
precisam continuar passando. Os testes existentes **não podem ser alterados**. Use `### EDIT` em
todos os arquivos. Só `var(--token)`: nada de hex, `rgb()` ou `px` soltos. Toda `className` nova
precisa existir em algum `.css` (um teste confere). Não mude nenhum texto visível.

## 1. Motivo dentro do card (`ProductCard.tsx`, `RelatedProducts.tsx` e `.css`)

Nos "Related products", o motivo ("Same category", "Lower price"…) aparece solto, embaixo do card.

- `ProductCard` ganha a prop opcional `children?: ReactNode` (importe o tipo `ReactNode` de
  `"react"`), renderizada como **último** filho do `<article>`.
- Em `RelatedProducts.tsx`, tire a `<div className="related-product-card">` e passe o motivo como
  filho do card:

  ```tsx
  <ProductCard key={item.product.id} product={item.product}>
    {item.primary_reason && (
      <p className="related-product-reason">
        {REASON_TRANSLATIONS[item.primary_reason] || item.primary_reason}
      </p>
    )}
  </ProductCard>
  ```

- No CSS, apague `.related-product-card` e transforme `.related-product-reason` numa etiqueta:
  `align-self: flex-start`, `margin: 0`, `padding: var(--spacing-xs) var(--spacing-sm)`,
  `border: var(--border-width) solid var(--color-border)`, `border-radius: var(--radius-small)`,
  `background-color: var(--color-background)`, `color: var(--color-text)`,
  `font-size: var(--font-size-caption)`.

## 2. Estoque baixo com miniatura e link (`SellerPanel.tsx` e `.css`)

Cada `<li className="seller-low-stock-item">` da seção "Low stock" ganha, **antes** do nome, a
miniatura do produto (só se `product.image_url` existir), com `alt=""` (o nome já está ao lado) e a
classe `seller-low-stock-item__image`. O nome vira um link para a página do produto:
`<Link to={`/products/${product.id}`} className="seller-low-stock-item__name" title={product.name}>`
(importe `Link` de `react-router-dom`). O `<span>` "Stock: N" continua igual e no fim.

- `.seller-low-stock-item` ganha `align-items: center`.
- `.seller-low-stock-item__image`: `width` e `height` `var(--table-image-size)`,
  `flex-shrink: 0`, `object-fit: contain`, `background-color: var(--color-surface)`,
  `border-radius: var(--radius-small)`.
- `.seller-low-stock-item__name` ganha `flex: 1` (as reticências que já existem continuam).

Não crie outros `<li>` nem outros `<ul>` na seção: um teste conta os itens.
