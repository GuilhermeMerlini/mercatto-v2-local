from datetime import datetime
from typing import List, Literal

from pydantic import BaseModel

from app.core.pagination import Page


class SellerProductOut(BaseModel):
    id: int
    name: str
    description: str | None
    price_cents: int
    list_price_cents: int | None
    stock: int
    category: str
    image_url: str | None
    brand: str | None
    warranty_months: int | None
    model_number: str | None
    seller_id: int
    average_rating: float
    review_count: int
    created_at: datetime

    class Config:
        from_attributes = True


class SellerOrderItemOut(BaseModel):
    product_id: int
    quantity: int
    unit_price_cents: int


class SellerOrderOut(BaseModel):
    id: int
    buyer_id: int
    status: str
    fulfillment_status: str
    created_at: datetime
    items: List[SellerOrderItemOut]
    subtotal_cents: int


class SellerMetricsOut(BaseModel):
    total_revenue_cents: int
    low_stock_products: List[SellerProductOut]


class FulfillmentIn(BaseModel):
    status: Literal["SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED"]
