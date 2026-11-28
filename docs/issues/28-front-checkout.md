---
id: 28-front-checkout
title: "front: checkout e confirmação do pedido"
depends: [27-front-cart]
provides: [frontend/src/components/orders/AddressFields.tsx, frontend/src/api/types.ts]
context_files: [frontend/DESIGN.md, frontend/src/styles/tokens.css, frontend/src/api/client.ts, frontend/src/api/types.ts, frontend/src/cart/CartContext.tsx, frontend/src/pages/Checkout.tsx, frontend/src/components/ui/Input.tsx, backend/app/modules/orders/schemas.py, frontend/src/__tests__/issue_28_checkout.test.tsx]
test_cmd: python harness/export_openapi.py > frontend/openapi.json && cd frontend && npm install --no-audit --no-fund --silent && npm run gen:api && { DEBUG_PRINT_LIMIT=1500 npx vitest run src/__tests__/issue_28_checkout.test.tsx src/__tests__/issue_24a_layout_home.test.tsx; t=$?; npm run build; b=$?; [ $t -eq 0 ] && [ $b -eq 0 ]; }
max_iters: 4
---
# front: checkout e confirmação do pedido

Os testes estão em `frontend/src/__tests__/issue_28_checkout.test.tsx` e **não podem ser
alterados**. Os testes da 24a (layout) também rodam e precisam continuar passando.

A interface é em **inglês**: os textos entre aspas abaixo são exatos (os testes procuram por eles).

**Estrutura das páginas:** o `App.tsx` já tem a rota `/checkout` (com `RequireAuth`) e importa a
página como **default** (`import Checkout from "./pages/Checkout"`), então o arquivo termina em
`export default`. Não mexa no `App.tsx`. O `Layout` já renderiza o `<main>` em volta da página: a
raiz da página é uma `<div>`, **nunca** outro `<main>`.

**Estilos:** não há Tailwind nem nenhuma biblioteca de CSS no projeto. Cada componente ou página
tem o seu `.css`, importado no `.tsx`, com classes próprias que usam só `var(--token)` de
`tokens.css`. O CSS é global: não reaproveite um nome de classe que já existe em outro arquivo
(use prefixos como `.checkout-` e `.address-fields`). Um teste da 24a, que continua rodando,
confere que **toda `className` usada em `src/` existe em algum `.css`**.

**Como escrever os arquivos:**
- com `### FILE` (arquivo inteiro): `src/components/orders/AddressFields.tsx` (novo),
  `src/components/orders/AddressFields.css` (novo), `src/pages/Checkout.tsx` (hoje é só um
  placeholder de 5 linhas) e `src/pages/Checkout.css` (novo);
- com `### EDIT`: `src/api/types.ts`.

Um bloco `### FILE` nunca leva marcadores `<<<<<<< SEARCH` / `>>>>>>> REPLACE`.

## API dos componentes de `components/ui` (importe de `../components/ui`)

- `Button`: props de `<button>` + `variant?: "primary" | "secondary" | "ghost"`, `loading?: boolean`
  (com `loading`, o botão fica `disabled` e com `aria-busy="true"`).
- `Input` / `Select`: props de `<input>` / `<select>` + `label: string` (obrigatório), `error?: string`
  (o erro vira a descrição acessível do campo e põe `aria-invalid`); o `Input` também aceita
  `hint?: string`.
- `Card`: `as?: "div" | "article" | "section"`, `children`.
- `Price`: `cents: number`, `listCents?: number | null`.
- `Spinner`, `ErrorMessage({ children })` (tem `role="alert"`), `EmptyState({ title, children? })`.

## Tipos

Acrescente em `src/api/types.ts`:

```ts
export type Address = components["schemas"]["AddressIn"];
export type Order = components["schemas"]["OrderOut"];
```

`Address`: `{ full_name, street, city, state, zip }` (todos `string`). `Order` tem, entre outros,
`id`, `status` (`"PENDING" | "PROCESSING" | "PAID" | "FAILED" | "CANCELLED"`) e `total_cents`.

## `src/components/orders/AddressFields.tsx`

Será reutilizado na issue 29 (trocar o endereço de um pedido), por isso exporta, com **export
nomeado** (sem default):

```ts
export type AddressErrors = Partial<Record<keyof Address, string>>;
export const EMPTY_ADDRESS: Address;          // os 5 campos com ""
export function validateAddress(address: Address): AddressErrors;
export function AddressFields(props: {
  value: Address;
  onChange: (value: Address) => void;
  errors?: AddressErrors;
}): JSX.Element;
```

- `AddressFields` renderiza 5 `Input` (de `../ui`), nesta ordem, com estes rótulos:

  | Campo | `label` |
  |---|---|
  | `full_name` | "Full name" |
  | `street` | "Address" |
  | `city` | "City" |
  | `state` | "State" |
  | `zip` | "ZIP code" |

