import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { useEffect, useRef, useState } from "react";

import App from "../App";
import { setToken } from "../api/token";
import type { Address, Order } from "../api/types";
import {
  AddressFields,
  EMPTY_ADDRESS,
  validateAddress,
  type AddressErrors,
} from "../components/orders/AddressFields";

// ---------- helpers ----------

type Handler = (url: URL, init: RequestInit | undefined) => Response | Promise<Response>;

const BUYER = {
  id: 1, name: "Ana Compradora", email: "ana@ex.com", role: "BUYER",
  created_at: "2026-01-01T00:00:00Z",
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status, headers: { "Content-Type": "application/json" },
  });
}

/** Mocka o fetch. As chaves são "MÉTODO /caminho" (sem query); rota desconhecida → 404. */
function mockApi(routes: Record<string, Handler>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const handler = routes[`${(init?.method ?? "GET").toUpperCase()} ${url.pathname}`];
    return handler ? handler(url, init) : json(404, { detail: "Not found" });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

type FetchMock = ReturnType<typeof mockApi>;

function callsTo(fetchMock: FetchMock, method: string, path: string) {
  return fetchMock.mock.calls.filter(
    ([input, init]) => new URL(String(input)).pathname === path && (init?.method ?? "GET").toUpperCase() === method,
  );
}

const checkoutCalls = (fetchMock: FetchMock) => callsTo(fetchMock, "POST", "/api/orders/checkout");

function cartDeletes(fetchMock: FetchMock) {
  return fetchMock.mock.calls
    .filter(([input, init]) =>
      new URL(String(input)).pathname.startsWith("/api/cart") && (init?.method ?? "GET").toUpperCase() === "DELETE")
    .map(([input]) => new URL(String(input)).pathname);
}

function bodyOf(call: [RequestInfo | URL, RequestInit | undefined]) {
  return JSON.parse(String(call[1]?.body));
}

function headerOf(call: [RequestInfo | URL, RequestInit | undefined], name: string) {
  return new Headers(call[1]?.headers).get(name);
}

/** Uma promessa que o teste resolve quando quiser. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

// ---------- carrinho falso (imita o backend) ----------

interface Line {
  product_id: number; product_name: string; image_url: string | null;
  unit_price_cents: number; quantity: number; saved_for_later: boolean;
}

const FONE: Line = {
  product_id: 7, product_name: "Fone Bluetooth Zumbido", image_url: "https://img.ex/fone.jpg",
  unit_price_cents: 1320, quantity: 2, saved_for_later: false,
};
const CABO: Line = {
  product_id: 8, product_name: "Cabo USB-C Trançado", image_url: null,
  unit_price_cents: 2500, quantity: 1, saved_for_later: false,
};
const CAPA: Line = {
  product_id: 9, product_name: "Capa de Celular Retrô", image_url: "https://img.ex/capa.jpg",
  unit_price_cents: 990, quantity: 1, saved_for_later: true,
};

function view(lines: Line[]) {
  const asItem = (l: Line) => ({ ...l, line_total_cents: l.unit_price_cents * l.quantity });
  const items = lines.filter((l) => !l.saved_for_later);
  return {
    user_id: 1,
    items: items.map(asItem),
    saved_for_later: lines.filter((l) => l.saved_for_later).map(asItem),
    item_count: items.reduce((n, l) => n + l.quantity, 0),
    total_cents: items.reduce((n, l) => n + l.unit_price_cents * l.quantity, 0),
  };
}

/** Rotas /api/cart/1/... sobre um carrinho em memória, para os produtos 7, 8 e 9. */
function cartRoutes(initial: Line[]): Record<string, Handler> {
  let lines = initial.map((l) => ({ ...l }));
  const routes: Record<string, Handler> = {
    "GET /api/cart/1": () => json(200, view(lines)),
    "DELETE /api/cart/1": () => {
      lines = [];
      return json(200, view(lines));
    },
  };
  for (const id of [7, 8, 9]) {
    routes[`DELETE /api/cart/1/items/${id}`] = () => {
      lines = lines.filter((l) => l.product_id !== id);
      return json(200, view(lines));
    };
  }
  return routes;
}

// ---------- pedido falso ----------

const ADDRESS: Address = {
  full_name: "Ana Compradora", street: "123 Main St", city: "Springfield", state: "IL", zip: "62704",
};

function order(overrides: Partial<Order> = {}): Order {
  return {
    id: 42, buyer_id: 1, status: "PAID", fulfillment_status: "NOT_SHIPPED", total_cents: 5140,
    address: ADDRESS, shipping_method: "STANDARD", payment_method: "CARD",
    items: [
      { id: 1, product_id: 7, seller_id: 2, quantity: 2, unit_price_cents: 1320 },
      { id: 2, product_id: 8, seller_id: 2, quantity: 1, unit_price_cents: 2500 },
    ],
    created_at: "2026-11-28T12:00:00Z", paid_at: "2026-11-28T12:00:01Z", shipped_at: null,
    out_for_delivery_at: null, delivered_at: null, estimated_delivery_date: "2026-12-03",
    ...overrides,
  };
}

// ---------- render ----------

/** Mostra a rota atual e guarda todas as rotas por onde o app passou. */
function LocationProbe() {
  const location = useLocation();
  const seen = useRef<string[]>([]);
  const [history, setHistory] = useState<string[]>([]);
  useEffect(() => {
    seen.current = [...seen.current, location.pathname + location.search];
    setHistory(seen.current);
  }, [location]);
  return (
    <>
      <div data-testid="location">{location.pathname + location.search}</div>
      <div data-testid="history">{history.join(" | ")}</div>
    </>
  );
}

function renderApp(path: string, routes: Record<string, Handler>, { loggedIn = true } = {}) {
  if (loggedIn) setToken("tok-checkout");
  const fetchMock = mockApi({
    ...(loggedIn ? { "GET /api/users/me": () => json(200, BUYER) } : {}),
    ...routes,
  });
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
  return fetchMock;
}

function currentLocation(): URL {
  return new URL(screen.getByTestId("location").textContent ?? "", "http://app");
}

const history = () => (screen.getByTestId("history").textContent ?? "").split(" | ");

const header = () => within(screen.getByRole("banner"));
const page = () => within(screen.getByRole("main"));

let uuidCount = 0;

beforeEach(() => {
  localStorage.clear();
  uuidCount = 0;
  vi.spyOn(globalThis.crypto, "randomUUID").mockImplementation(
    () => `00000000-0000-4000-8000-00000000000${++uuidCount}` as `${string}-${string}-${string}-${string}-${string}`,
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------- AddressFields ----------

const LABELS: Array<[string, keyof Address]> = [
  ["Full name", "full_name"],
  ["Address", "street"],
  ["City", "city"],
  ["State", "state"],
  ["ZIP code", "zip"],
];

/** AddressFields controlado, com o valor atual exposto como JSON. */
function ControlledAddress({ initial, errors }: { initial: Address; errors?: AddressErrors }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <AddressFields value={value} onChange={setValue} errors={errors} />
      <pre data-testid="value">{JSON.stringify(value)}</pre>
    </>
  );
}

const currentValue = () => JSON.parse(screen.getByTestId("value").textContent ?? "{}");

describe("AddressFields", () => {
  it("EMPTY_ADDRESS tem os 5 campos vazios", () => {
    expect(EMPTY_ADDRESS).toEqual({ full_name: "", street: "", city: "", state: "", zip: "" });
  });

  it("mostra os 5 campos com os rótulos e os valores recebidos", () => {
    render(<ControlledAddress initial={ADDRESS} />);
    for (const [label, key] of LABELS) {
      expect(screen.getByLabelText(label)).toHaveValue(ADDRESS[key]);
    }
    expect(screen.getAllByRole("textbox")).toHaveLength(5);
  });

  it("é controlado: digitar chama onChange com o endereço inteiro atualizado", async () => {
    render(<ControlledAddress initial={EMPTY_ADDRESS} />);
    await userEvent.type(screen.getByLabelText("City"), "Springfield");
    await userEvent.type(screen.getByLabelText("ZIP code"), "62704");
    expect(currentValue()).toEqual({ ...EMPTY_ADDRESS, city: "Springfield", zip: "62704" });
    expect(screen.getByLabelText("City")).toHaveValue("Springfield");
  });

  it("mostra cada erro no próprio campo", () => {
    render(<ControlledAddress initial={EMPTY_ADDRESS} errors={{ city: "Required field", zip: "Invalid ZIP" }} />);
    expect(screen.getByLabelText("City")).toHaveAccessibleDescription("Required field");
    expect(screen.getByLabelText("City")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("ZIP code")).toHaveAccessibleDescription("Invalid ZIP");
    expect(screen.getByLabelText("Full name")).not.toHaveAttribute("aria-invalid");
    expect(screen.getByLabelText("Address")).toHaveAccessibleDescription("");
  });

  it("sem errors, nenhum campo fica inválido", () => {
    render(<ControlledAddress initial={EMPTY_ADDRESS} />);
    for (const [label] of LABELS) {
      expect(screen.getByLabelText(label)).not.toHaveAttribute("aria-invalid");
    }
  });
});

describe("validateAddress", () => {
  it("endereço completo → nenhum erro", () => {
    expect(validateAddress(ADDRESS)).toEqual({});
  });

  it("campo vazio ou só com espaços → Required field nesse campo", () => {
    expect(validateAddress({ ...ADDRESS, city: "", zip: "   " })).toEqual({
      city: "Required field", zip: "Required field",
    });
  });

  it("endereço vazio → Required field nos 5 campos", () => {
    expect(validateAddress(EMPTY_ADDRESS)).toEqual({
      full_name: "Required field", street: "Required field", city: "Required field",
      state: "Required field", zip: "Required field",
    });
  });
});

// ---------- Checkout: carregamento e redirecionamentos ----------

function renderCheckout(lines: Line[], extra: Record<string, Handler> = {}) {
  return renderApp("/checkout", { ...cartRoutes(lines), ...extra });
}

async function loadedCheckout() {
  return page().findByRole("heading", { level: 1, name: "Checkout" });
}

async function fillAddress(address: Address = ADDRESS) {
  for (const [label, key] of LABELS) {
    const input = page().getByLabelText(label);
    await userEvent.clear(input);
    if (address[key]) await userEvent.type(input, address[key]);
  }
}

const placeOrder = () => page().getByRole("button", { name: "Place order" });

describe("checkout: carregamento", () => {
  it("deslogado: vai para /signin?next=/checkout", async () => {
    renderApp("/checkout", {}, { loggedIn: false });
    await waitFor(() => expect(currentLocation().pathname).toBe("/signin"));
    expect(currentLocation().searchParams.get("next")).toBe("/checkout");
  });

  it("enquanto o carrinho carrega, mostra o Spinner e não redireciona", async () => {
    const cart = deferred<Response>();
    renderApp("/checkout", { "GET /api/cart/1": () => cart.promise });
    expect(await page().findByRole("status", { name: "Loading" })).toBeInTheDocument();
    expect(currentLocation().pathname).toBe("/checkout");
    cart.resolve(json(200, view([FONE])));
    expect(await loadedCheckout()).toBeInTheDocument();
    expect(currentLocation().pathname).toBe("/checkout");
  });

  it("carrinho vazio → redireciona para /cart", async () => {
    renderCheckout([]);
    await waitFor(() => expect(currentLocation().pathname).toBe("/cart"));
  });

  it("só com itens em Saved for later → redireciona para /cart", async () => {
    renderCheckout([CAPA]);
    await waitFor(() => expect(currentLocation().pathname).toBe("/cart"));
  });
});

// ---------- Checkout: formulário ----------

describe("checkout: formulário", () => {
  it("endereço: os 5 campos dentro do grupo Shipping address, começando vazios", async () => {
    renderCheckout([FONE]);
    await loadedCheckout();
    const group = within(page().getByRole("group", { name: "Shipping address" }));
    for (const [label] of LABELS) {
      expect(group.getByLabelText(label)).toHaveValue("");
    }
  });

  it("entrega: 3 rádios no grupo Delivery, com Standard marcado", async () => {
    renderCheckout([FONE]);
    await loadedCheckout();
    const group = within(page().getByRole("group", { name: "Delivery" }));
    const radios = group.getAllByRole("radio");
    expect(radios.map((r) => (r as HTMLInputElement).value)).toEqual(["STANDARD", "EXPRESS", "PICKUP"]);
    expect(group.getByRole("radio", { name: "Standard (5 business days)" })).toBeChecked();
    expect(group.getByRole("radio", { name: "Express (1 business day)" })).not.toBeChecked();
    expect(group.getByRole("radio", { name: "Store pickup" })).not.toBeChecked();
  });

  it("pagamento: 3 rádios no grupo Payment, com Card marcado", async () => {
    renderCheckout([FONE]);
    await loadedCheckout();
    const group = within(page().getByRole("group", { name: "Payment" }));
    const radios = group.getAllByRole("radio");
    expect(radios.map((r) => (r as HTMLInputElement).value)).toEqual(["CARD", "STORE", "GIFT"]);
    expect(group.getByRole("radio", { name: "Card" })).toBeChecked();
    expect(group.getByRole("radio", { name: "Store credit" })).not.toBeChecked();
    expect(group.getByRole("radio", { name: "Gift card" })).not.toBeChecked();
  });

  it("escolher outro rádio desmarca o anterior do mesmo grupo", async () => {
    renderCheckout([FONE]);
    await loadedCheckout();
    await userEvent.click(page().getByRole("radio", { name: "Express (1 business day)" }));
    await userEvent.click(page().getByRole("radio", { name: "Gift card" }));
    expect(page().getByRole("radio", { name: "Express (1 business day)" })).toBeChecked();
    expect(page().getByRole("radio", { name: "Standard (5 business days)" })).not.toBeChecked();
    expect(page().getByRole("radio", { name: "Gift card" })).toBeChecked();
    expect(page().getByRole("radio", { name: "Card" })).not.toBeChecked();
  });

  it("resumo: só os itens fora de Saved for later, com quantidade, total da linha e total", async () => {
    renderCheckout([FONE, CABO, CAPA]);
    await loadedCheckout();
    const summary = within(page().getByRole("region", { name: "Order summary" }));
    const fone = within(summary.getByText("Fone Bluetooth Zumbido").closest("li")!);
    expect(fone.getByText("Qty: 2")).toBeInTheDocument();
    expect(fone.getByText("$26.40")).toBeInTheDocument();
    const cabo = within(summary.getByText("Cabo USB-C Trançado").closest("li")!);
    expect(cabo.getByText("Qty: 1")).toBeInTheDocument();
    expect(cabo.getByText("$25.00")).toBeInTheDocument();
    expect(summary.getAllByRole("listitem")).toHaveLength(2);
    expect(summary.queryByText("Capa de Celular Retrô")).toBeNull();
    expect(summary.getByText("Total")).toBeInTheDocument();
    expect(summary.getByText("$51.40")).toBeInTheDocument();
    expect(summary.getByRole("button", { name: "Place order" })).toBeEnabled();
  });
});

// ---------- Checkout: validação ----------

describe("checkout: validação do endereço", () => {
  it("tudo vazio: Required field nos 5 campos e nenhuma chamada à API", async () => {
    const fetchMock = renderCheckout([FONE]);
    await loadedCheckout();
    await userEvent.click(placeOrder());
    for (const [label] of LABELS) {
      expect(page().getByLabelText(label)).toHaveAccessibleDescription("Required field");
    }
    expect(page().getAllByText("Required field")).toHaveLength(5);
    expect(checkoutCalls(fetchMock)).toHaveLength(0);
  });

  it("só os campos que faltam (ou só com espaços) ficam com erro", async () => {
    const fetchMock = renderCheckout([FONE]);
    await loadedCheckout();
    await fillAddress({ ...ADDRESS, city: " ", zip: "" });
    await userEvent.click(placeOrder());
    expect(page().getByLabelText("City")).toHaveAccessibleDescription("Required field");
    expect(page().getByLabelText("ZIP code")).toHaveAccessibleDescription("Required field");
    expect(page().getByLabelText("Full name")).not.toHaveAttribute("aria-invalid");
    expect(page().getAllByText("Required field")).toHaveLength(2);
    expect(checkoutCalls(fetchMock)).toHaveLength(0);
  });

  it("depois de corrigir, o erro some e o pedido é enviado", async () => {
    const fetchMock = renderCheckout([FONE], { "POST /api/orders/checkout": () => json(200, order()) });
    await loadedCheckout();
    await fillAddress({ ...ADDRESS, city: "" });
    await userEvent.click(placeOrder());
    expect(page().getByLabelText("City")).toHaveAccessibleDescription("Required field");
    await userEvent.type(page().getByLabelText("City"), "Springfield");
    await userEvent.click(placeOrder());
    await waitFor(() => expect(checkoutCalls(fetchMock)).toHaveLength(1));
    expect(screen.queryByText("Required field")).toBeNull();
  });
});

// ---------- Checkout: envio ----------

describe("checkout: Place order", () => {
  it("envia itens, endereço, entrega e pagamento escolhidos, com o Idempotency-Key", async () => {
    const fetchMock = renderCheckout([FONE, CABO, CAPA], {
      "POST /api/orders/checkout": () => json(200, order()),
    });
    await loadedCheckout();
    await fillAddress();
    await userEvent.click(page().getByRole("radio", { name: "Express (1 business day)" }));
    await userEvent.click(page().getByRole("radio", { name: "Gift card" }));
    await userEvent.click(placeOrder());
    await waitFor(() => expect(checkoutCalls(fetchMock)).toHaveLength(1));
    const call = checkoutCalls(fetchMock)[0];
    expect(bodyOf(call)).toEqual({
      items: [{ product_id: 7, quantity: 2 }, { product_id: 8, quantity: 1 }],
      address: ADDRESS,
      shipping_method: "EXPRESS",
      payment_method: "GIFT",
    });
    expect(headerOf(call, "Idempotency-Key")).toMatch(/^00000000-0000-4000-8000-00000000000\d$/);
    expect(headerOf(call, "Authorization")).toBe("Bearer tok-checkout");
  });

  it("sem mexer nos rádios, envia STANDARD e CARD", async () => {
    const fetchMock = renderCheckout([FONE], { "POST /api/orders/checkout": () => json(200, order()) });
    await loadedCheckout();
    await fillAddress();
    await userEvent.click(placeOrder());
    await waitFor(() => expect(checkoutCalls(fetchMock)).toHaveLength(1));
    const body = bodyOf(checkoutCalls(fetchMock)[0]);
    expect(body.shipping_method).toBe("STANDARD");
    expect(body.payment_method).toBe("CARD");
  });

  it("enquanto envia, o botão fica em loading e um segundo clique não manda outro pedido", async () => {
    const response = deferred<Response>();
    const fetchMock = renderCheckout([FONE], { "POST /api/orders/checkout": () => response.promise });
    await loadedCheckout();
    await fillAddress();
    await userEvent.click(placeOrder());
    await waitFor(() => expect(placeOrder()).toBeDisabled());
    expect(placeOrder()).toHaveAttribute("aria-busy", "true");
    await userEvent.click(placeOrder());
    expect(checkoutCalls(fetchMock)).toHaveLength(1);
    response.resolve(json(200, order()));
    await waitFor(() => expect(currentLocation().pathname).toBe("/orders/42"));
  });

  it("a chave é a mesma em todas as tentativas da mesma visita", async () => {
    let attempt = 0;
    const fetchMock = renderCheckout([FONE], {
      "POST /api/orders/checkout": () =>
        ++attempt === 1 ? json(409, { detail: "Not enough stock" }) : json(200, order()),
    });
    await loadedCheckout();
    await fillAddress();
    await userEvent.click(placeOrder());
    expect(await page().findByRole("alert")).toHaveTextContent("Not enough stock");
    await userEvent.click(placeOrder());
    await waitFor(() => expect(checkoutCalls(fetchMock)).toHaveLength(2));
    const [first, second] = checkoutCalls(fetchMock);
    expect(headerOf(first, "Idempotency-Key")).toMatch(/^00000000-0000-4000-8000-00000000000\d$/);
    expect(headerOf(second, "Idempotency-Key")).toBe(headerOf(first, "Idempotency-Key"));
  });
});

// ---------- Checkout: resultado ----------

describe("checkout: resultado", () => {
  it("PAID: remove do carrinho só os itens comprados e vai para /orders/:id?placed=1", async () => {
    const fetchMock = renderCheckout([FONE, CABO, CAPA], {
      "POST /api/orders/checkout": () => json(200, order({ id: 42, status: "PAID" })),
    });
    await loadedCheckout();
    await fillAddress();
    await userEvent.click(placeOrder());
    await waitFor(() => expect(currentLocation().pathname).toBe("/orders/42"));
    expect(currentLocation().searchParams.get("placed")).toBe("1");
    await waitFor(() => expect(cartDeletes(fetchMock).sort()).toEqual(["/api/cart/1/items/7", "/api/cart/1/items/8"]));
    expect(await header().findByRole("link", { name: "Cart, 0 items" })).toBeInTheDocument();
  });

  it("PAID: esvaziar o carrinho não leva para /cart no caminho", async () => {
    renderCheckout([FONE, CABO], {
      "POST /api/orders/checkout": () => json(200, order({ id: 42, status: "PAID" })),
    });
    await loadedCheckout();
    await fillAddress();
    await userEvent.click(placeOrder());
    await waitFor(() => expect(currentLocation().pathname).toBe("/orders/42"));
    await header().findByRole("link", { name: "Cart, 0 items" });
    expect(currentLocation().pathname + currentLocation().search).toBe("/orders/42?placed=1");
    expect(history()).not.toContain("/cart");
  });

  it("FAILED: não mexe no carrinho e vai para /orders/:id?placed=1", async () => {
    const fetchMock = renderCheckout([FONE, CABO], {
      "POST /api/orders/checkout": () => json(200, order({ id: 43, status: "FAILED", paid_at: null })),
    });
    await loadedCheckout();
    await fillAddress();
    await userEvent.click(placeOrder());
    await waitFor(() => expect(currentLocation().pathname).toBe("/orders/43"));
    expect(currentLocation().searchParams.get("placed")).toBe("1");
    expect(cartDeletes(fetchMock)).toEqual([]);
    expect(header().getByRole("link", { name: "Cart, 3 items" })).toBeInTheDocument();
  });

  it("409 (estoque): mostra o detail da API, continua na página e libera o botão", async () => {
    const fetchMock = renderCheckout([FONE], {
      "POST /api/orders/checkout": () => json(409, { detail: "Not enough stock" }),
    });
    await loadedCheckout();
    await fillAddress();
    await userEvent.click(placeOrder());
    expect(await page().findByRole("alert")).toHaveTextContent("Not enough stock");
    expect(currentLocation().pathname).toBe("/checkout");
    expect(placeOrder()).toBeEnabled();
    expect(cartDeletes(fetchMock)).toEqual([]);
    expect(page().getByLabelText("City")).toHaveValue("Springfield");
  });

  it("outro erro da API também mostra o detail e continua na página", async () => {
    renderCheckout([FONE], {
      "POST /api/orders/checkout": () => json(500, { detail: "Payment service unavailable" }),
    });
    await loadedCheckout();
    await fillAddress();
    await userEvent.click(placeOrder());
    expect(await page().findByRole("alert")).toHaveTextContent("Payment service unavailable");
    expect(currentLocation().pathname).toBe("/checkout");
    expect(placeOrder()).toBeEnabled();
  });

  it("ao enviar de novo, a mensagem de erro anterior some", async () => {
    let attempt = 0;
    const second = deferred<Response>();
    renderCheckout([FONE], {
      "POST /api/orders/checkout": () =>
        ++attempt === 1 ? json(409, { detail: "Not enough stock" }) : second.promise,
    });
    await loadedCheckout();
    await fillAddress();
    await userEvent.click(placeOrder());
    await page().findByRole("alert");
    await userEvent.click(placeOrder());
    await waitFor(() => expect(placeOrder()).toBeDisabled());
    expect(page().queryByRole("alert")).toBeNull();
    second.resolve(json(200, order({ status: "FAILED" })));
    await waitFor(() => expect(currentLocation().pathname).toBe("/orders/42"));
  });
});
