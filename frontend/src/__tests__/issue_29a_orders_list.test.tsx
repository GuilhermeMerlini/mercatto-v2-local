import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";

import App from "../App";
import { setToken } from "../api/token";
import type { Order } from "../api/types";
import { formatDate } from "../lib/date";
import {
  fulfillmentLabel,
  orderStatusText,
  paymentLabel,
  shippingLabel,
  statusLabel,
} from "../lib/orderStatus";

// ---------- helpers ----------

type Handler = () => Response | Promise<Response>;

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
    return handler ? handler() : json(404, { detail: "Not found" });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function order(overrides: Partial<Order> = {}): Order {
  return {
    id: 42, buyer_id: 1, status: "PAID", fulfillment_status: "NOT_SHIPPED", total_cents: 5140,
    address: { full_name: "Ana Compradora", street: "123 Main St", city: "Springfield", state: "IL", zip: "62704" },
    shipping_method: "STANDARD", payment_method: "CARD",
    items: [{ id: 1, product_id: 7, seller_id: 2, quantity: 2, unit_price_cents: 2570 }],
    created_at: "2026-11-28T15:00:00Z", paid_at: "2026-11-28T15:00:01Z", shipped_at: null,
    out_for_delivery_at: null, delivered_at: null, estimated_delivery_date: "2026-12-03",
    ...overrides,
  };
}

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname + location.search}</div>;
}

