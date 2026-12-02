---
id: 31-front-visual-identity
title: "front: identidade visual (traduzir o conceito do DESIGN.md em tokens)"
depends: []
provides: [frontend/src/styles/tokens.css, frontend/DESIGN.md, frontend/index.html, frontend/src/styles/global.css, frontend/src/components/layout/Header.css]
context_files: [frontend/DESIGN.md, frontend/src/styles/tokens.css, frontend/index.html, frontend/src/styles/global.css, frontend/src/components/layout/Header.css]
test_cmd: python harness/export_openapi.py > frontend/openapi.json && cd frontend && npm install --no-audit --no-fund --silent && npm run gen:api && { DEBUG_PRINT_LIMIT=1500 npx vitest run; t=$?; npm run build; b=$?; [ $t -eq 0 ] && [ $b -eq 0 ]; }
max_iters: 4
---
# front: identidade visual (traduzir o conceito do DESIGN.md em tokens)

Issue de **design**: não há teste novo. O `test_cmd` roda **todos** os testes do front e o build, que
precisam continuar passando. Os testes existentes **não podem ser alterados**.

## Problema

A seção 1 do `DESIGN.md` define o Mercatto como uma **feira de bairro vintage com elementos
industriais**: acolhedora, "com alma", e **não** um e-commerce genérico. Mas os valores escolhidos
são os padrões do Tailwind: azul `#1d4e8c`, laranja `#d97706`, cinzas neutros, a fonte Inter e as
sombras padrão. O conceito está no texto, mas não aparece na tela.

## O que fazer

Escolha **valores novos** que traduzam o conceito (tons de lona, papel kraft, madeira, ferro,
placa de feira pintada à mão…). Como todos os componentes usam os tokens, trocar os valores já muda
o site inteiro.

1. **`tokens.css` (`### EDIT`):** troque os **valores** das cores, de `--font-family`, das sombras e
   dos raios. **Não renomeie nem remova** nenhum token. Acrescente só `--font-family-display`
   (a fonte dos títulos e do logo).
2. **Fontes (`index.html`, `### EDIT`):** troque o link do Google Fonts pelas fontes escolhidas. Os
   títulos usam uma fonte com caráter (serifada, slab ou condensada); o texto continua bem legível.
3. **`Header.css` (`### EDIT`):** o logo (`.header__logo`) usa `--font-family-display` e lembra um
   letreiro. Só CSS e só tokens.
4. **`DESIGN.md` (`### EDIT`):** atualize as seções 2 (paleta e contrastes), 3 (tipografia) e 5
   (raios e sombras). **Cada valor novo leva uma justificativa curta** ligada ao conceito
   (ex.: "`--color-background`: #f4ecdf, papel kraft claro").
5. **`global.css` (`### EDIT`):** os títulos `h1`, `h2` e `h3` ganham
   `font-family: var(--font-family-display);`.

## Regras

- **Contraste WCAG AA:** texto normal ≥ 4.5:1 e bordas de campo ≥ 3:1. Recalcule e liste no
  `DESIGN.md` os mesmos pares que estão lá hoje (texto/fundo, texto claro/fundo, branco/primária,
  texto/secundária, erro, sucesso…).
- Erro e sucesso continuam reconhecíveis como vermelho e verde, só que nos tons da paleta.
- O `DESIGN.md` tem que ficar com **no máximo 150 linhas** (um teste confere): troque as linhas que
  já existem em vez de acrescentar seções novas.
- Nada de hex, `rgb()` ou `px` soltos fora do `tokens.css`.
- Não mexa em nenhum `.tsx` nem em outros `.css` além dos listados.
