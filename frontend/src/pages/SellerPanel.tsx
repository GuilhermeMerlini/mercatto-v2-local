import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { Button, Card, EmptyState, ErrorMessage, Spinner } from "../components/ui";
import { formatCents } from "../lib/money";
import { formatDate } from "../lib/date";
import { orderStatusText } from "../lib/orderStatus";
import { api, ApiError } from "../api/client";
import { SellerProducts } from "../components/seller/SellerProducts";
import type { SellerMetrics, SellerOrder, Order } from "../api/types";
import "./SellerPanel.css";

function statusClass(order: { status: string; fulfillment_status: string }): string {
  if (order.fulfillment_status === "DELIVERED") return "seller-status--success";
  if (order.status === "FAILED" || order.status === "CANCELLED") return "seller-status--error";
  return "seller-status--info";
}

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "products", label: "Products" },
  { key: "orders", label: "Orders" },
] as const;

type Tab = (typeof TABS)[number]["key"];

/** A próxima etapa da entrega: o texto do botão e o status enviado. */
const NEXT_STEP: Partial<Record<string, { label: string; status: string }>> = {
  NOT_SHIPPED: { label: "Mark as shipped", status: "SHIPPED" },
  SHIPPED: { label: "Mark as out for delivery", status: "OUT_FOR_DELIVERY" },
  OUT_FOR_DELIVERY: { label: "Mark as delivered", status: "DELIVERED" },
};

function Overview({ sellerId }: { sellerId: number }) {
  const [metrics, setMetrics] = useState<SellerMetrics | null>(null);
  const [orderCount, setOrderCount] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    Promise.all([
      api<SellerMetrics>(`/api/sellers/${sellerId}/metrics`),
      api<SellerOrder[]>(`/api/sellers/${sellerId}/orders`),
    ])
      .then(([metricsData, ordersData]) => {
        setMetrics(metricsData);
        setOrderCount(ordersData.length);
      })
      .catch(() => setFailed(true));
  }, [sellerId]);

  if (failed) return <ErrorMessage>Could not load your dashboard</ErrorMessage>;
  if (!metrics || orderCount === null) return <Spinner />;

  return (
    <div>
      <dl className="seller-metrics">
        <div>
          <dt>Revenue</dt>
          <dd>{formatCents(metrics.total_revenue_cents)}</dd>
        </div>
        <div>
          <dt>Orders received</dt>
          <dd>{orderCount}</dd>
        </div>
      </dl>
      <section aria-labelledby="seller-low-stock-heading">
        <h2 id="seller-low-stock-heading">Low stock</h2>
        {metrics.low_stock_products.length > 0 ? (
          <ul className="seller-low-stock-list">
            {metrics.low_stock_products.map((product) => (
              <li key={product.id} className="seller-low-stock-item">
                {product.image_url && (
                  <img
                    src={product.image_url}
                    alt=""
                    className="seller-low-stock-item__image"
                  />
                )}
                <Link to={`/products/${product.id}`} className="seller-low-stock-item__name" title={product.name}>
                  {product.name}
                </Link>
                <span className="seller-low-stock-item__stock">Stock: {product.stock}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p>No products with low stock</p>
        )}
      </section>
    </div>
  );
}

function Orders({ sellerId }: { sellerId: number }) {
  const [orders, setOrders] = useState<SellerOrder[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<SellerOrder[]>(`/api/sellers/${sellerId}/orders`)
      .then(setOrders)
      .catch(() => setLoadFailed(true));
  }, [sellerId]);

  const advance = async (orderId: number, status: string) => {
    setError(null);
    try {
      const updated = await api<SellerOrder>(`/api/sellers/${sellerId}/orders/${orderId}/fulfillment`, {
        method: "POST",
        body: { status },
      });
      setOrders((current) => current && current.map((order) => (order.id === orderId ? updated : order)));
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Could not update the order");
    }
  };

  if (loadFailed) return <ErrorMessage>Could not load your orders</ErrorMessage>;
  if (!orders) return <Spinner />;
  if (orders.length === 0) return <EmptyState title="No orders yet" />;

  return (
    <div className="seller-orders-list">
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {orders.map((order) => {
        const next = order.status === "PAID" ? NEXT_STEP[order.fulfillment_status] : undefined;
        return (
          <Card key={order.id} as="article">
            <h2>Order #{order.id}</h2>
            <p>Placed on {formatDate(order.created_at)}</p>
            <ul>
              {order.items.map((item) => (
                <li key={item.product_id}>
                  Product #{item.product_id} - Qty: {item.quantity}
                </li>
              ))}
            </ul>
            <p>Subtotal: {formatCents(order.subtotal_cents)}</p>
            <p>
              <span className={`seller-status ${statusClass(order)}`}>
                {orderStatusText(order as Pick<Order, "status" | "fulfillment_status">)}
              </span>
            </p>
            {next && (
              <Button variant="primary" onClick={() => advance(order.id, next.status)}>
                {next.label}
              </Button>
            )}
          </Card>
        );
      })}
    </div>
  );
}

export default function SellerPanel() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const sellerId = user!.id;

  // A aba vem direto da URL; sem ?tab (ou com um valor desconhecido) é a Overview, sem mexer na URL.
  const requested = searchParams.get("tab");
  const activeTab: Tab = TABS.find((tab) => tab.key === requested)?.key ?? "overview";

  return (
    <div className="seller-panel">
      <h1>Seller dashboard</h1>
      <div role="tablist" className="seller-tabs">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            role="tab"
            id={`seller-tab-${tab.key}`}
            aria-selected={activeTab === tab.key}
            onClick={() => setSearchParams({ tab: tab.key })}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-labelledby={`seller-tab-${activeTab}`} className="seller-tabpanel">
        {activeTab === "overview" && <Overview sellerId={sellerId} />}
        {activeTab === "products" && <SellerProducts sellerId={sellerId} />}
        {activeTab === "orders" && <Orders sellerId={sellerId} />}
      </div>
    </div>
  );
}
