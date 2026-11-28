import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

import App from "../App";
import { setToken } from "../api/token";
import type { Order } from "../api/types";

// ---------- helpers ----------

type Handler = (init: RequestInit | undefined) => Response | Promise<Response>;

const BUYER = {
  id: 1, name: "Ana Compradora", email: "ana@ex.com", role: "BUYER",
  created_at: "2026-01-01T00:00:00Z",
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

/** Mocka o fetch. As chaves são "MÉTODO /caminho"; rota desconhecida → 404. */
function mockApi(routes: Record<string, Handler>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const handler = routes[`${(init?.method ?? "GET").toUpperCase()} ${url.pathname}`];
    return handler ? handler(init) : json(404, { detail: "Not found" });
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

const bodyOf = (call: [RequestInfo | URL, RequestInit | undefined]) => JSON.parse(String(call[1]?.body));

const ADDRESS = { full_name: "Ana Compradora", street: "123 Main St", city: "Springfield", state: "IL", zip: "62704" };

function order(overrides: Partial<Order> = {}): Order {
  return {
    id: 42, buyer_id: 1, status: "PAID", fulfillment_status: "NOT_SHIPPED", total_cents: 5140,
    address: ADDRESS, shipping_method: "STANDARD", payment_method: "CARD",
    items: [
      { id: 1, product_id: 7, seller_id: 2, quantity: 2, unit_price_cents: 1320 },
      { id: 2, product_id: 8, seller_id: 2, quantity: 1, unit_price_cents: 2500 },
    ],
    created_at: "2026-11-28T15:00:00Z", paid_at: "2026-11-28T15:00:01Z", shipped_at: null,
    out_for_delivery_at: null, delivered_at: null, estimated_delivery_date: "2026-12-03",
    ...overrides,
  };
}

const FAILED = { status: "FAILED", paid_at: null } as const;

function product(id: number, name: string) {
  return {
    id, name, description: null, price_cents: 1000, list_price_cents: null, stock: 10, category: "Eletrônicos",
    image_url: `https://img.ex/${id}.jpg`, brand: null, warranty_months: null, model_number: null, seller_id: 2,
    average_rating: 0, review_count: 0, created_at: "2026-01-01T00:00:00Z",
  };
}

/** Carrinho com os produtos 7 (comprado no pedido) e 9 (não). */
const CART = {
  user_id: 1, item_count: 2, total_cents: 2310, saved_for_later: [],
  items: [7, 9].map((id) => ({
    product_id: id, product_name: `P${id}`, image_url: null, unit_price_cents: 1155, quantity: 1,
    line_total_cents: 1155, saved_for_later: false,
  })),
};

function renderOrder(o: Order | Response, routes: Record<string, Handler> = {}, query = "") {
  setToken("tok-pedido");
  const fetchMock = mockApi({
    "GET /api/users/me": () => json(200, BUYER),
    "GET /api/cart/1": () => json(200, CART),
    "DELETE /api/cart/1/items/7": () => json(200, { ...CART, items: CART.items.slice(1), item_count: 1 }),
    "GET /api/orders/42": () => (o instanceof Response ? o : json(200, o)),
    "GET /api/catalog/products/7": () => json(200, product(7, "Fone Bluetooth Zumbido")),
    "GET /api/catalog/products/8": () => json(200, product(8, "Cabo USB-C Trançado")),
    ...routes,
  });
  render(
    <MemoryRouter initialEntries={[`/orders/42${query}`]}>
      <App />
    </MemoryRouter>,
  );
  return fetchMock;
}

const page = () => within(screen.getByRole("main"));
const loaded = () => page().findByRole("heading", { level: 1, name: "Order #42" });
const timeline = () => page().queryByRole("list", { name: "Delivery progress" });

beforeEach(() => localStorage.clear());

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------- carregamento e detalhes ----------

describe("pedido: carregamento", () => {
  it.each([404, 403])("%i → Order not found", async (status) => {
    renderOrder(json(status, { detail: "Not found" }));
    expect(await page().findByRole("heading", { name: "Order not found" })).toBeInTheDocument();
  });

  it("itens com imagem, nome como link, quantidade e total da linha", async () => {
    renderOrder(order());
    await loaded();
    const link = await page().findByRole("link", { name: "Fone Bluetooth Zumbido" });
    const li = within(link.closest("li")!);
    expect(new URL(link.getAttribute("href") ?? "", "http://app").pathname).toBe("/products/7");
    expect(li.getByRole("img", { name: "Fone Bluetooth Zumbido" })).toHaveAttribute("src", "https://img.ex/7.jpg");
    expect(li.getByText("Qty: 2")).toBeInTheDocument();
    expect(li.getByText("$26.40")).toBeInTheDocument();
    expect(page().getByRole("link", { name: "Cabo USB-C Trançado" })).toBeInTheDocument();
  });

  it("produto que não existe mais: Product unavailable, com quantidade e preço", async () => {
    renderOrder(order(), { "GET /api/catalog/products/8": () => json(404, { detail: "Not found" }) });
    await page().findByRole("link", { name: "Fone Bluetooth Zumbido" });
    const li = within((await page().findByText("Product unavailable")).closest("li")!);
    expect(li.getByText("Qty: 1")).toBeInTheDocument();
    expect(li.getByText("$25.00")).toBeInTheDocument();
    expect(li.queryByRole("link")).toBeNull();
  });

  it("mostra status, total, endereço, entrega e pagamento", async () => {
    renderOrder(order({ shipping_method: "EXPRESS", payment_method: "GIFT" }));
    await loaded();
    expect(page().getAllByText("Preparing shipment").length).toBeGreaterThan(0);
    expect(page().getByText("$51.40")).toBeInTheDocument();
    expect(page().getByText("Ana Compradora")).toBeInTheDocument();
    expect(page().getByText("123 Main St")).toBeInTheDocument();
    expect(page().getByText("Springfield, IL 62704")).toBeInTheDocument();
    expect(page().getByText("Express")).toBeInTheDocument();
    expect(page().getByText("Gift card")).toBeInTheDocument();
  });
});

// ---------- ?placed=1 ----------

describe("pedido: confirmação", () => {
  it("?placed=1 e PAID: Order placed! em role=status", async () => {
    renderOrder(order(), {}, "?placed=1");
    const banner = await page().findByText("Order placed!");
    expect(banner.closest('[role="status"]')).not.toBeNull();
  });

  it("?placed=1 e FAILED: alerta Payment declined", async () => {
    renderOrder(order(FAILED), {}, "?placed=1");
    expect(await page().findByRole("alert")).toHaveTextContent("Payment declined");
    expect(page().queryByText("Order placed!")).toBeNull();
  });

  it("sem ?placed=1, pedido pago: sem Order placed!", async () => {
    renderOrder(order());
    await loaded();
    expect(page().queryByText("Order placed!")).toBeNull();
  });

  it("sem ?placed=1, pedido recusado: sem alerta", async () => {
    renderOrder(order(FAILED));
    await loaded();
    expect(page().queryByRole("alert")).toBeNull();
  });
});

// ---------- linha do tempo ----------

describe("pedido: linha do tempo", () => {
  it("4 etapas em ordem; as concluídas com data; a atual com aria-current=step", async () => {
    renderOrder(order({ fulfillment_status: "SHIPPED", shipped_at: "2026-11-30T14:00:00Z" }));
    await loaded();
    const steps = within(timeline()!).getAllByRole("listitem");
    expect(timeline()!.tagName).toBe("OL");
    expect(steps.map((s) => s.textContent)).toEqual([
      expect.stringContaining("Preparing shipment"), expect.stringContaining("Shipped"),
      expect.stringContaining("Out for delivery"), expect.stringContaining("Delivered"),
    ]);
    expect(steps[0]).toHaveTextContent("Nov 28, 2026");
    expect(steps[1]).toHaveTextContent("Nov 30, 2026");
    expect(steps[2]).not.toHaveTextContent("2026");
    expect(steps[3]).not.toHaveTextContent("2026");
    expect(steps.map((s) => s.getAttribute("aria-current"))).toEqual([null, "step", null, null]);
  });

  it("só aparece em pedido pago", async () => {
    renderOrder(order(FAILED));
    await loaded();
    expect(timeline()).toBeNull();
  });
});

// ---------- trocar endereço ----------

async function openAddressForm() {
  await userEvent.click(await page().findByRole("button", { name: "Change address" }));
  return page().getByLabelText("City");
}

describe("pedido: trocar endereço", () => {
  it.each([
    ["enviado", { fulfillment_status: "SHIPPED", shipped_at: "2026-11-30T14:00:00Z" }],
    ["cancelado", { status: "CANCELLED" }],
  ] as const)("pedido %s: sem Change address", async (_name, overrides) => {
    renderOrder(order(overrides));
    await loaded();
    expect(page().queryByRole("button", { name: "Change address" })).toBeNull();
  });

  it("abre preenchido, salva com PATCH e mostra o endereço novo", async () => {
    const fetchMock = renderOrder(order(), {
      "PATCH /api/orders/42/address": (init) =>
        json(200, order({ address: JSON.parse(String(init?.body)) })),
    });
    await loaded();
    const city = await openAddressForm();
    expect(city).toHaveValue("Springfield");
    expect(page().getByLabelText("Full name")).toHaveValue("Ana Compradora");
    await userEvent.clear(city);
    await userEvent.type(city, "Chicago");
    await userEvent.click(page().getByRole("button", { name: "Save address" }));
    expect(await page().findByText("Chicago, IL 62704")).toBeInTheDocument();
    expect(bodyOf(callsTo(fetchMock, "PATCH", "/api/orders/42/address")[0])).toEqual({ ...ADDRESS, city: "Chicago" });
    expect(page().queryByLabelText("City")).toBeNull();
  });

  it("campo vazio: Required field, sem chamar a API", async () => {
    const fetchMock = renderOrder(order());
    await loaded();
    const city = await openAddressForm();
    await userEvent.clear(city);
    await userEvent.click(page().getByRole("button", { name: "Save address" }));
    expect(page().getByLabelText("City")).toHaveAccessibleDescription("Required field");
    expect(callsTo(fetchMock, "PATCH", "/api/orders/42/address")).toHaveLength(0);
  });

  it("409: mostra o detail e o formulário continua aberto", async () => {
    renderOrder(order(), {
      "PATCH /api/orders/42/address": () => json(409, { detail: "Cannot update address of shipped order" }),
    });
    await loaded();
    await openAddressForm();
    await userEvent.click(page().getByRole("button", { name: "Save address" }));
    expect(await page().findByRole("alert")).toHaveTextContent("Cannot update address of shipped order");
    expect(page().getByLabelText("City")).toHaveValue("Springfield");
  });
});

// ---------- nova tentativa de pagamento ----------

const retryButton = () => page().queryByRole("button", { name: "Retry payment" });

describe("pedido: nova tentativa de pagamento", () => {
  it("pedido pago: sem Retry payment", async () => {
    renderOrder(order());
    await loaded();
    expect(retryButton()).toBeNull();
  });

  it("FAILED: rádios com a forma atual marcada; Retry envia a escolhida", async () => {
    const fetchMock = renderOrder(order({ ...FAILED, payment_method: "STORE" }), {
      "POST /api/orders/42/payment": () => json(200, order({ payment_method: "GIFT" })),
    });
    await loaded();
    const group = within(page().getByRole("group", { name: "Payment method" }));
    expect(group.getAllByRole("radio").map((r) => (r as HTMLInputElement).value)).toEqual(["CARD", "STORE", "GIFT"]);
    expect(group.getByRole("radio", { name: "Store credit" })).toBeChecked();
    await userEvent.click(group.getByRole("radio", { name: "Gift card" }));
    expect(group.getByRole("radio", { name: "Gift card" })).toBeChecked();
    expect(callsTo(fetchMock, "POST", "/api/orders/42/payment")).toHaveLength(0);
    await userEvent.click(retryButton()!);
    await waitFor(() => expect(callsTo(fetchMock, "POST", "/api/orders/42/payment")).toHaveLength(1));
    expect(bodyOf(callsTo(fetchMock, "POST", "/api/orders/42/payment")[0])).toEqual({ payment_method: "GIFT" });
  });

  it("aprovado: a página se atualiza e o item comprado sai do carrinho", async () => {
    const fetchMock = renderOrder(order(FAILED), {
      "POST /api/orders/42/payment": () => json(200, order()),
    });
    await loaded();
    await userEvent.click(retryButton()!);
    await waitFor(() => expect(timeline()).not.toBeNull());
    expect(retryButton()).toBeNull();
    await waitFor(() => expect(callsTo(fetchMock, "DELETE", "/api/cart/1/items/7")).toHaveLength(1));
    expect(callsTo(fetchMock, "DELETE", "/api/cart/1/items/8")).toHaveLength(0);
    expect(callsTo(fetchMock, "DELETE", "/api/cart/1/items/9")).toHaveLength(0);
  });

  it("recusado de novo: alerta Payment declined e o botão continua", async () => {
    renderOrder(order(FAILED), { "POST /api/orders/42/payment": () => json(200, order(FAILED)) });
    await loaded();
    await userEvent.click(retryButton()!);
    expect(await page().findByRole("alert")).toHaveTextContent("Payment declined");
    expect(retryButton()).toBeEnabled();
  });

  it("409: mostra o detail", async () => {
    renderOrder(order(FAILED), {
      "POST /api/orders/42/payment": () => json(409, { detail: "Not enough stock" }),
    });
    await loaded();
    await userEvent.click(retryButton()!);
    expect(await page().findByRole("alert")).toHaveTextContent("Not enough stock");
    expect(retryButton()).toBeEnabled();
  });
});
