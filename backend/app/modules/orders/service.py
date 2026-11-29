"""Regras de negócio do módulo orders."""

from dataclasses import dataclass
from datetime import date, datetime
from typing import Optional

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.clock import utcnow
from app.core.errors import (
    ConflictError,
    ForbiddenError,
    InvalidInputError,
    NotFoundError,
)
from app.modules.catalog import service as catalog
from app.modules.orders import delivery
from app.modules.orders.models import (
    FulfillmentStatus,
    Order,
    OrderItem,
    OrderStatus,
    PaymentMethod,
    ShippingMethod,
)
from app.modules.payments import service as payments


@dataclass(frozen=True)
class Address:
    full_name: str
    street: str
    city: str
    state: str
    zip: str


@dataclass(frozen=True)
class CheckoutItem:
    product_id: int
    quantity: int


@dataclass(frozen=True)
class OrderItemView:
    id: int
    product_id: int
    seller_id: int
    quantity: int
    unit_price_cents: int


@dataclass(frozen=True)
class OrderView:
    id: int
    buyer_id: int
    status: OrderStatus
    fulfillment_status: FulfillmentStatus
    total_cents: int
    address: Address
    shipping_method: ShippingMethod
    payment_method: PaymentMethod
    items: list[OrderItemView]
    created_at: datetime
    paid_at: Optional[datetime]
    shipped_at: Optional[datetime]
    out_for_delivery_at: Optional[datetime]
    delivered_at: Optional[datetime]
    estimated_delivery_date: Optional[date]


def _get_owned(session: Session, order_id: int, buyer_id: int) -> Order:
    stmt = select(Order).where(Order.id == order_id, Order.buyer_id == buyer_id)
    order = session.execute(stmt).scalar_one_or_none()
    if not order:
        # Verificar se o pedido existe para qualquer comprador
        stmt = select(Order).where(Order.id == order_id)
        existing_order = session.execute(stmt).scalar_one_or_none()
        if existing_order:
            raise ForbiddenError("Order belongs to another buyer")
        else:
            raise NotFoundError("Order not found")
    return order


def get_order(session: Session, order_id: int, buyer_id: int) -> OrderView:
    order = _get_owned(session, order_id, buyer_id)
    return _order_to_view(session, order)


def list_by_buyer(session: Session, buyer_id: int) -> list[OrderView]:
    stmt = select(Order).where(Order.buyer_id == buyer_id).order_by(Order.created_at.desc(), Order.id.desc())
    orders = session.execute(stmt).scalars().all()
    return [_order_to_view(session, order) for order in orders]


def list_by_seller(session: Session, seller_id: int) -> list[OrderView]:
    seller_orders = select(OrderItem.order_id).where(OrderItem.seller_id == seller_id).distinct()
    stmt = select(Order).where(Order.id.in_(seller_orders)).order_by(Order.created_at.desc(), Order.id.desc())
    orders = session.execute(stmt).scalars().all()
    return [_order_to_view(session, order) for order in orders]


def update_shipping_address(session: Session, order_id: int, buyer_id: int, address: Address) -> OrderView:
    order = _get_owned(session, order_id, buyer_id)
    if order.status == OrderStatus.CANCELLED:
        raise ConflictError("Cannot update address of cancelled order")
    if order.fulfillment_status != FulfillmentStatus.NOT_SHIPPED:
        raise ConflictError("Cannot update address of shipped order")

    # Validar campos do endereço
    if not address.full_name.strip():
        raise InvalidInputError("Full name is required")
    if not address.street.strip():
        raise InvalidInputError("Street is required")
    if not address.city.strip():
        raise InvalidInputError("City is required")
    if not address.state.strip():
        raise InvalidInputError("State is required")
    if not address.zip.strip():
        raise InvalidInputError("Zip code is required")

    # Atualizar campos do endereço
    stmt = update(Order).where(Order.id == order_id).values(
        address_full_name=address.full_name,
        address_street=address.street,
        address_city=address.city,
        address_state=address.state,
        address_zip=address.zip,
    )
    session.execute(stmt)
    session.commit()

    # Recarregar o pedido para retornar o valor atualizado
    stmt = select(Order).where(Order.id == order_id)
    updated_order = session.execute(stmt).scalar_one()
    return _order_to_view(session, updated_order)