function renderOrders(routes: Record<string, Handler>, { loggedIn = true } = {}) {
  if (loggedIn) setToken("tok-pedidos");
  const fetchMock = mockApi({
    ...(loggedIn ? { "GET /api/users/me": () => json(200, BUYER) } : {}),
    ...routes,
  });
  render(
    <MemoryRouter initialEntries={["/orders"]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
  return fetchMock;
}

const page = () => within(screen.getByRole("main"));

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

// ---------- lib ----------

describe("orderStatus", () => {
  it("statusLabel traduz o status do pagamento", () => {
    expect(statusLabel("PENDING")).toBe("Processing");
    expect(statusLabel("PROCESSING")).toBe("Processing");
    expect(statusLabel("PAID")).toBe("Paid");
    expect(statusLabel("FAILED")).toBe("Payment declined");
    expect(statusLabel("CANCELLED")).toBe("Cancelled");
  });

  it("fulfillmentLabel traduz o status da entrega", () => {
    expect(fulfillmentLabel("NOT_SHIPPED")).toBe("Preparing shipment");
    expect(fulfillmentLabel("SHIPPED")).toBe("Shipped");
    expect(fulfillmentLabel("OUT_FOR_DELIVERY")).toBe("Out for delivery");
    expect(fulfillmentLabel("DELIVERED")).toBe("Delivered");
  });

  it("orderStatusText: pago mostra a entrega; senão, o pagamento", () => {
    expect(orderStatusText({ status: "PAID", fulfillment_status: "SHIPPED" })).toBe("Shipped");
    expect(orderStatusText({ status: "FAILED", fulfillment_status: "NOT_SHIPPED" })).toBe("Payment declined");
    expect(orderStatusText({ status: "CANCELLED", fulfillment_status: "NOT_SHIPPED" })).toBe("Cancelled");
    expect(orderStatusText({ status: "PENDING", fulfillment_status: "NOT_SHIPPED" })).toBe("Processing");
  });

  it("shippingLabel e paymentLabel", () => {
    expect(["STANDARD", "EXPRESS", "PICKUP"].map((m) => shippingLabel(m as Order["shipping_method"])))
      .toEqual(["Standard", "Express", "Store pickup"]);
    expect(["CARD", "STORE", "GIFT"].map((m) => paymentLabel(m as Order["payment_method"])))
      .toEqual(["Card", "Store credit", "Gift card"]);
  });
});

describe("formatDate", () => {
  it("data sem hora: o próprio dia", () => {
    expect(formatDate("2026-12-03")).toBe("Dec 3, 2026");
  });

  it("data com hora: o dia em São Paulo", () => {
    expect(formatDate("2026-11-28T15:00:00Z")).toBe("Nov 28, 2026");
    expect(formatDate("2026-11-29T01:30:00Z")).toBe("Nov 28, 2026");
  });
});

// ---------- página /orders ----------

describe("meus pedidos", () => {
  it("deslogado: vai para /signin?next=/orders", async () => {
    renderOrders({}, { loggedIn: false });
    await waitFor(() => expect(screen.getByTestId("location").textContent).toBe("/signin?next=%2Forders"));
  });

  it("mostra o título e chama GET /api/orders", async () => {
    const fetchMock = renderOrders({ "GET /api/orders": () => json(200, [order()]) });
    expect(await page().findByRole("heading", { level: 1, name: "My orders" })).toBeInTheDocument();
    await card(42);
    expect(fetchMock.mock.calls.some(([u]) => new URL(String(u)).pathname === "/api/orders")).toBe(true);
  });

  it("card pago: número, data, total, entrega, previsão e link para os detalhes", async () => {
    renderOrders({ "GET /api/orders": () => json(200, [order()]) });
    const c = await card(42);
    expect(c.getByText("Placed on Nov 28, 2026")).toBeInTheDocument();
    expect(c.getByText("$51.40")).toBeInTheDocument();
    expect(c.getByText("Preparing shipment")).toBeInTheDocument();
    expect(c.getByText("Estimated delivery: Dec 3, 2026")).toBeInTheDocument();
    const link = c.getByRole("link", { name: "View details" });
    expect(new URL(link.getAttribute("href") ?? "", "http://app").pathname).toBe("/orders/42");
  });

  it("cada card mostra o próprio status; previsão só em pedido pago e não entregue", async () => {
    renderOrders({
      "GET /api/orders": () => json(200, [
        order({ id: 1, fulfillment_status: "DELIVERED", delivered_at: "2026-12-02T12:00:00Z" }),
        order({ id: 2, status: "FAILED", paid_at: null }),
        order({ id: 3, status: "CANCELLED" }),
        order({ id: 4, status: "PROCESSING", paid_at: null }),
        order({ id: 5, fulfillment_status: "OUT_FOR_DELIVERY" }),
      ]),
    });
    const expected: Array<[number, string, boolean]> = [
      [1, "Delivered", false], [2, "Payment declined", false], [3, "Cancelled", false],
      [4, "Processing", false], [5, "Out for delivery", true],
    ];
    for (const [id, text, estimate] of expected) {
      const c = await card(id);
      expect(c.getByText(text)).toBeInTheDocument();
      expect(c.queryByText(/^Estimated delivery:/) !== null).toBe(estimate);
    }
  });

  it("sem previsão (estimated_delivery_date null), não mostra a linha", async () => {
    renderOrders({ "GET /api/orders": () => json(200, [order({ estimated_delivery_date: null })]) });
    const c = await card(42);
    expect(c.queryByText(/^Estimated delivery:/)).toBeNull();
  });

  it("mantém a ordem da API, um <article> por pedido", async () => {
    renderOrders({ "GET /api/orders": () => json(200, [order({ id: 43 }), order({ id: 42 })]) });
    await card(42);
    const titles = page().getAllByRole("article").map((a) => within(a).getByRole("heading").textContent);
    expect(titles).toEqual(["Order #43", "Order #42"]);
  });

  it("sem pedidos: You have no orders yet com o link Start shopping", async () => {
    renderOrders({ "GET /api/orders": () => json(200, []) });
    expect(await page().findByRole("heading", { name: "You have no orders yet" })).toBeInTheDocument();
    const link = page().getByRole("link", { name: "Start shopping" });
    expect(new URL(link.getAttribute("href") ?? "", "http://app").pathname).toBe("/");
    expect(page().queryByRole("article")).toBeNull();
  });

  it("erro ao carregar: Could not load your orders, sem deslogar", async () => {
    renderOrders({ "GET /api/orders": () => json(500, { detail: "Internal error" }) });
    expect(await page().findByRole("alert")).toHaveTextContent("Could not load your orders");
    expect(within(screen.getByRole("banner")).getByText("Ana Compradora")).toBeInTheDocument();
  });

  it("enquanto carrega, mostra o Spinner", async () => {
    renderOrders({ "GET /api/orders": () => new Promise<Response>(() => {}) });
    expect(await page().findByRole("status", { name: "Loading" })).toBeInTheDocument();
  });
});
