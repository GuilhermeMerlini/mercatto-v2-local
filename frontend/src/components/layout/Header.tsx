import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { useCart } from "../../cart/CartContext";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import "./Header.css";

export function Header() {
  const { user, logout } = useAuth();
  const { cart } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  // Na página de busca, o campo mostra o termo buscado; nas outras, fica vazio.
  const urlQuery = location.pathname === "/search" ? searchParams.get("q") ?? "" : "";
  const [query, setQuery] = useState(urlQuery);

  useEffect(() => {
    setQuery(urlQuery);
  }, [urlQuery]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      navigate(`/search?q=${encodeURIComponent(query.trim())}`);
    }
  };

  const cartCount = cart?.item_count ?? 0;
  const cartLabel = `Cart, ${cartCount} ${cartCount === 1 ? "item" : "items"}`;

  return (
    <header className="header">
      <div className="header__brand">
        <Link to="/" className="header__logo">Mercatto</Link>
      </div>

      <form className="header__search" role="search" onSubmit={handleSubmit}>
        <Input
          label="Search products"
          hideLabel
          placeholder="Search products"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Button type="submit" variant="primary">Search</Button>
      </form>

      <div className="header__user">
        <Link to="/cart" className="header__link" aria-label={cartLabel}>
          Cart
          <span className="header__cart-count">{cartCount}</span>
        </Link>
        {user ? (
          <>
            <span className="header__user-name">{user.name}</span>
            <Link to="/orders" className="header__link">My orders</Link>
            <Link to="/account" className="header__link">My account</Link>
            {user.role === "SELLER" && <Link to="/seller" className="header__link">Seller dashboard</Link>}
            <Button variant="ghost" onClick={logout}>Sign out</Button>
          </>
        ) : (
          <Link to="/signin" className="header__link">Sign in</Link>
        )}
      </div>
    </header>
  );
}