def checkout(
    session: Session,
    buyer_id: int,
    items: list[CheckoutItem],
    address: Address,
    shipping_method: ShippingMethod,
    payment_method: PaymentMethod,
    idempotency_key: Optional[str] = None,
) -> OrderView:
    # 1. Idempotência (chave vazia vale como sem chave)
    idempotency_key = idempotency_key or None
    if idempotency_key:
        stmt = select(Order).where(
            Order.buyer_id == buyer_id,
            Order.idempotency_key == idempotency_key,
        )
        existing = session.execute(stmt).scalar_one_or_none()
        if existing:
            return _order_to_view(session, existing)

    # 2. Validação de entrada
    if not items:
        raise InvalidInputError("Items cannot be empty")

    # Agrupar itens por produto_id e validar
    item_map = {}
    for item in items:
        if item.quantity < 1:
            raise InvalidInputError("Quantity must be at least 1")
        if item.product_id in item_map:
            item_map[item.product_id] += item.quantity
        else:
            item_map[item.product_id] = item.quantity

    # Validar campos do endereço
    if not address.full_name.strip():
        raise InvalidInputError("Full name is required")
    if not address.street.strip():
        raise InvalidInputError("Street is required")
    if not address.city.strip():
        raise InvalidInputError("City is required")
    if not address.state.strip():
        raise InvalidInputError("State is required")
    if not address.zip.strip():
        raise InvalidInputError("Zip code is required")

    # Obter produtos
    product_views = catalog.get_many(session, list(item_map.keys()))
    product_dict = {p.id: p for p in product_views}
    if len(product_dict) != len(item_map):
        missing = set(item_map.keys()) - set(product_dict.keys())
        raise NotFoundError(f"Product(s) not found: {missing}")

    # 3. Reserva de estoque
    reserved = []
    try:
        for product_id, quantity in item_map.items():
            catalog.decrease_stock(session, product_id, quantity)
            reserved.append((product_id, quantity))
    except Exception:
        # Reverter todas as reservas
        for product_id, quantity in reserved:
            catalog.increase_stock(session, product_id, quantity)
        raise

    # 4. Criar pedido
    total_cents = 0
    order_items = []
    for product_id, quantity in item_map.items():
        product = product_dict[product_id]
        unit_price_cents = product.price_cents
        total_cents += unit_price_cents * quantity
        order_items.append(
            OrderItem(
                product_id=product_id,
                seller_id=product.seller_id,
                quantity=quantity,
                unit_price_cents=unit_price_cents,
            )
        )

    order = Order(
        buyer_id=buyer_id,
        idempotency_key=idempotency_key,
        status=OrderStatus.PROCESSING,
        fulfillment_status=FulfillmentStatus.NOT_SHIPPED,
        total_cents=total_cents,
        address_full_name=address.full_name,
        address_street=address.street,
        address_city=address.city,
        address_state=address.state,
        address_zip=address.zip,
        shipping_method=shipping_method,
        payment_method=payment_method,
    )

    try:
        session.add(order)
        session.flush()  # Para obter o ID antes do commit
        order_id = order.id
    except IntegrityError:
        session.rollback()
        # Reverter todas as reservas
        for product_id, quantity in reserved:
            catalog.increase_stock(session, product_id, quantity)
        # Tentar novamente
        stmt = select(Order).where(
            Order.buyer_id == buyer_id,
            Order.idempotency_key == idempotency_key,
        )
        existing = session.execute(stmt).scalar_one_or_none()
        if existing:
            return _order_to_view(session, existing)
        raise

    # Adicionar itens do pedido
    for item in order_items:
        item.order_id = order_id
    session.add_all(order_items)
    session.commit()

    # 5. Processar pagamento
    try:
        result = payments.charge(order_id, total_cents, "USD")
    except Exception:
        # Marcar como FAILED e reverter estoque
        session.execute(
            update(Order)
            .where(Order.id == order_id)
            .values(status=OrderStatus.FAILED)
        )
        session.commit()
        # Reverter todas as reservas
        for product_id, quantity in reserved:
            catalog.increase_stock(session, product_id, quantity)
        raise

    # Atualizar status do pedido com base no resultado do pagamento
    if result.approved:
        session.execute(
            update(Order)
            .where(Order.id == order_id)
            .values(
                status=OrderStatus.PAID,
                paid_at=utcnow(),
                payment_transaction_id=result.transaction_id,
            )
        )
    else:
        # Pagamento recusado
        session.execute(
            update(Order)
            .where(Order.id == order_id)
            .values(status=OrderStatus.FAILED)
        )
        session.commit()
        # Reverter todas as reservas
        for product_id, quantity in reserved:
            catalog.increase_stock(session, product_id, quantity)
        # Não lançar exceção, apenas retornar o pedido como FAILED
        return _order_to_view(session, order)

    session.commit()
    return _order_to_view(session, order)


def _order_to_view(session: Session, order: Order) -> OrderView:
    # Obter itens do pedido
    stmt = select(OrderItem).where(OrderItem.order_id == order.id)
    items = session.execute(stmt).scalars().all()
    order_items = [
        OrderItemView(
            id=item.id,
            product_id=item.product_id,
            seller_id=item.seller_id,
            quantity=item.quantity,
            unit_price_cents=item.unit_price_cents,
        )
        for item in items
    ]

    # Criar endereço
    address = Address(
        full_name=order.address_full_name,
        street=order.address_street,
        city=order.address_city,
        state=order.address_state,
        zip=order.address_zip,
    )

    # Calcular data estimada de entrega
    estimated_delivery_date = delivery.estimate(order.paid_at or order.created_at, order.shipping_method)

    return OrderView(
        id=order.id,
        buyer_id=order.buyer_id,
        status=order.status,
        fulfillment_status=order.fulfillment_status,
        total_cents=order.total_cents,
        address=address,
        shipping_method=order.shipping_method,
        payment_method=order.payment_method,
        items=order_items,
        created_at=order.created_at,
        paid_at=order.paid_at,
        shipped_at=order.shipped_at,
        out_for_delivery_at=order.out_for_delivery_at,
        delivered_at=order.delivered_at,
        estimated_delivery_date=estimated_delivery_date,
    )


