import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { api } from "../api/client";
import type { Order } from "../api/types";
import { Card, EmptyState, ErrorMessage, Price, Spinner } from "../components/ui";
import { formatDate } from "../lib/date";
import { orderStatusText } from "../lib/orderStatus";
import "./Orders.css";

/** Previsão de entrega só faz sentido para pedido pago que ainda não chegou. */
function showEstimate(order: Order): boolean {
  return order.status === "PAID" && order.fulfillment_status !== "DELIVERED" && order.estimated_delivery_date !== null;
}

function OrderCard({ order }: { order: Order }) {
  return (
    <Card as="article" className="orders-card">
      <h2 className="orders-card__title">Order #{order.id}</h2>
      <p className="orders-card__date">Placed on {formatDate(order.created_at)}</p>
      <Price cents={order.total_cents} />
      <p className="orders-card__status">{orderStatusText(order)}</p>
      {showEstimate(order) && (
        <p className="orders-card__estimate">Estimated delivery: {formatDate(order.estimated_delivery_date!)}</p>
      )}
      <Link to={`/orders/${order.id}`} className="orders-card__link">
        View details
      </Link>
    </Card>
  );
}

export default function Orders() {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    api<Order[]>("/api/orders")
      .then(setOrders)
      .catch(() => setFailed(true));
  }, []);

  let content;
  if (failed) {
    content = <ErrorMessage>Could not load your orders</ErrorMessage>;
  } else if (orders === null) {
    content = <Spinner />;
  } else if (orders.length === 0) {
    content = (
      <EmptyState title="You have no orders yet">
        <Link to="/" className="orders-page__shop">
          Start shopping
        </Link>
      </EmptyState>
    );
  } else {
    content = (
      <div className="orders-list">
        {orders.map((order) => (
          <OrderCard key={order.id} order={order} />
        ))}
      </div>
    );
  }

  return (
    <div className="orders-page">
      <h1>My orders</h1>
      {content}
    </div>
  );
}
