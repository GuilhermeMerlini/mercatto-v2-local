import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";

import App from "../App";
import { setToken } from "../api/token";

// ---------- helpers ----------

type Handler = (url: URL, init: RequestInit | undefined) => Response | Promise<Response>;

const SELLER = {
  id: 2, name: "Sara Vendedora", email: "sara@ex.com", role: "SELLER",
  created_at: "2026-01-01T00:00:00Z",
};
const BUYER = { ...SELLER, id: 1, name: "Ana Compradora", email: "ana@ex.com", role: "BUYER" };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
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

function callsTo(fetchMock: ReturnType<typeof mockApi>, method: string, path: string) {
  return fetchMock.mock.calls.filter(
    ([input, init]) => new URL(String(input)).pathname === path && (init?.method ?? "GET").toUpperCase() === method,
  );
}

function bodyOf(call: [RequestInfo | URL, RequestInit | undefined]) {
  return JSON.parse(String(call[1]?.body));
}

function product(overrides: Record<string, unknown> = {}) {
  return {
    id: 7, name: "Caneca", description: "Caneca de cerâmica", price_cents: 3000, list_price_cents: 4000,
    stock: 20, category: "Cozinha", image_url: "https://img.ex/caneca.png", brand: "Lar",
    warranty_months: 12, model_number: "CN-1", seller_id: 2, average_rating: 4.5, review_count: 3,
    created_at: "2026-11-01T00:00:00Z",
    ...overrides,
  };
}

function sellerOrder(overrides: Record<string, unknown> = {}) {
  return {
    id: 42, buyer_id: 1, status: "PAID", fulfillment_status: "NOT_SHIPPED",
    created_at: "2026-11-28T15:00:00Z",
    items: [{ product_id: 7, quantity: 2, unit_price_cents: 3000 }],
    subtotal_cents: 6000,
    ...overrides,
  };
}

function productPage(items: unknown[], { total = items.length, page = 1, page_size = 10 } = {}) {
  return { items, total, page, page_size };
}

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname + location.search}</div>;
}

const METRICS = "GET /api/sellers/2/metrics";
const ORDERS = "GET /api/sellers/2/orders";
const PRODUCTS = "GET /api/sellers/2/products";

/** Abre a rota logado como vendedor. As rotas padrão devolvem listas vazias. */
function renderSeller(entry: string, routes: Record<string, Handler> = {}, user = SELLER) {
  setToken("tok-vendedor");
  const fetchMock = mockApi({
    "GET /api/users/me": () => json(200, user),
    [METRICS]: () => json(200, { total_revenue_cents: 0, low_stock_products: [] }),
    [ORDERS]: () => json(200, []),
    [PRODUCTS]: () => json(200, productPage([])),
    ...routes,
  });
  render(
    <MemoryRouter initialEntries={[entry]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
  return fetchMock;
}

const page = () => within(screen.getByRole("main"));
const location = () => screen.getByTestId("location").textContent;

/** O valor de uma métrica: o <dd> logo depois do <dt> com o rótulo. */
async function metric(label: string) {
  const dt = await page().findByText(label, { selector: "dt" });
  return dt.nextElementSibling;
}

/** O <article> do pedido, achado pelo título "Order #<id>". */
async function card(id: number) {
  const heading = await page().findByRole("heading", { name: `Order #${id}` });
  const article = heading.closest("article");
  if (!article) throw new Error(`O título "Order #${id}" não está dentro de um <article>`);
  return within(article);
}

beforeEach(() => localStorage.clear());

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});


// ---------- acesso e abas ----------

