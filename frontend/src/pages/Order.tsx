import { FormEvent, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";

import { api, ApiError } from "../api/client";
import type { Address, Order as OrderData, Product } from "../api/types";
import { useCart } from "../cart/CartContext";
import { AddressFields, validateAddress, type AddressErrors } from "../components/orders/AddressFields";
import { Button, EmptyState, ErrorMessage, Price, Spinner } from "../components/ui";
import { formatDate } from "../lib/date";
import { fulfillmentLabel, orderStatusText, paymentLabel, shippingLabel } from "../lib/orderStatus";
import "./Order.css";

type OrderItem = OrderData["items"][number];
type PaymentMethod = OrderData["payment_method"];

const PAYMENT_METHODS: PaymentMethod[] = ["CARD", "STORE", "GIFT"];

const STEPS: Array<{ status: OrderData["fulfillment_status"]; date: (o: OrderData) => string | null }> = [
  { status: "NOT_SHIPPED", date: (o) => o.paid_at },
  { status: "SHIPPED", date: (o) => o.shipped_at },
  { status: "OUT_FOR_DELIVERY", date: (o) => o.out_for_delivery_at },
  { status: "DELIVERED", date: (o) => o.delivered_at },
];

function ItemRow({ item, product }: { item: OrderItem; product: Product | null | undefined }) {
  return (
    <li className="order-item">
      {product?.image_url && <img src={product.image_url} alt={product.name} className="order-product-image" />}
      <div className="order-product-info">
        {product ? (
          <Link to={`/products/${product.id}`} className="order-product-link">
            {product.name}
          </Link>
        ) : (
          // undefined: ainda carregando; null: o produto não existe mais.
          product === null && <span className="order-product-unavailable">Product unavailable</span>
        )}
        <span className="order-quantity">Qty: {item.quantity}</span>
        <Price cents={item.unit_price_cents * item.quantity} />
      </div>
    </li>
  );
}

function Timeline({ order }: { order: OrderData }) {
  const current = STEPS.findIndex((s) => s.status === order.fulfillment_status);
  return (
    <ol aria-label="Delivery progress" className="order-timeline">
      {STEPS.map((step, index) => {
        const date = index <= current ? step.date(order) : null;
        return (
          <li
            key={step.status}
            className="order-timeline-step"
            aria-current={index === current ? "step" : undefined}
          >
            <span className="order-timeline-label">{fulfillmentLabel(step.status)}</span>
            {date && <span className="order-timeline-date">{formatDate(date)}</span>}
          </li>
        );
      })}
    </ol>
  );
}

export default function Order() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const { cart, removeItem } = useCart();
  const [order, setOrder] = useState<OrderData | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [products, setProducts] = useState<Record<number, Product | null>>({});
  const [addressForm, setAddressForm] = useState<Address | null>(null);
  const [addressErrors, setAddressErrors] = useState<AddressErrors>({});
  const [savingAddress, setSavingAddress] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CARD");
  const [retrying, setRetrying] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const data = await api<OrderData>(`/api/orders/${id}`);
        if (!active) return;
        setOrder(data);
        setPaymentMethod(data.payment_method);
        setDeclined(searchParams.get("placed") === "1" && data.status === "FAILED");
        // Um produto apagado vira null, sem derrubar os outros.
        const found = await Promise.all(
          data.items.map((item) => api<Product>(`/api/catalog/products/${item.product_id}`).catch(() => null)),
        );
        if (active) setProducts(Object.fromEntries(data.items.map((item, i) => [item.product_id, found[i]])));
      } catch {
        if (active) setNotFound(true);
      }
    };
    load();
    return () => {
      active = false;
    };
    // Só recarrega ao trocar de pedido; o ?placed=1 vale para a primeira carga.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (notFound) {
    return (
      <div className="order-page">
        <EmptyState title="Order not found">
          <Link to="/orders" className="order-back-link">
            View your orders
          </Link>
        </EmptyState>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="order-page">
        <Spinner />
      </div>
    );
  }

  const placed = searchParams.get("placed") === "1";
  const canChangeAddress = order.fulfillment_status === "NOT_SHIPPED" && order.status !== "CANCELLED";

  const handleSaveAddress = async (e: FormEvent) => {
    e.preventDefault();
    if (!addressForm) return;
    const errors = validateAddress(addressForm);
    setAddressErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setError(null);
    setSavingAddress(true);
    try {
      setOrder(await api<OrderData>(`/api/orders/${order.id}/address`, { method: "PATCH", body: addressForm }));
      setAddressForm(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Could not update the address");
    } finally {
      setSavingAddress(false);
    }
  };

  const handleRetryPayment = async () => {
    setError(null);
    setDeclined(false);
    setRetrying(true);
    try {
      const updated = await api<OrderData>(`/api/orders/${order.id}/payment`, {
        method: "POST",
        body: { payment_method: paymentMethod },
      });
      setOrder(updated);
      if (updated.status === "PAID") {
        // Tira do carrinho só o que foi comprado e ainda está lá.
        const inCart = new Set((cart?.items ?? []).map((item) => item.product_id));
        for (const item of updated.items) {
          if (inCart.has(item.product_id)) await removeItem(item.product_id);
        }
      } else if (updated.status === "FAILED") {
        setDeclined(true);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Could not retry the payment");
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="order-page">
      <h1 className="order-title">Order #{order.id}</h1>

      {placed && order.status === "PAID" && (
        <div role="status" className="order-confirmation">
          Order placed!
        </div>
      )}
      {declined && <ErrorMessage>Payment declined</ErrorMessage>}
      {error && <ErrorMessage>{error}</ErrorMessage>}

      <p className="order-status">{orderStatusText(order)}</p>

      <ul className="order-items">
        {order.items.map((item) => (
          <ItemRow key={item.id} item={item} product={products[item.product_id]} />
        ))}
      </ul>

      <dl className="order-summary">
        <dt>Total</dt>
        <dd className="order-total">
          <Price cents={order.total_cents} />
        </dd>
        <dt>Shipping address</dt>
        <dd className="order-address">
          <span>{order.address.full_name}</span>
          <span>{order.address.street}</span>
          <span>
            {order.address.city}, {order.address.state} {order.address.zip}
          </span>
        </dd>
        <dt>Delivery</dt>
        <dd>{shippingLabel(order.shipping_method)}</dd>
        <dt>Payment</dt>
        <dd>{paymentLabel(order.payment_method)}</dd>
      </dl>

      {order.status === "PAID" && <Timeline order={order} />}

      {canChangeAddress && !addressForm && (
        <Button variant="secondary" className="order-change-address" onClick={() => setAddressForm(order.address)}>
          Change address
        </Button>
      )}

      {addressForm && (
        <form onSubmit={handleSaveAddress} noValidate className="order-address-form">
          <AddressFields value={addressForm} onChange={setAddressForm} errors={addressErrors} />
          <div className="order-address-form-actions">
            <Button type="submit" loading={savingAddress}>
              Save address
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setAddressForm(null);
                setAddressErrors({});
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}

      {order.status === "FAILED" && (
        <fieldset className="order-payment-methods">
          <legend className="order-payment-methods-legend">Payment method</legend>
          {PAYMENT_METHODS.map((method) => (
            <label key={method} className="order-radio-label">
              <input
                type="radio"
                name="payment_method"
                value={method}
                checked={paymentMethod === method}
                onChange={() => setPaymentMethod(method)}
              />
              {paymentLabel(method)}
            </label>
          ))}
          <Button loading={retrying} className="order-retry-button" onClick={handleRetryPayment}>
            Retry payment
          </Button>
        </fieldset>
      )}
    </div>
  );
}