def retry_payment(session: Session, order_id: int, buyer_id: int, payment_method: PaymentMethod) -> OrderView:
    # 1. Verificar se o pedido pertence ao comprador e está em status FAILED
    order = _get_owned(session, order_id, buyer_id)
    if order.status != OrderStatus.FAILED:
        raise ConflictError("Order must be in FAILED status to retry payment")

    # 2. Reivindicar o pedido com UPDATE condicional
    result = session.execute(
        update(Order)
        .where(Order.id == order_id, Order.status == OrderStatus.FAILED)
        .values(status=OrderStatus.PROCESSING, payment_method=payment_method)
    )
    session.commit()
    if result.rowcount == 0:
        raise ConflictError("Order is not in FAILED status or has been modified by another process")

    # 3. Reservar estoque dos itens do pedido
    reserved = []
    try:
        stmt = select(OrderItem).where(OrderItem.order_id == order_id)
        items = session.execute(stmt).scalars().all()
        for item in items:
            catalog.decrease_stock(session, item.product_id, item.quantity)
            reserved.append((item.product_id, item.quantity))
    except Exception:
        # Reverter todas as reservas e voltar o pedido para FAILED
        for product_id, quantity in reserved:
            catalog.increase_stock(session, product_id, quantity)
        session.execute(
            update(Order)
            .where(Order.id == order_id)
            .values(status=OrderStatus.FAILED)
        )
        session.commit()
        raise

    # 4. Processar pagamento
    try:
        result = payments.charge(order_id, order.total_cents, "USD")
    except Exception:
        # Marcar como FAILED e reverter estoque
        session.execute(
            update(Order)
            .where(Order.id == order_id)
            .values(status=OrderStatus.FAILED)
        )
        session.commit()
        # Reverter todas as reservas
        for product_id, quantity in reserved:
            catalog.increase_stock(session, product_id, quantity)
        raise

    # Atualizar status do pedido com base no resultado do pagamento
    if result.approved:
        session.execute(
            update(Order)
            .where(Order.id == order_id)
            .values(
                status=OrderStatus.PAID,
                paid_at=utcnow(),
                payment_transaction_id=result.transaction_id,
            )
        )
    else:
        # Pagamento recusado
        session.execute(
            update(Order)
            .where(Order.id == order_id)
            .values(status=OrderStatus.FAILED)
        )
        session.commit()
        # Reverter todas as reservas
        for product_id, quantity in reserved:
            catalog.increase_stock(session, product_id, quantity)
        # Não lançar exceção, apenas retornar o pedido como FAILED
        return _order_to_view(session, order)

    session.commit()
    session.refresh(order)
    return _order_to_view(session, order)


def advance_fulfillment(
    session: Session, order_id: int, seller_id: int, target: FulfillmentStatus
) -> OrderView:
    # Verificar se o pedido existe
    stmt = select(Order).where(Order.id == order_id)
    order = session.execute(stmt).scalar_one_or_none()
    if not order:
        raise NotFoundError("Order not found")

    # Verificar se o vendedor tem itens no pedido
    stmt = select(OrderItem).where(OrderItem.order_id == order_id, OrderItem.seller_id == seller_id)
    items = session.execute(stmt).scalars().all()
    if not items:
        raise ForbiddenError("Seller has no items in this order")

    # Verificar se o pedido está pago
    if order.status != OrderStatus.PAID:
        raise ConflictError("Order must be paid to advance fulfillment")

    # Verificar se o próximo status é válido
    current_status = order.fulfillment_status
    valid_next_status = {
        FulfillmentStatus.NOT_SHIPPED: FulfillmentStatus.SHIPPED,
        FulfillmentStatus.SHIPPED: FulfillmentStatus.OUT_FOR_DELIVERY,
        FulfillmentStatus.OUT_FOR_DELIVERY: FulfillmentStatus.DELIVERED,
    }
    if target not in valid_next_status.values():
        raise ConflictError("Invalid fulfillment status transition")

    # Verificar se o status é o próximo correto
    if target != valid_next_status.get(current_status):
        raise ConflictError("Invalid fulfillment status transition")

    # Atualizar o status do pedido
    update_data = {"fulfillment_status": target}
    if target == FulfillmentStatus.SHIPPED:
        update_data["shipped_at"] = utcnow()
    elif target == FulfillmentStatus.OUT_FOR_DELIVERY:
        update_data["out_for_delivery_at"] = utcnow()
    elif target == FulfillmentStatus.DELIVERED:
        update_data["delivered_at"] = utcnow()

    stmt = update(Order).where(Order.id == order_id).values(**update_data)
    session.execute(stmt)
    session.commit()

    # Recarregar o pedido para retornar o valor atualizado
    stmt = select(Order).where(Order.id == order_id)
    updated_order = session.execute(stmt).scalar_one()
    return _order_to_view(session, updated_order)
