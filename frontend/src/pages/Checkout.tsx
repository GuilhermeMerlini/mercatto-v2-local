import { FormEvent, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { Address, Order } from "../api/types";
import { useCart } from "../cart/CartContext";
import {
  AddressFields,
  EMPTY_ADDRESS,
  validateAddress,
  type AddressErrors,
} from "../components/orders/AddressFields";
import { Button, ErrorMessage, Price, Spinner } from "../components/ui";
import "./Checkout.css";

type ShippingMethod = Order["shipping_method"];
type PaymentMethod = Order["payment_method"];

const SHIPPING_OPTIONS: Array<[ShippingMethod, string]> = [
  ["STANDARD", "Standard (5 business days)"],
  ["EXPRESS", "Express (1 business day)"],
  ["PICKUP", "Store pickup"],
];

const PAYMENT_OPTIONS: Array<[PaymentMethod, string]> = [
  ["CARD", "Card"],
  ["STORE", "Store credit"],
  ["GIFT", "Gift card"],
];

interface RadioGroupProps<T extends string> {
  legend: string;
  name: string;
  options: Array<[T, string]>;
  value: T;
  onChange: (value: T) => void;
}

function RadioGroup<T extends string>({ legend, name, options, value, onChange }: RadioGroupProps<T>) {
  return (
    <fieldset className="checkout-section">
      <legend className="checkout-section__title">{legend}</legend>
      {options.map(([optionValue, label]) => (
        <label key={optionValue} className="checkout-radio">
          <input
            type="radio"
            name={name}
            value={optionValue}
            checked={value === optionValue}
            onChange={() => onChange(optionValue)}
          />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

export default function Checkout() {
  const navigate = useNavigate();
  const { cart, loading, removeItem } = useCart();
  const [address, setAddress] = useState<Address>(EMPTY_ADDRESS);
  const [shippingMethod, setShippingMethod] = useState<ShippingMethod>("STANDARD");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CARD");
  const [errors, setErrors] = useState<AddressErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  // Depois do pedido o carrinho esvazia; isso não pode mandar para /cart.
  const orderPlaced = useRef(false);
  // Uma chave por visita: um clique duplo ou uma nova tentativa não criam dois pedidos.
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  const items = cart?.items ?? [];
  const emptyCart = !loading && cart !== null && items.length === 0;

  useEffect(() => {
    if (emptyCart && !orderPlaced.current) {
      navigate("/cart", { replace: true });
    }
  }, [emptyCart, navigate]);

  if (loading || !cart) {
    return (
      <div className="checkout-page">
        <Spinner />
      </div>
    );
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const addressErrors = validateAddress(address);
    setErrors(addressErrors);
    if (Object.keys(addressErrors).length > 0) return;

    setApiError(null);
    setSubmitting(true);
    try {
      const order = await api<Order>("/api/orders/checkout", {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: {
          items: items.map((i) => ({ product_id: i.product_id, quantity: i.quantity })),
          address,
          shipping_method: shippingMethod,
          payment_method: paymentMethod,
        },
      });
      orderPlaced.current = true;
      if (order.status === "PAID") {
        // Só os itens comprados: os salvos para depois continuam no carrinho.
        for (const item of items) {
          await removeItem(item.product_id);
        }
      }
      navigate(`/orders/${order.id}?placed=1`);
    } catch (err) {
      setApiError(err instanceof ApiError ? err.detail : "Could not place the order");
      setSubmitting(false);
    }
  };

  return (
    <div className="checkout-page">
      <h1>Checkout</h1>
      <form className="checkout-form" onSubmit={handleSubmit} noValidate>
        <div className="checkout-form__steps">
          <fieldset className="checkout-section">
            <legend className="checkout-section__title">Shipping address</legend>
            <AddressFields value={address} onChange={setAddress} errors={errors} />
          </fieldset>
          <RadioGroup
            legend="Delivery"
            name="shipping_method"
            options={SHIPPING_OPTIONS}
            value={shippingMethod}
            onChange={setShippingMethod}
          />
          <RadioGroup
            legend="Payment"
            name="payment_method"
            options={PAYMENT_OPTIONS}
            value={paymentMethod}
            onChange={setPaymentMethod}
          />
        </div>

        <section className="checkout-summary" aria-labelledby="checkout-summary-title">
          <h2 id="checkout-summary-title" className="checkout-section__title">
            Order summary
          </h2>
          <ul className="checkout-summary__items">
            {items.map((item) => (
              <li key={item.product_id} className="checkout-summary__item">
                <span className="checkout-summary__name">{item.product_name}</span>
                <span className="checkout-summary__qty">Qty: {item.quantity}</span>
                <Price cents={item.line_total_cents} />
              </li>
            ))}
          </ul>
          <div className="checkout-summary__total">
            <span>Total</span>
            <Price cents={cart.total_cents} />
          </div>
          {apiError && <ErrorMessage>{apiError}</ErrorMessage>}
          <Button type="submit" loading={submitting}>
            Place order
          </Button>
        </section>
      </form>
    </div>
  );
}
