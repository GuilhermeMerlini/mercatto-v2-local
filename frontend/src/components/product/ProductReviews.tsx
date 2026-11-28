import { FormEvent, useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../../api/client";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { StarRating } from "../ui/StarRating";
import { ErrorMessage } from "../ui/ErrorMessage";
import { Spinner } from "../ui/Spinner";
import { useAuth } from "../../auth/AuthContext";
import "./ProductReviews.css";
import type { Review, Product } from "../../api/types";

interface ProductReviewsProps {
  product: Product;
  onReviewPosted: () => void;
}

export function ProductReviews({ product, onReviewPosted }: ProductReviewsProps) {
  const { user } = useAuth();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stars, setStars] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const commentId = useId();

  useEffect(() => {
    let cancelled = false;

    const fetchReviews = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await api<Review[]>(`/api/reviews/products/${product.id}`);
        if (!cancelled) setReviews(data);
      } catch {
        if (cancelled) return;
        setReviews([]);
        setError("Could not load reviews");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchReviews();
    return () => {
      cancelled = true;
    };
  }, [product.id]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!stars) {
      setSubmitError("Choose a rating");
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const newReview = await api<Review>(`/api/reviews/products/${product.id}`, {
        method: "POST",
        body: {
          stars,
          title,
          text: text || null,
        },
      });
      setReviews(prev => [newReview, ...prev]);
      setStars(null);
      setTitle("");
      setText("");
      onReviewPosted();
    } catch (err) {
      if (err instanceof ApiError) {
        setSubmitError(err.detail);
      } else {
        setSubmitError("Failed to submit review");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleHelpful = async (reviewId: number) => {
    try {
      const updatedReview = await api<Review>(`/api/reviews/${reviewId}/helpful`, {
        method: "POST",
      });
      setReviews(prev => prev.map(r => r.id === reviewId ? updatedReview : r));
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail);
      } else {
        setError("Could not mark the review as helpful");
      }
    }
  };

  if (loading) {
    return <Spinner />;
  }

  return (
    <section aria-labelledby="reviews-heading" className="reviews-section">
      <h2 id="reviews-heading" className="reviews-section__heading">Reviews</h2>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {product.review_count > 0 && (
        <div className="reviews-summary">
          <span className="reviews-summary__rating">
            {product.average_rating.toFixed(1)} out of 5
          </span>
          <span className="reviews-summary__count">
            {product.review_count} {product.review_count === 1 ? "review" : "reviews"}
          </span>
        </div>
      )}
      {reviews.length > 0 ? (
        <ul className="reviews-list">
          {reviews.map((review) => (
            <li key={review.id} className="reviews-list__item">
              <div className="reviews-item__author">
                {review.author_name}
              </div>
              <div className="reviews-item__stars">
                <StarRating value={review.stars} />
              </div>
              <div className="reviews-item__title">
                {review.title}
              </div>
              {review.text && (
                <div className="reviews-item__text">
                  {review.text}
                </div>
              )}
              <div className="reviews-item__date">
                {new Date(review.created_at).toLocaleDateString("en-US")}
              </div>
              <div className="reviews-item__actions">
                <Button
                  variant="ghost"
                  onClick={() => handleHelpful(review.id)}
                >
                  Helpful ({review.helpful_count})
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="reviews-empty">No reviews yet</p>
      )}
      {user ? (
        <form onSubmit={handleSubmit} className="reviews-form">
          <h3 className="reviews-form__heading">Write a review</h3>
          <div className="reviews-form__stars">
            {[1, 2, 3, 4, 5].map((star) => (
              <label key={star} className="reviews-form__star-label">
                <input
                  type="radio"
                  name="stars"
                  value={star}
                  checked={stars === star}
                  onChange={() => setStars(star)}
                  className="reviews-form__star-input"
                />
                <span className="reviews-form__star-text">{star} star{star > 1 ? "s" : ""}</span>
              </label>
            ))}
          </div>
          {submitError && <ErrorMessage>{submitError}</ErrorMessage>}
          <Input
            label="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
          <div className="input-wrapper">
            <label htmlFor={commentId} className="input-label">Comment (optional)</label>
            <textarea
              id={commentId}
              className="input reviews-form__comment"
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <Button type="submit" variant="primary" loading={submitting}>
            Submit review
          </Button>
        </form>
      ) : (
        <p className="reviews-signin">
          <Link to={`/signin?next=/products/${product.id}`} className="reviews-signin__link">
            Sign in to write a review
          </Link>
        </p>
      )}
    </section>
  );
}
