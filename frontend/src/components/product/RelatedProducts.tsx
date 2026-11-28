import { useEffect, useState } from "react";
import { api, ApiError } from "../../api/client";
import type { RelatedProduct } from "../../api/types";
import { ProductCard } from "../ProductCard";
import "./RelatedProducts.css";

interface RelatedProductsProps {
  productId: number;
}

const REASON_TRANSLATIONS: Record<string, string> = {
  TOP_RATED_IN_CATEGORY: "Top rated in category",
  LOWER_PRICE: "Lower price",
  SAME_BRAND: "Same brand",
  SIMILAR_NAME: "Similar",
  HIGHER_RATED: "Higher rated",
  SAME_CATEGORY: "Same category",
};

export function RelatedProducts({ productId }: RelatedProductsProps) {
  const [related, setRelated] = useState<RelatedProduct[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const fetchRelated = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await api<RelatedProduct[]>(`/api/catalog/products/${productId}/related?limit=6`);
        if (!cancelled) setRelated(data);
      } catch (err) {
        if (cancelled) return;
        setRelated(null);
        if (err instanceof ApiError) {
          setError(err.detail);
        } else {
          setError("Failed to load related products");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchRelated();
    return () => {
      cancelled = true;
    };
  }, [productId]);

  if (loading || error || !related || related.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby="related-products-heading" className="related-section">
      <h2 id="related-products-heading" className="related-section__heading">Related products</h2>
      <div className="related-products-grid">
        {related.map((item) => (
          <div key={item.product.id} className="related-product-card">
            <ProductCard product={item.product} />
            {item.primary_reason && (
              <p className="related-product-reason">
                {REASON_TRANSLATIONS[item.primary_reason] || item.primary_reason}
              </p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