- É **controlado**: o `value` de cada `Input` vem de `value`, e digitar chama
  `onChange({ ...value, [campo]: novoTexto })` com o endereço **inteiro**.
- `errors[campo]` vai no `error` do `Input` daquele campo. Sem `errors`, nenhum campo tem erro.
- Não renderiza `<form>`, `<fieldset>` nem botões: quem usa decide isso.
- `validateAddress` devolve `"Required field"` em cada campo vazio ou só com espaços
  (`!valor.trim()`) e `{}` quando está tudo preenchido. Só põe no objeto os campos com erro.

## Finalizar compra (`/checkout`)

Usa `useCart()` (de `../cart/CartContext`). Só entram no pedido os itens de `cart.items`
(os de `saved_for_later` ficam de fora).

- Enquanto `loading` ou `cart === null`: mostra só o `Spinner`, **sem redirecionar**.
- Carrinho carregado com `cart.items` vazio (`cart.items ?? []`) → redireciona para `/cart`.
  **Cuidado:** depois de um pedido `PAID` os itens são removidos e o carrinho fica vazio; isso
  **não** pode mandar para `/cart`. Guarde numa `useRef` que o pedido foi feito e não redirecione
  quando ela estiver ligada.

A página tem um `<h1>` "Checkout" e um formulário com:

1. **Endereço**: um `<fieldset>` com `<legend>` "Shipping address" e o `AddressFields` dentro,
   começando com `EMPTY_ADDRESS`.
2. **Entrega**: um `<fieldset>` com `<legend>` "Delivery" e 3 `<input type="radio">` (mesmo
   `name`), cada um dentro do seu `<label>`, nesta ordem:

   | Texto | `value` |
   |---|---|
   | "Standard (5 business days)" | `STANDARD` |
   | "Express (1 business day)" | `EXPRESS` |
   | "Store pickup" | `PICKUP` |

   Começa com `STANDARD` marcado.
3. **Pagamento**: um `<fieldset>` com `<legend>` "Payment" e 3 rádios (outro `name`), na ordem:

   | Texto | `value` |
   |---|---|
   | "Card" | `CARD` |
   | "Store credit" | `STORE` |
   | "Gift card" | `GIFT` |

   Começa com `CARD` marcado.
4. **Resumo**: um `<section aria-labelledby="...">` com um `<h2>` "Order summary" e:
   - os itens num `<ul>`, **cada item num `<li>`** com o `product_name`, o texto
     `"Qty: " + quantity` (ex.: "Qty: 2") e o total da linha (`line_total_cents`, com `Price`);
   - o texto "Total" e o total (`cart.total_cents`, com `Price`);
   - o botão "Place order" (`Button` com `type="submit"`).

   Não ponha outros `<li>` dentro do resumo.

Se usar `<form>`, ponha `noValidate` e `onSubmit` com `e.preventDefault()`. Não use o atributo
`required` nos campos: a validação é a do `validateAddress`.

### Ao clicar em "Place order"

1. Roda `validateAddress(endereço)` e guarda os erros no estado (passados ao `AddressFields`). Se
   houver algum, para aqui: **não chama a API**. Num envio sem erros, os erros anteriores somem.
2. Limpa a mensagem de erro anterior (se houver) e liga o `loading` do botão.
3. Chama `POST /api/orders/checkout` com `api()` (de `../api/client`):

   ```ts
   api<Order>("/api/orders/checkout", {
     method: "POST",
     headers: { "Idempotency-Key": idempotencyKey },
     body: {
       items: items.map((i) => ({ product_id: i.product_id, quantity: i.quantity })),
       address,                       // { full_name, street, city, state, zip }
       shipping_method,               // "STANDARD" | "EXPRESS" | "PICKUP"
       payment_method,                // "CARD" | "STORE" | "GIFT"
     },
   })
   ```

   A `idempotencyKey` é um `crypto.randomUUID()` gerado **uma vez** por visita à página:
   `const [idempotencyKey] = useState(() => crypto.randomUUID())`. Nunca gere a chave dentro do
   clique: todas as tentativas da mesma visita (inclusive depois de um erro) mandam a mesma chave.
4. Resultado:
   - `status === "PAID"` → liga a `useRef` do pedido feito, chama `removeItem(product_id)` (do
     `useCart`) em **cada** item comprado (não use `clear()`, que apagaria também os salvos para
     depois) e navega para `/orders/${order.id}?placed=1`.
   - Qualquer outro status (ex.: `FAILED`) → liga a `useRef` e navega para
     `/orders/${order.id}?placed=1` **sem mexer no carrinho** (a issue 29 oferece a nova
     tentativa de pagamento).
   - Erro (`ApiError`, ex.: 409 de estoque) → mostra `ErrorMessage` com o `err.detail` da API,
     desliga o `loading` e continua na página, com o que foi preenchido.
