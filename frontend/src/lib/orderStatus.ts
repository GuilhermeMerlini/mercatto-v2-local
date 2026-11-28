import type { Order } from "../api/types";

export function statusLabel(status: Order["status"]): string {
  switch (status) {
    case "PENDING":
    case "PROCESSING":
      return "Processing";
    case "PAID":
      return "Paid";
    case "FAILED":
      return "Payment declined";
    case "CANCELLED":
      return "Cancelled";
  }
}

export function fulfillmentLabel(fulfillment: Order["fulfillment_status"]): string {
  switch (fulfillment) {
    case "NOT_SHIPPED":
      return "Preparing shipment";
    case "SHIPPED":
      return "Shipped";
    case "OUT_FOR_DELIVERY":
      return "Out for delivery";
    case "DELIVERED":
      return "Delivered";
  }
}

export function shippingLabel(method: Order["shipping_method"]): string {
  switch (method) {
    case "STANDARD":
      return "Standard";
    case "EXPRESS":
      return "Express";
    case "PICKUP":
      return "Store pickup";
  }
}

export function paymentLabel(method: Order["payment_method"]): string {
  switch (method) {
    case "CARD":
      return "Card";
    case "STORE":
      return "Store credit";
    case "GIFT":
      return "Gift card";
  }
}

export function orderStatusText(order: Pick<Order, "status" | "fulfillment_status">): string {
  if (order.status === "PAID") {
    return fulfillmentLabel(order.fulfillment_status);
  }
  return statusLabel(order.status);
}
