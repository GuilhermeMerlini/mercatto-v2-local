import type { components } from "./schema";

export type User = components["schemas"]["UserOut"];
export type LoginResponse = components["schemas"]["LoginOut"];
export type Product = components["schemas"]["ProductOut"];
export type ProductPage = components["schemas"]["Page_ProductOut_"];
export type SearchResult = components["schemas"]["SearchOut"];
export type Cart = components["schemas"]["CartView"];
export type CartItem = components["schemas"]["CartItemView"];
export type Address = components["schemas"]["AddressIn"];
export type Order = components["schemas"]["OrderOut"];
export type Review = components["schemas"]["ReviewView"];
export type RelatedProduct = components["schemas"]["RelatedProductOut"];
export type SellerProductPage = components["schemas"]["Page_SellerProductOut_"];
export type SellerOrder = components["schemas"]["SellerOrderOut"];
export type SellerMetrics = components["schemas"]["SellerMetricsOut"];
