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

async function row(name: string) {
  return within(await page().findByRole("row", { name: new RegExp(name) }));
}

beforeEach(() => localStorage.clear());

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});


// ---------- produtos: tabela ----------

describe("produtos: tabela", () => {
  it("chama GET /products?page=1&page_size=10 e mostra uma linha por produto", async () => {
    const fetchMock = renderSeller("/seller?tab=products", {
      [PRODUCTS]: () => json(200, productPage([product(), product({ id: 8, name: "Prato", price_cents: 2000, stock: 4, average_rating: 0 })])),
    });
    const r = await row("Caneca");
    expect(r.getByText("$30.00")).toBeInTheDocument();
    expect(r.getByText("20")).toBeInTheDocument();
    expect(r.getByText("4.5")).toBeInTheDocument();
    expect(r.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(r.getByRole("button", { name: "Delete" })).toBeInTheDocument();
    const prato = await row("Prato");
    expect(prato.getByText("0.0")).toBeInTheDocument();

    const headers = page().getAllByRole("columnheader").map((h) => h.textContent);
    expect(headers).toEqual(["Product", "Price", "Stock", "Rating", "Actions"]);
    const [call] = callsTo(fetchMock, "GET", "/api/sellers/2/products");
    const url = new URL(String(call[0]));
    expect(url.searchParams.get("page")).toBe("1");
    expect(url.searchParams.get("page_size")).toBe("10");
  });

  it("paginação: Next pede a página 2", async () => {
    const fetchMock = renderSeller("/seller?tab=products", {
      [PRODUCTS]: (url) => {
        const n = Number(url.searchParams.get("page"));
        return json(200, productPage([product({ id: n, name: `Produto ${n}` })], { total: 15, page: n }));
      },
    });
    await row("Produto 1");
    await userEvent.click(page().getByRole("button", { name: "Next" }));
    await row("Produto 2");
    const last = callsTo(fetchMock, "GET", "/api/sellers/2/products").at(-1)!;
    expect(new URL(String(last[0])).searchParams.get("page")).toBe("2");
  });

  it("sem produtos: You have no products yet e o botão New product", async () => {
    renderSeller("/seller?tab=products");
    expect(await page().findByRole("heading", { name: "You have no products yet" })).toBeInTheDocument();
    expect(page().getByRole("button", { name: "New product" })).toBeInTheDocument();
    expect(page().queryByRole("table")).toBeNull();
  });
});

// ---------- produtos: formulário ----------

describe("produtos: criar e editar", () => {
  async function fill(label: string, value: string) {
    const field = page().getByLabelText(label);
    await userEvent.clear(field);
    if (value) await userEvent.type(field, value);
  }

  it("New product: envia POST com os valores convertidos e volta para a tabela atualizada", async () => {
    let items = [product()];
    const fetchMock = renderSeller("/seller?tab=products", {
      [PRODUCTS]: () => json(200, productPage(items)),
      "POST /api/catalog/products": (_url, init) => {
        const created = product({ ...JSON.parse(String(init?.body)), id: 50 });
        items = [...items, created];
        return json(201, created);
      },
    });
    await row("Caneca");
    await userEvent.click(page().getByRole("button", { name: "New product" }));
    expect(await page().findByRole("heading", { name: "New product" })).toBeInTheDocument();

    await fill("Name", "Chaleira");
    await fill("Description", "Chaleira elétrica");
    await fill("Price", "19.90");
    await fill("Stock", "5");
    await fill("Category", "Cozinha");
    await fill("Brand", "Lar");
    await userEvent.click(page().getByRole("button", { name: "Save product" }));

    await row("Chaleira");
    expect(page().queryByRole("button", { name: "Save product" })).toBeNull();
    const [call] = callsTo(fetchMock, "POST", "/api/catalog/products");
    expect(bodyOf(call)).toEqual({
      name: "Chaleira", description: "Chaleira elétrica", price_cents: 1990, list_price_cents: null,
      stock: 5, category: "Cozinha", image_url: null, brand: "Lar", model_number: null, warranty_months: null,
    });
  });

  it("o formulário tem todos os campos e Cancel volta sem chamar a API", async () => {
    const fetchMock = renderSeller("/seller?tab=products", {
      [PRODUCTS]: () => json(200, productPage([product()])),
    });
    await row("Caneca");
    await userEvent.click(page().getByRole("button", { name: "New product" }));
    for (const label of ["Name", "Description", "Price", "List price", "Stock", "Category", "Image URL",
      "Brand", "Model", "Warranty (months)"]) {
      expect(page().getByLabelText(label)).toHaveValue("");
    }
    await userEvent.click(page().getByRole("button", { name: "Cancel" }));
    await row("Caneca");
    expect(page().queryByLabelText("Name")).toBeNull();
    expect(callsTo(fetchMock, "POST", "/api/catalog/products")).toHaveLength(0);
  });

  it("Edit: abre preenchido e envia PUT com todos os campos", async () => {
    let items = [product()];
    const fetchMock = renderSeller("/seller?tab=products", {
      [PRODUCTS]: () => json(200, productPage(items)),
      "PUT /api/catalog/products/7": (_url, init) => {
        const updated = product(JSON.parse(String(init?.body)));
        items = [updated];
        return json(200, updated);
      },
    });
    await userEvent.click((await row("Caneca")).getByRole("button", { name: "Edit" }));
    expect(await page().findByRole("heading", { name: "Edit product" })).toBeInTheDocument();
    expect(page().getByLabelText("Name")).toHaveValue("Caneca");
    expect(page().getByLabelText("Description")).toHaveValue("Caneca de cerâmica");
    expect(page().getByLabelText("Price")).toHaveValue("30.00");
    expect(page().getByLabelText("List price")).toHaveValue("40.00");
    expect(page().getByLabelText("Stock")).toHaveValue("20");
    expect(page().getByLabelText("Category")).toHaveValue("Cozinha");
    expect(page().getByLabelText("Image URL")).toHaveValue("https://img.ex/caneca.png");
    expect(page().getByLabelText("Brand")).toHaveValue("Lar");
    expect(page().getByLabelText("Model")).toHaveValue("CN-1");
    expect(page().getByLabelText("Warranty (months)")).toHaveValue("12");

    await fill("Name", "Caneca grande");
    await fill("List price", "");
    await fill("Warranty (months)", "24");
    await userEvent.click(page().getByRole("button", { name: "Save product" }));

    await row("Caneca grande");
    const [call] = callsTo(fetchMock, "PUT", "/api/catalog/products/7");
    expect(bodyOf(call)).toEqual({
      name: "Caneca grande", description: "Caneca de cerâmica", price_cents: 3000, list_price_cents: null,
      stock: 20, category: "Cozinha", image_url: "https://img.ex/caneca.png", brand: "Lar",
      model_number: "CN-1", warranty_months: 24,
    });
  });

  it("erro 400 da API: mostra o detail e mantém o formulário com o que foi digitado", async () => {
    renderSeller("/seller?tab=products", {
      "POST /api/catalog/products": () => json(400, { detail: "List price must be greater than price" }),
    });
    await userEvent.click(await page().findByRole("button", { name: "New product" }));
    await fill("Name", "Chaleira");
    await fill("Price", "50");
    await fill("List price", "10");
    await fill("Stock", "1");
    await fill("Category", "Cozinha");
    await userEvent.click(page().getByRole("button", { name: "Save product" }));
    expect(await page().findByRole("alert")).toHaveTextContent("List price must be greater than price");
    expect(page().getByLabelText("Name")).toHaveValue("Chaleira");
    expect(page().getByRole("button", { name: "Save product" })).toBeEnabled();
  });

  it("erro 422 da API: mostra as mensagens de validação", async () => {
    renderSeller("/seller?tab=products", {
      "POST /api/catalog/products": () => json(422, { detail: [{ msg: "Field required" }] }),
    });
    await userEvent.click(await page().findByRole("button", { name: "New product" }));
    await userEvent.click(page().getByRole("button", { name: "Save product" }));
    expect(await page().findByRole("alert")).toHaveTextContent("Field required");
    expect(page().getByLabelText("Name")).toBeInTheDocument();
  });
});

// ---------- produtos: excluir ----------

describe("produtos: excluir", () => {
  function routes() {
    return {
      [PRODUCTS]: () => json(200, productPage([product(), product({ id: 8, name: "Prato" })])),
      "DELETE /api/catalog/products/7": () => new Response(null, { status: 204 }),
    };
  }

  it("pede confirmação; Delete chama a API e remove a linha", async () => {
    const fetchMock = renderSeller("/seller?tab=products", routes());
    await userEvent.click((await row("Caneca")).getByRole("button", { name: "Delete" }));
    const dialog = within(await page().findByRole("alertdialog"));
    expect(dialog.getByText("Delete Caneca?")).toBeInTheDocument();
    expect(callsTo(fetchMock, "DELETE", "/api/catalog/products/7")).toHaveLength(0);
    await userEvent.click(dialog.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(page().queryByRole("row", { name: /Caneca/ })).toBeNull());
    expect(callsTo(fetchMock, "DELETE", "/api/catalog/products/7")).toHaveLength(1);
    expect(page().queryByRole("alertdialog")).toBeNull();
    await row("Prato");
  });

  it("Cancel fecha a confirmação sem apagar", async () => {
    const fetchMock = renderSeller("/seller?tab=products", routes());
    await userEvent.click((await row("Caneca")).getByRole("button", { name: "Delete" }));
    const dialog = within(await page().findByRole("alertdialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(page().queryByRole("alertdialog")).toBeNull();
    await row("Caneca");
    expect(callsTo(fetchMock, "DELETE", "/api/catalog/products/7")).toHaveLength(0);
  });
});
