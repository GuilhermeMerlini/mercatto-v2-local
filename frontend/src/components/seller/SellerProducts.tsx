import { useState, useEffect } from "react";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Spinner } from "../ui/Spinner";
import { ErrorMessage } from "../ui/ErrorMessage";
import { EmptyState } from "../ui/EmptyState";
import { Pagination } from "../ui/Pagination";
import { formatCents } from "../../lib/money";
import { api, ApiError } from "../../api/client";
import type { SellerProductPage, Product } from "../../api/types";
import "./SellerProducts.css";

export function SellerProducts({ sellerId }: { sellerId: number }) {
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<number | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadProducts = async (pageNum: number) => {
    setLoading(true);
    setLoadError(false);
    try {
      const data: SellerProductPage = await api(`/api/sellers/${sellerId}/products?page=${pageNum}&page_size=10`);
      setProducts(data.items);
      setTotal(data.total);
      setLoaded(true);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProducts(page);
  }, [page, sellerId]);

  const handlePageChange = (newPage: number) => {
    setPage(newPage);
  };

  const handleNewProduct = () => {
    setEditingProduct(null);
    setShowForm(true);
    setFormError(null);
  };

  const handleEditProduct = (product: Product) => {
    setEditingProduct(product);
    setShowForm(true);
    setFormError(null);
  };

  const handleCancelForm = () => {
    setShowForm(false);
    setEditingProduct(null);
    setFormError(null);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormLoading(true);
    setFormError(null);

    const form = e.target as HTMLFormElement;
    const formData = new FormData(form);
    const data: any = {};

    const fields = [
      "name", "description", "price_cents", "list_price_cents", "stock",
      "category", "image_url", "brand", "model_number", "warranty_months"
    ];

    for (const field of fields) {
      const value = formData.get(field) as string;
      if (field === "price_cents" || field === "list_price_cents") {
        const num = parseFloat(value);
        data[field] = isNaN(num) ? null : Math.round(num * 100);
      } else if (field === "stock") {
        const num = parseInt(value, 10);
        data[field] = isNaN(num) ? null : num;
      } else if (field === "warranty_months") {
        const num = parseInt(value, 10);
        data[field] = isNaN(num) ? null : num;
      } else {
        data[field] = value.trim() ? value : (field === "description" || field === "image_url" || field === "brand" || field === "model_number" ? null : "");
      }
    }

    try {
      if (editingProduct) {
        await api(`/api/catalog/products/${editingProduct.id}`, {
          method: "PUT",
          body: data
        });
      } else {
        await api(`/api/catalog/products`, {
          method: "POST",
          body: data
        });
      }
      setShowForm(false);
      loadProducts(page);
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.detail);
      } else {
        setFormError("An unexpected error occurred");
      }
    } finally {
      setFormLoading(false);
    }
  };

  const handleDeleteConfirm = (id: number) => {
    setShowDeleteConfirm(id);
    setDeleteError(null);
  };

  const handleCancelDelete = () => {
    setShowDeleteConfirm(null);
    setDeleteError(null);
  };

  const handleDeleteProduct = async (id: number) => {
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      await api(`/api/catalog/products/${id}`, { method: "DELETE" });
      const remaining = products.filter(p => p.id !== id);
      setProducts(remaining);
      setTotal(t => t - 1);
      setShowDeleteConfirm(null);
      // Página esvaziou e não é a primeira: volta uma (o useEffect recarrega).
      if (remaining.length === 0 && page > 1) setPage(page - 1);
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.detail : "Could not delete the product");
    } finally {
      setDeleteLoading(false);
    }
  };

  if (loadError) {
    return <ErrorMessage>Could not load your products</ErrorMessage>;
  }

  // Spinner só na primeira carga; ao trocar de página ou recarregar, a tabela continua na tela.
  if (loading && !loaded) {
    return <Spinner />;
  }

  if (showForm) {
    return (
      <div className="seller-products-form">
        <h2>{editingProduct ? "Edit product" : "New product"}</h2>
        <form onSubmit={handleSubmitForm} noValidate>
          <Input label="Name" name="name" defaultValue={editingProduct?.name || ""} />
          <Input label="Description" name="description" defaultValue={editingProduct?.description || ""} />
          <Input label="Price" name="price_cents" defaultValue={editingProduct ? (editingProduct.price_cents / 100).toFixed(2) : ""} />
          <Input label="List price" name="list_price_cents" defaultValue={editingProduct && editingProduct.list_price_cents ? (editingProduct.list_price_cents / 100).toFixed(2) : ""} />
          <Input label="Stock" name="stock" defaultValue={editingProduct ? String(editingProduct.stock) : ""} />
          <Input label="Category" name="category" defaultValue={editingProduct?.category || ""} />
          <Input label="Image URL" name="image_url" defaultValue={editingProduct?.image_url || ""} />
          <Input label="Brand" name="brand" defaultValue={editingProduct?.brand || ""} />
          <Input label="Model" name="model_number" defaultValue={editingProduct?.model_number || ""} />
          <Input label="Warranty (months)" name="warranty_months" defaultValue={editingProduct?.warranty_months != null ? String(editingProduct.warranty_months) : ""} />
          {formError && <ErrorMessage>{formError}</ErrorMessage>}
          <div className="seller-products-form-actions">
            <Button type="submit" loading={formLoading}>Save product</Button>
            <Button type="button" variant="secondary" onClick={handleCancelForm}>Cancel</Button>
          </div>
        </form>
      </div>
    );
  }

  if (showDeleteConfirm !== null) {
    const product = products.find(p => p.id === showDeleteConfirm);
    return (
      <div className="seller-products-delete-confirm">
        <div role="alertdialog">
          <p>Delete {product?.name}?</p>
          {deleteError && <ErrorMessage>{deleteError}</ErrorMessage>}
          <div className="seller-products-delete-actions">
            <Button type="button" loading={deleteLoading} onClick={() => handleDeleteProduct(showDeleteConfirm)}>Delete</Button>
            <Button type="button" variant="secondary" onClick={handleCancelDelete}>Cancel</Button>
          </div>
        </div>
      </div>
    );
  }

  if (products.length === 0) {
    return (
      <EmptyState title="You have no products yet">
        <Button onClick={handleNewProduct}>New product</Button>
      </EmptyState>
    );
  }

  return (
    <div className="seller-products">
      <Button onClick={handleNewProduct}>New product</Button>
      <div className="seller-products__table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Price</th>
              <th>Stock</th>
              <th>Rating</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {products.map(product => (
              <tr key={product.id}>
                <td>
                  <div className="seller-products__product">
                    {product.image_url && (
                      <img src={product.image_url} alt="" className="seller-products__image" />
                    )}
                    <span className="seller-products__name" title={product.name}>{product.name}</span>
                  </div>
                </td>
                <td>{formatCents(product.price_cents)}</td>
                <td>{product.stock}</td>
                <td>{product.average_rating.toFixed(1)}</td>
                <td>
                  <div className="seller-products__actions">
                    <Button variant="ghost" onClick={() => handleEditProduct(product)}>Edit</Button>
                    <Button variant="ghost" onClick={() => handleDeleteConfirm(product.id)}>Delete</Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page} total={total} pageSize={10} onChange={handlePageChange} />
    </div>
  );
}
