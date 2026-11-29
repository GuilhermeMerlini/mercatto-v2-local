from typing import List

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.deps import AuthUser, get_current_user
from app.core.db import get_session
from app.modules.sellers import service
from app.modules.sellers.schemas import (
    FulfillmentIn,
    SellerMetricsOut,
    SellerOrderOut,
    SellerProductOut,
)
from app.core.pagination import Page


router = APIRouter(prefix="/api/sellers")


def _require_seller(auth_user: AuthUser, seller_id: int) -> None:
    auth_user.require_role("SELLER")
    auth_user.require_owner(seller_id)


@router.get("/{seller_id}/products", response_model=Page[SellerProductOut])
def get_inventory(
    seller_id: int,
    page: int = 1,
    page_size: int = 20,
    auth_user: AuthUser = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    _require_seller(auth_user, seller_id)
    items, total = service.get_inventory(session, seller_id, page, page_size)
    return Page(items=items, total=total, page=page, page_size=page_size)


@router.get("/{seller_id}/orders", response_model=List[SellerOrderOut])
def get_received_orders(
    seller_id: int,
    auth_user: AuthUser = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    _require_seller(auth_user, seller_id)
    return service.get_received_orders(session, seller_id)


@router.get("/{seller_id}/metrics", response_model=SellerMetricsOut)
def get_metrics(
    seller_id: int,
    auth_user: AuthUser = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    _require_seller(auth_user, seller_id)
    return service.get_metrics(session, seller_id)


@router.post("/{seller_id}/orders/{order_id}/fulfillment", response_model=SellerOrderOut)
def advance_fulfillment(
    seller_id: int,
    order_id: int,
    fulfillment: FulfillmentIn,
    auth_user: AuthUser = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    _require_seller(auth_user, seller_id)
    return service.advance_fulfillment(session, seller_id, order_id, fulfillment.status)