describe("painel do vendedor: acesso e abas", () => {
  it("comprador é mandado para /", async () => {
    renderSeller("/seller", {}, BUYER);
    await waitFor(() => expect(location()).toBe("/"));
  });

  it("título e três abas; sem ?tab, abre a Overview", async () => {
    renderSeller("/seller");
    expect(await page().findByRole("heading", { level: 1, name: "Seller dashboard" })).toBeInTheDocument();
    const tabs = within(page().getByRole("tablist")).getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["Overview", "Products", "Orders"]);
    expect(page().getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
    expect(page().getByRole("tab", { name: "Products" })).toHaveAttribute("aria-selected", "false");
    expect(page().getByRole("tabpanel", { name: "Overview" })).toBeInTheDocument();
  });

  it("clicar numa aba troca o painel e grava ?tab= na URL", async () => {
    renderSeller("/seller");
    await userEvent.click(await page().findByRole("tab", { name: "Products" }));
    expect(page().getByRole("tab", { name: "Products" })).toHaveAttribute("aria-selected", "true");
    expect(await page().findByRole("tabpanel", { name: "Products" })).toBeInTheDocument();
    expect(page().queryByRole("tabpanel", { name: "Overview" })).toBeNull();
    expect(location()).toBe("/seller?tab=products");
    await userEvent.click(page().getByRole("tab", { name: "Orders" }));
    expect(location()).toBe("/seller?tab=orders");
    expect(page().getAllByRole("tabpanel")).toHaveLength(1);
  });

  it("?tab=orders já abre a aba Orders; aba desconhecida cai na Overview", async () => {
    renderSeller("/seller?tab=orders");
    expect(await page().findByRole("tab", { name: "Orders" })).toHaveAttribute("aria-selected", "true");
    cleanup();
    renderSeller("/seller?tab=foo");
    expect(await page().findByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  });
});

// ---------- overview ----------

describe("overview", () => {
  it("mostra a receita formatada e a quantidade de pedidos", async () => {
    const fetchMock = renderSeller("/seller", {
      [METRICS]: () => json(200, { total_revenue_cents: 123456, low_stock_products: [] }),
      [ORDERS]: () => json(200, [sellerOrder({ id: 1 }), sellerOrder({ id: 2 }), sellerOrder({ id: 3 })]),
    });
    expect(await metric("Revenue")).toHaveTextContent("$1,234.56");
    await waitFor(async () => expect(await metric("Orders received")).toHaveTextContent(/^3$/));
    expect(callsTo(fetchMock, "GET", "/api/sellers/2/metrics")).toHaveLength(1);
  });

  it("lista os produtos com estoque baixo, com nome e estoque", async () => {
    renderSeller("/seller", {
      [METRICS]: () => json(200, {
        total_revenue_cents: 0,
        low_stock_products: [product({ id: 8, name: "Prato", stock: 4 }), product({ id: 9, name: "Copo", stock: 0 })],
      }),
    });
    const section = within(await page().findByRole("region", { name: "Low stock" }));
    const items = section.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Prato");
    expect(items[0]).toHaveTextContent("Stock: 4");
    expect(items[1]).toHaveTextContent("Copo");
    expect(items[1]).toHaveTextContent("Stock: 0");
  });

  it("sem estoque baixo: No products with low stock", async () => {
    renderSeller("/seller");
    const section = within(await page().findByRole("region", { name: "Low stock" }));
    expect(section.getByText("No products with low stock")).toBeInTheDocument();
    expect(section.queryByRole("listitem")).toBeNull();
  });

  it("erro ao carregar as métricas: Could not load your dashboard", async () => {
    renderSeller("/seller", { [METRICS]: () => json(500, { detail: "Internal error" }) });
    expect(await page().findByRole("alert")).toHaveTextContent("Could not load your dashboard");
  });
});

// ---------- pedidos ----------

describe("pedidos recebidos", () => {
  it("um <article> por pedido, com data, itens, subtotal e status", async () => {
    renderSeller("/seller?tab=orders", {
      [ORDERS]: () => json(200, [
        sellerOrder({
          items: [
            { product_id: 7, quantity: 2, unit_price_cents: 3000 },
            { product_id: 8, quantity: 1, unit_price_cents: 2000 },
          ],
          subtotal_cents: 8000,
        }),
        sellerOrder({ id: 43, status: "FAILED" }),
      ]),
    });
    const c = await card(42);
    expect(c.getByText("Placed on Nov 28, 2026")).toBeInTheDocument();
    const items = c.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Product #7");
    expect(items[0]).toHaveTextContent("Qty: 2");
    expect(items[1]).toHaveTextContent("Product #8");
    expect(c.getByText("Subtotal: $80.00")).toBeInTheDocument();
    expect(c.getByText("Preparing shipment")).toBeInTheDocument();

    const failed = await card(43);
    expect(failed.getByText("Payment declined")).toBeInTheDocument();
    expect(failed.queryByRole("button")).toBeNull();
  });

  it("sem pedidos: No orders yet", async () => {
    renderSeller("/seller?tab=orders");
    expect(await page().findByRole("heading", { name: "No orders yet" })).toBeInTheDocument();
    expect(page().queryByRole("article")).toBeNull();
  });

  it("o botão mostra a próxima etapa; entregue não tem botão", async () => {
    renderSeller("/seller?tab=orders", {
      [ORDERS]: () => json(200, [
        sellerOrder({ id: 1 }),
        sellerOrder({ id: 2, fulfillment_status: "SHIPPED" }),
        sellerOrder({ id: 3, fulfillment_status: "OUT_FOR_DELIVERY" }),
        sellerOrder({ id: 4, fulfillment_status: "DELIVERED" }),
      ]),
    });
    expect((await card(1)).getByRole("button", { name: "Mark as shipped" })).toBeInTheDocument();
    expect((await card(2)).getByRole("button", { name: "Mark as out for delivery" })).toBeInTheDocument();
    expect((await card(3)).getByRole("button", { name: "Mark as delivered" })).toBeInTheDocument();
    expect((await card(4)).queryByRole("button")).toBeNull();
  });

  it("clicar envia o próximo status e atualiza só aquele pedido", async () => {
    const fetchMock = renderSeller("/seller?tab=orders", {
      [ORDERS]: () => json(200, [sellerOrder(), sellerOrder({ id: 43 })]),
      "POST /api/sellers/2/orders/42/fulfillment": (_url, init) =>
        json(200, sellerOrder({ fulfillment_status: JSON.parse(String(init?.body)).status })),
    });
    await userEvent.click((await card(42)).getByRole("button", { name: "Mark as shipped" }));
    const c = await card(42);
    expect(await c.findByText("Shipped")).toBeInTheDocument();
    expect(c.getByRole("button", { name: "Mark as out for delivery" })).toBeInTheDocument();
    expect((await card(43)).getByRole("button", { name: "Mark as shipped" })).toBeInTheDocument();
    const [call] = callsTo(fetchMock, "POST", "/api/sellers/2/orders/42/fulfillment");
    expect(bodyOf(call)).toEqual({ status: "SHIPPED" });
  });

  it("erro 409: mostra o detail e o pedido continua como estava", async () => {
    renderSeller("/seller?tab=orders", {
      [ORDERS]: () => json(200, [sellerOrder()]),
      "POST /api/sellers/2/orders/42/fulfillment": () => json(409, { detail: "Invalid fulfillment transition" }),
    });
    await userEvent.click((await card(42)).getByRole("button", { name: "Mark as shipped" }));
    expect(await page().findByRole("alert")).toHaveTextContent("Invalid fulfillment transition");
    const c = await card(42);
    expect(c.getByText("Preparing shipment")).toBeInTheDocument();
    expect(c.getByRole("button", { name: "Mark as shipped" })).toBeEnabled();
  });
});
