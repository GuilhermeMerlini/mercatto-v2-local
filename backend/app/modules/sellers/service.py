from dataclasses import dataclass
from datetime import datetime
from typing import List

from sqlalchemy.orm import Session

from app.core.errors import InvalidInputError
from app.modules.catalog import service as catalog
from app.modules.orders import service as orders


@dataclass(frozen=True)
class SellerOrderItemView:
    product_id: int
    quantity: int
    unit_price_cents: int


@dataclass(frozen=True)
class SellerOrderView:
    id: int
    buyer_id: int
    status: str
    fulfillment_status: str
    created_at: datetime
    items: List[SellerOrderItemView]
    subtotal_cents: int


@dataclass(frozen=True)
class SellerMetrics:
    total_revenue_cents: int
    low_stock_products: List[catalog.ProductView]


def get_inventory(
    session: Session, seller_id: int, page: int, page_size: int
) -> tuple[List[catalog.ProductView], int]:
    return catalog.list_by_seller(session, seller_id, page, page_size)


def get_received_orders(session: Session, seller_id: int) -> List[SellerOrderView]:
    order_views = orders.list_by_seller(session, seller_id)
    result = []
    for order_view in order_views:
        items = []
        subtotal_cents = 0
        for item in order_view.items:
            if item.seller_id == seller_id:
                items.append(SellerOrderItemView(
                    product_id=item.product_id,
                    quantity=item.quantity,
                    unit_price_cents=item.unit_price_cents
                ))
                subtotal_cents += item.quantity * item.unit_price_cents
        if items:
            result.append(SellerOrderView(
                id=order_view.id,
                buyer_id=order_view.buyer_id,
                status=order_view.status.value,
                fulfillment_status=order_view.fulfillment_status.value,
                created_at=order_view.created_at,
                items=items,
                subtotal_cents=subtotal_cents
            ))
    return result


def advance_fulfillment(session: Session, seller_id: int, order_id: int, target: str) -> SellerOrderView:
    try:
        target_status = orders.FulfillmentStatus(target)
    except ValueError:
        raise InvalidInputError("Invalid fulfillment status")
    order_view = orders.advance_fulfillment(session, order_id, seller_id, target_status)
    items = []
    subtotal_cents = 0
    for item in order_view.items:
        if item.seller_id == seller_id:
            items.append(SellerOrderItemView(
                product_id=item.product_id,
                quantity=item.quantity,
                unit_price_cents=item.unit_price_cents
            ))
            subtotal_cents += item.quantity * item.unit_price_cents
    return SellerOrderView(
        id=order_view.id,
        buyer_id=order_view.buyer_id,
        status=order_view.status.value,
        fulfillment_status=order_view.fulfillment_status.value,
        created_at=order_view.created_at,
        items=items,
        subtotal_cents=subtotal_cents
    )


def get_metrics(session: Session, seller_id: int) -> SellerMetrics:
    total_revenue_cents = sum(
        order.subtotal_cents for order in get_received_orders(session, seller_id) if order.status == "PAID"
    )

    # Obter produtos com estoque baixo
    low_stock_products = []
    page = 1
    while True:
        products, total = catalog.list_by_seller(session, seller_id, page, 100)
        for product in products:
            if product.stock < 10:
                low_stock_products.append(product)
        if len(products) < 100:
            break
        page += 1

    return SellerMetrics(
        total_revenue_cents=total_revenue_cents,
        low_stock_products=low_stock_products
    )
