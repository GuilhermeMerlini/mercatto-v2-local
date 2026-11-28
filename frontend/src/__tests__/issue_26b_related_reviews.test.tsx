import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

import App from "../App";
import { setToken } from "../api/token";
import type { Product } from "../api/types";

// ---------- helpers ----------

type Handler = (url: URL, init: RequestInit | undefined) => Response | Promise<Response>;

/** Formato de GET /api/reviews/products/:id (ReviewView no OpenAPI). */
interface ReviewData {
  id: number; product_id: number; author_id: number; author_name: string; stars: number;
  title: string; text: string | null; helpful_count: number; created_at: string;
}

const BUYER = {
  id: 1, name: "Ana Compradora", email: "ana@ex.com", role: "BUYER",
  created_at: "2026-01-01T00:00:00Z",
};

function product(overrides: Partial<Product> = {}): Product {
  return {
    id: 7, name: "Fone Bluetooth Zumbido", description: null, price_cents: 1320,
    list_price_cents: null, stock: 50, category: "Eletrônicos", image_url: "https://img.ex/fone.jpg",
    brand: "Zumbido", warranty_months: null, model_number: null, seller_id: 2,
    average_rating: 4.5, review_count: 12, created_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function review(overrides: Partial<ReviewData> = {}): ReviewData {
  return {
    id: 31, product_id: 7, author_id: 5, author_name: "Bruno Ouvinte", stars: 4,
    title: "Bom custo-benefício", text: "A bateria dura mesmo.", helpful_count: 2,
    created_at: "2026-03-15T12:00:00Z",
    ...overrides,
  };
}

function related(id: number, name: string, primary_reason: string | null) {
  return {
    product: product({ id, name, image_url: null, price_cents: 1000 + id, average_rating: 0, review_count: 0 }),
    score: 5.5,
    primary_reason,
    reasons: primary_reason ? [primary_reason, "SAME_CATEGORY"] : [],
  };
}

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

function callsTo(fetchMock: ReturnType<typeof mockApi>, method: string, path: string) {
  return fetchMock.mock.calls.filter(
    ([input, init]) => new URL(String(input)).pathname === path && (init?.method ?? "GET").toUpperCase() === method,
  );
}

function bodyOf(call: [RequestInfo | URL, RequestInit | undefined]) {
  return JSON.parse(String(call[1]?.body));
}

interface Options {
  loggedIn?: boolean;
  productData?: Partial<Product>;
  reviews?: ReviewData[];
  relatedItems?: unknown[];
  routes?: Record<string, Handler>;
}

/** Abre /products/7 com o produto, os relacionados e as avaliações do mock. */
function renderPage({ loggedIn = false, productData = {}, reviews = [], relatedItems = [], routes = {} }: Options = {}) {
  if (loggedIn) setToken("tok-avaliacoes");
  const fetchMock = mockApi({
    ...(loggedIn
      ? {
          "GET /api/users/me": () => json(200, BUYER),
          "GET /api/cart/1": () => json(200, {
            user_id: 1, items: [], saved_for_later: [], item_count: 0, total_cents: 0,
          }),
        }
      : {}),
    "GET /api/catalog/products/7": () => json(200, product(productData)),
    "GET /api/catalog/products/7/related": () => json(200, relatedItems),
    "GET /api/reviews/products/7": () => json(200, reviews),
    ...routes,
  });
  render(
    <MemoryRouter initialEntries={["/products/7"]}>
      <App />
    </MemoryRouter>,
  );
  return fetchMock;
}

const page = () => within(screen.getByRole("main"));

/** Espera o produto carregar (o <h1> com o nome). */
const loaded = () => page().findByRole("heading", { level: 1, name: "Fone Bluetooth Zumbido" });

/** As seções são <section aria-labelledby> com um <h2>: viram "region" com esse nome. */
const relatedSection = () => page().findByRole("region", { name: "Related products" });
const reviewsSection = async () => within(await page().findByRole("region", { name: "Reviews" }));

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------- relacionados ----------

describe("produtos relacionados", () => {
  it("busca os relacionados do produto com limit=6", async () => {
    const fetchMock = renderPage({ relatedItems: [related(8, "Cabo USB-C Trançado", "SAME_BRAND")] });
    await relatedSection();
    const calls = callsTo(fetchMock, "GET", "/api/catalog/products/7/related");
    expect(calls).toHaveLength(1);
    expect(new URL(String(calls[0][0])).searchParams.get("limit")).toBe("6");
  });

  it("mostra um ProductCard por produto, com link para a página dele", async () => {
    renderPage({
      relatedItems: [related(8, "Cabo USB-C Trançado", "SAME_BRAND"), related(9, "Capa de Silicone", "LOWER_PRICE")],
    });
    const section = within(await relatedSection());
    expect(section.getByRole("link", { name: "Cabo USB-C Trançado" })).toHaveAttribute("href", "/products/8");
    expect(section.getByRole("link", { name: "Capa de Silicone" })).toHaveAttribute("href", "/products/9");
    expect(section.getByText("$10.08")).toBeInTheDocument();
  });

  it("traduz o motivo principal de cada produto", async () => {
    renderPage({
      relatedItems: [
        related(8, "Produto A", "TOP_RATED_IN_CATEGORY"),
        related(9, "Produto B", "LOWER_PRICE"),
        related(10, "Produto C", "SAME_BRAND"),
        related(11, "Produto D", "SIMILAR_NAME"),
        related(12, "Produto E", "HIGHER_RATED"),
        related(13, "Produto F", "SAME_CATEGORY"),
      ],
    });
    const section = within(await relatedSection());
    for (const text of ["Top rated in category", "Lower price", "Same brand", "Similar", "Higher rated", "Same category"]) {
      expect(section.getByText(text)).toBeInTheDocument();
    }
    expect(section.queryByText("LOWER_PRICE")).toBeNull();
  });

  it("produto sem motivo principal aparece sem texto de motivo", async () => {
    renderPage({ relatedItems: [related(8, "Cabo USB-C Trançado", null)] });
    const section = within(await relatedSection());
    expect(section.getByRole("link", { name: "Cabo USB-C Trançado" })).toBeInTheDocument();
    expect(section.queryByText(/^(Top rated in category|Lower price|Same brand|Similar|Higher rated|Same category)$/))
      .toBeNull();
  });

  it("lista vazia: a seção não aparece", async () => {
    const fetchMock = renderPage({ relatedItems: [] });
    await loaded();
    await waitFor(() => expect(callsTo(fetchMock, "GET", "/api/catalog/products/7/related")).toHaveLength(1));
    await reviewsSection();
    expect(page().queryByRole("region", { name: "Related products" })).toBeNull();
    expect(page().queryByText("Related products")).toBeNull();
  });

  it("erro nos relacionados: a seção não aparece e o resto da página continua", async () => {
    renderPage({ routes: { "GET /api/catalog/products/7/related": () => json(500, { detail: "boom" }) } });
    await loaded();
    await reviewsSection();
    expect(page().queryByText("Related products")).toBeNull();
    expect(page().getByText("In stock")).toBeInTheDocument();
  });
});

// ---------- avaliações: lista ----------

describe("avaliações", () => {
  it("busca as avaliações do produto", async () => {
    const fetchMock = renderPage({ reviews: [review()] });
    await reviewsSection();
    await waitFor(() => expect(callsTo(fetchMock, "GET", "/api/reviews/products/7")).toHaveLength(1));
  });

  it("resumo com a média e o total do produto", async () => {
    renderPage({ productData: { average_rating: 4.5, review_count: 12 }, reviews: [review()] });
    const section = await reviewsSection();
    expect(await section.findByText("4.5 out of 5")).toBeInTheDocument();
    expect(section.getByText("12 reviews")).toBeInTheDocument();
  });

  it("uma avaliação no total: 1 review, no singular", async () => {
    renderPage({ productData: { average_rating: 4, review_count: 1 }, reviews: [review()] });
    const section = await reviewsSection();
    expect(await section.findByText("4.0 out of 5")).toBeInTheDocument();
    expect(section.getByText("1 review")).toBeInTheDocument();
  });

  it("cada avaliação mostra autor, estrelas, título, texto e data", async () => {
    renderPage({ reviews: [review()] });
    const section = await reviewsSection();
    const [item] = await section.findAllByRole("listitem");
    const card = within(item);
    expect(card.getByText("Bruno Ouvinte")).toBeInTheDocument();
    expect(card.getByRole("img", { name: "Rated 4.0 out of 5" })).toBeInTheDocument();
    expect(card.getByText("Bom custo-benefício")).toBeInTheDocument();
    expect(card.getByText("A bateria dura mesmo.")).toBeInTheDocument();
    expect(card.getByText(new Date("2026-03-15T12:00:00Z").toLocaleDateString("en-US"))).toBeInTheDocument();
  });

  it("mantém a ordem da API, um <li> por avaliação", async () => {
    renderPage({
      reviews: [
        review({ id: 33, title: "A mais nova" }),
        review({ id: 32, title: "A do meio" }),
        review({ id: 31, title: "A mais antiga" }),
      ],
    });
    const section = await reviewsSection();
    const items = await section.findAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items.map((li) => within(li).getByText(/^A (mais nova|do meio|mais antiga)$/).textContent))
      .toEqual(["A mais nova", "A do meio", "A mais antiga"]);
  });

  it("sem avaliações: No reviews yet", async () => {
    renderPage({ productData: { average_rating: 0, review_count: 0 }, reviews: [] });
    const section = await reviewsSection();
    expect(await section.findByText("No reviews yet")).toBeInTheDocument();
    expect(section.queryAllByRole("listitem")).toHaveLength(0);
    expect(section.queryByText("0 reviews")).toBeNull();
  });
});

// ---------- avaliações: útil ----------

describe("Helpful", () => {
  it("chama POST /api/reviews/:id/helpful e atualiza o número", async () => {
    const user = userEvent.setup();
    const fetchMock = renderPage({
      reviews: [review({ id: 31, helpful_count: 2 })],
      routes: { "POST /api/reviews/31/helpful": () => json(200, review({ id: 31, helpful_count: 3 })) },
    });
    const section = await reviewsSection();
    await user.click(await section.findByRole("button", { name: "Helpful (2)" }));
    expect(await section.findByRole("button", { name: "Helpful (3)" })).toBeInTheDocument();
    expect(callsTo(fetchMock, "POST", "/api/reviews/31/helpful")).toHaveLength(1);
  });

  it("só a avaliação clicada muda", async () => {
    const user = userEvent.setup();
    renderPage({
      reviews: [review({ id: 32, title: "Outra", helpful_count: 0 }), review({ id: 31, helpful_count: 2 })],
      routes: { "POST /api/reviews/32/helpful": () => json(200, review({ id: 32, title: "Outra", helpful_count: 1 })) },
    });
    const section = await reviewsSection();
    await user.click(await section.findByRole("button", { name: "Helpful (0)" }));
    expect(await section.findByRole("button", { name: "Helpful (1)" })).toBeInTheDocument();
    expect(section.getByRole("button", { name: "Helpful (2)" })).toBeInTheDocument();
  });
});

// ---------- avaliações: formulário ----------

describe("escrever avaliação", () => {
  it("deslogado: link Sign in to write a review, sem formulário", async () => {
    renderPage({ reviews: [review()] });
    const section = await reviewsSection();
    expect(await section.findByRole("link", { name: "Sign in to write a review" }))
      .toHaveAttribute("href", "/signin?next=/products/7");
    expect(section.queryByRole("heading", { name: "Write a review" })).toBeNull();
    expect(section.queryByRole("button", { name: "Submit review" })).toBeNull();
  });

  it("logado: formulário com nota de 1 a 5, Title, Comment e Submit review", async () => {
    renderPage({ loggedIn: true, reviews: [review()] });
    const section = await reviewsSection();
    expect(await section.findByRole("heading", { name: "Write a review" })).toBeInTheDocument();
    expect(section.getAllByRole("radio")).toHaveLength(5);
    for (const name of ["1 star", "2 stars", "3 stars", "4 stars", "5 stars"]) {
      expect(section.getByRole("radio", { name })).toBeInTheDocument();
    }
    expect(section.getByRole("textbox", { name: "Title" })).toBeInTheDocument();
    expect(section.getByRole("textbox", { name: /^Comment/ })).toBeInTheDocument();
    expect(section.getByRole("button", { name: "Submit review" })).toBeInTheDocument();
    expect(section.queryByRole("link", { name: "Sign in to write a review" })).toBeNull();
  });

  it("publicar: envia a nota, o título e o comentário; a avaliação entra no topo e a média recarrega", async () => {
    const user = userEvent.setup();
    let posted = false;
    const fetchMock = renderPage({
      loggedIn: true,
      reviews: [review({ id: 31, title: "Bom custo-benefício" })],
      routes: {
        "GET /api/catalog/products/7": () =>
          json(200, product(posted ? { average_rating: 4.6, review_count: 13 } : { average_rating: 4.5, review_count: 12 })),
        "POST /api/reviews/products/7": () => {
          posted = true;
          return json(201, review({
            id: 40, author_id: 1, author_name: "Ana Compradora", stars: 5, title: "Excelente",
            text: "Som muito limpo.", helpful_count: 0, created_at: "2026-04-02T12:00:00Z",
          }));
        },
      },
    });
    const section = await reviewsSection();
    expect(await section.findByText("12 reviews")).toBeInTheDocument();

    await user.click(section.getByRole("radio", { name: "5 stars" }));
    await user.type(section.getByRole("textbox", { name: "Title" }), "Excelente");
    await user.type(section.getByRole("textbox", { name: /^Comment/ }), "Som muito limpo.");
    await user.click(section.getByRole("button", { name: "Submit review" }));

    await waitFor(() => expect(callsTo(fetchMock, "POST", "/api/reviews/products/7")).toHaveLength(1));
    expect(bodyOf(callsTo(fetchMock, "POST", "/api/reviews/products/7")[0] as never)).toEqual({
      stars: 5, title: "Excelente", text: "Som muito limpo.",
    });

    await waitFor(() => expect(within(section.getAllByRole("listitem")[0]).getByText("Excelente")).toBeInTheDocument());
    expect(section.getAllByRole("listitem")).toHaveLength(2);
    expect(await section.findByText("13 reviews")).toBeInTheDocument();
    expect(section.getByText("4.6 out of 5")).toBeInTheDocument();
    expect(callsTo(fetchMock, "GET", "/api/catalog/products/7").length).toBeGreaterThanOrEqual(2);
  });

  it("comentário vazio vai como null (ou fica de fora)", async () => {
    const user = userEvent.setup();
    const fetchMock = renderPage({
      loggedIn: true,
      routes: {
        "POST /api/reviews/products/7": () => json(201, review({ id: 40, stars: 3, title: "Ok", text: null })),
      },
    });
    const section = await reviewsSection();
    await user.click(await section.findByRole("radio", { name: "3 stars" }));
    await user.type(section.getByRole("textbox", { name: "Title" }), "Ok");
    await user.click(section.getByRole("button", { name: "Submit review" }));

    await waitFor(() => expect(callsTo(fetchMock, "POST", "/api/reviews/products/7")).toHaveLength(1));
    const body = bodyOf(callsTo(fetchMock, "POST", "/api/reviews/products/7")[0] as never);
    expect(body.stars).toBe(3);
    expect(body.title).toBe("Ok");
    expect(body.text ?? null).toBeNull();
  });

  it("sem nota: mostra Choose a rating e não chama a API", async () => {
    const user = userEvent.setup();
    const fetchMock = renderPage({ loggedIn: true });
    const section = await reviewsSection();
    await user.type(await section.findByRole("textbox", { name: "Title" }), "Sem estrelas");
    await user.click(section.getByRole("button", { name: "Submit review" }));

    expect(await section.findByText("Choose a rating")).toBeInTheDocument();
    expect(callsTo(fetchMock, "POST", "/api/reviews/products/7")).toHaveLength(0);
  });
});
