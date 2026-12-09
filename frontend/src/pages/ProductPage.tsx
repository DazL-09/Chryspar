import React, { useState, useEffect } from 'react';
import api from '../api/client';
import { cachedGet } from '../api/cache';
import { resolveMediaUrl } from '../lib/media';
import { useAuth } from '../context/AuthContext';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingButton } from '@/components/ui/loading-button';
import {
  Package,
  Plus,
  Search,
  Trash2,
  Edit,
  ArrowUpDown,
  RefreshCw,
  AlertCircle,
  CheckCircle,
  X,
  Upload,
} from 'lucide-react';

interface Product {
  id: string;
  company_id: string;
  category_id: string | null;
  category_name: string | null;
  barcode: string | null;
  name: string;
  description: string | null;
  selling_price: number;
  average_cost: number;
  min_stock: number;
  image_url: string | null;
  current_stock: number;
  is_active: boolean;
}

interface Category {
  id: string;
  name: string;
}

export const ProductPage: React.FC = () => {
  const { store } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');

  // Modals state
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showRestockModal, setShowRestockModal] = useState(false);
  const [currentProduct, setCurrentProduct] = useState<Product | null>(null);

  // Form states
  const [form, setForm] = useState({
    name: '',
    barcode: '',
    category_id: '',
    selling_price: '',
    min_stock: '0',
    initial_stock: '0',
    initial_cost: '0',
    description: '',
    image_url: '',
  });
  const [uploadingImage, setUploadingImage] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [restocking, setRestocking] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [restockForm, setRestockForm] = useState({
    quantity: '10',
    unit_cost: '0',
    notes: 'Restock via Web CMS',
  });

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchProducts = async () => {
    try {
      const params: Record<string, string> = {};
      if (search) params.search = search;
      if (selectedCategory) params.category_id = selectedCategory;
      if (store?.id) params.store_id = store.id;

      await cachedGet<Product[]>(
        '/products',
        (data) => {
          setProducts(data);
          setLoading(false);
        },
        { params }
      );
    } catch (err: any) {
      console.error('Error fetching products:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchCategories = async () => {
    try {
      await cachedGet<Category[]>('/categories', (data) => {
        setCategories(data);
      });
    } catch (err) {
      console.error('Error fetching categories:', err);
    }
  };

  useEffect(() => {
    setLoading(true);
    fetchProducts();
    fetchCategories();
  }, [search, selectedCategory, store?.id]);

  const handleOpenAdd = () => {
    setForm({
      name: '',
      barcode: '',
      category_id: categories[0]?.id || '',
      selling_price: '',
      min_stock: '5',
      initial_stock: '0',
      initial_cost: '0',
      description: '',
      image_url: '',
    });
    setShowAddModal(true);
  };

  const handleOpenEdit = (p: Product) => {
    setCurrentProduct(p);
    setForm({
      name: p.name,
      barcode: p.barcode || '',
      category_id: p.category_id || '',
      selling_price: p.selling_price.toString(),
      min_stock: p.min_stock.toString(),
      initial_stock: '0',
      initial_cost: '0',
      description: p.description || '',
      image_url: p.image_url || '',
    });
    setShowEditModal(true);
  };

  const handleOpenRestock = (p: Product) => {
    setCurrentProduct(p);
    setRestockForm({
      quantity: '10',
      unit_cost: p.average_cost > 0 ? p.average_cost.toString() : '0',
      notes: 'Restock manual via Web CMS',
    });
    setShowRestockModal(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingImage(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
        reader.readAsDataURL(file);
      });

      const res = await api.post('/products/upload-image', {
        file_name: file.name,
        content_type: file.type || 'image/png',
        data_base64: dataUrl,
      });
      if (res.data?.success && res.data?.data?.image_url) {
        setForm((prev) => ({ ...prev, image_url: res.data.data.image_url }));
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Gagal mengunggah gambar produk.' });
    } finally {
      setUploadingImage(false);
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const payload = {
        name: form.name,
        barcode: form.barcode,
        category_id: form.category_id || null,
        selling_price: Number(form.selling_price),
        min_stock: Number(form.min_stock),
        initial_stock: Number(form.initial_stock),
        initial_cost: Number(form.initial_cost),
        description: form.description,
        image_url: form.image_url || null,
        store_id: store?.id,
      };

      const res = await api.post('/products', payload);
      if (res.data.success) {
        setMessage({ type: 'success', text: 'Produk SKU berhasil ditambahkan.' });
        setShowAddModal(false);
        fetchProducts();
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Gagal menambahkan produk.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentProduct || submitting) return;
    setSubmitting(true);

    try {
      const payload = {
        name: form.name,
        barcode: form.barcode,
        category_id: form.category_id || null,
        selling_price: Number(form.selling_price),
        min_stock: Number(form.min_stock),
        description: form.description,
        image_url: form.image_url || null,
      };

      const res = await api.patch(`/products/${currentProduct.id}`, payload);
      if (res.data.success) {
        setMessage({ type: 'success', text: 'Produk berhasil diperbarui.' });
        setShowEditModal(false);
        fetchProducts();
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Gagal memperbarui produk.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteProduct = async (p: Product) => {
    if (deletingId) return;
    if (!window.confirm(`Yakin ingin menghapus produk "${p.name}"? Riwayat transaksi tetap aman tersimpan.`)) {
      return;
    }

    setDeletingId(p.id);
    try {
      const res = await api.delete(`/products/${p.id}`);
      if (res.data.success) {
        setMessage({ type: 'success', text: res.data.message });
        fetchProducts();
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Gagal menghapus produk.' });
    } finally {
      setDeletingId(null);
    }
  };

  const handleRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentProduct || restocking) return;
    setRestocking(true);

    try {
      const res = await api.post('/inventory/restock', {
        product_id: currentProduct.id,
        quantity: Number(restockForm.quantity),
        unit_cost: Number(restockForm.unit_cost),
        notes: restockForm.notes,
        store_id: store?.id,
      });

      if (res.data.success) {
        setMessage({ type: 'success', text: 'Restock berhasil. HPP Moving Average telah diperbarui.' });
        setShowRestockModal(false);
        fetchProducts();
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Gagal melakukan restock.' });
    } finally {
      setRestocking(false);
    }
  };

  const formatRupiah = (val: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
    }).format(val);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#18181B] tracking-tight">Katalog Master Produk</h1>
          <p className="text-sm text-[#71717A]">
            Kelola data SKU produk, barcode unik, harga jual seragam, dan pemantauan stok real-time.
          </p>
        </div>
        <button
          onClick={handleOpenAdd}
          className="inline-flex items-center justify-center px-4 py-2.5 bg-[#18181B] hover:bg-[#27272A] text-white font-semibold text-sm rounded-xl transition-colors"
        >
          <Plus className="w-4 h-4 mr-2" />
          Tambah Produk SKU
        </button>
      </div>

      {/* Alert Notification */}
      {message && (
        <div
          className={`p-4 rounded-xl flex items-center justify-between text-sm ${
            message.type === 'success'
              ? 'bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]'
              : 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]'
          }`}
        >
          <div className="flex items-center space-x-2">
            {message.type === 'success' ? (
              <CheckCircle className="w-5 h-5 text-[#15803D]" />
            ) : (
              <AlertCircle className="w-5 h-5 text-[#B91C1C]" />
            )}
            <span>{message.text}</span>
          </div>
          <button onClick={() => setMessage(null)} className="text-[#71717A] hover:text-[#18181B]">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-[#E5E7EB] flex flex-col md:flex-row items-center gap-4">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari berdasarkan nama produk atau nomor barcode..."
            className="w-full pl-9 pr-4 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]"
          />
        </div>
        <div className="w-full md:w-56">
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="w-full py-2 px-3 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] bg-white"
          >
            <option value="">Semua Kategori</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <button
          onClick={fetchProducts}
          title="Refresh Data"
          className="p-2 border border-[#E5E7EB] rounded-xl hover:bg-[#F9FAFB] text-[#71717A] hover:text-[#18181B] transition-colors"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-[#E5E7EB] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-[#E5E7EB] text-left text-sm">
            <thead className="bg-[#F9FAFB] text-[#71717A] font-semibold uppercase text-xs tracking-wider">
              <tr>
                <th className="px-6 py-3.5">Produk</th>
                <th className="px-6 py-3.5">Kategori</th>
                <th className="px-6 py-3.5">Harga Jual</th>
                <th className="px-6 py-3.5">HPP (Moving Avg)</th>
                <th className="px-6 py-3.5">Stok Real-Time</th>
                <th className="px-6 py-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-6 py-4">
                      <div className="flex items-center space-x-3">
                        <Skeleton className="w-10 h-10 rounded-xl" />
                        <div className="space-y-2">
                          <Skeleton className="h-4 w-36" />
                          <Skeleton className="h-3 w-24" />
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4"><Skeleton className="h-4 w-24" /></td>
                    <td className="px-6 py-4"><Skeleton className="h-4 w-24" /></td>
                    <td className="px-6 py-4"><Skeleton className="h-4 w-24" /></td>
                    <td className="px-6 py-4"><Skeleton className="h-5 w-16 rounded-full" /></td>
                    <td className="px-6 py-4 text-right"><Skeleton className="h-4 w-20 ml-auto" /></td>
                  </tr>
                ))
              ) : products.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-12 text-[#71717A]">
                    Belum ada produk yang cocok dengan pencarian atau kriteria Anda.
                  </td>
                </tr>
              ) : (
                products.map((p) => {
                  const isLow = p.current_stock <= p.min_stock;
                  return (
                    <tr key={p.id} className="hover:bg-[#F9FAFB] transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center space-x-3">
                          {p.image_url ? (
                            <img
                              src={resolveMediaUrl(p.image_url)}
                              alt={p.name}
                              className="w-10 h-10 rounded-xl object-cover border border-[#E5E7EB] flex-shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] flex items-center justify-center flex-shrink-0">
                              <Package className="w-5 h-5 text-[#15803D]" />
                            </div>
                          )}
                          <div>
                            <div className="font-semibold text-[#18181B]">{p.name}</div>
                            <div className="text-xs text-[#71717A] flex items-center space-x-2 mt-0.5 tabular-nums">
                              <span>Barcode: {p.barcode || '—'}</span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#F4F4F5] text-[#18181B] border border-[#E5E7EB]">
                          {p.category_name || 'Tanpa Kategori'}
                        </span>
                      </td>
                      <td className="px-6 py-4 font-semibold text-[#18181B] tabular-nums">
                        {formatRupiah(p.selling_price)}
                      </td>
                      <td className="px-6 py-4 text-[#71717A] text-xs tabular-nums">
                        {formatRupiah(p.average_cost)}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center space-x-2 tabular-nums">
                          <span
                            className={`font-bold ${
                              p.current_stock <= 0
                                ? 'text-[#B91C1C]'
                                : isLow
                                ? 'text-[#B45309]'
                                : 'text-[#15803D]'
                            }`}
                          >
                            {p.current_stock}
                          </span>
                          <span className="text-xs text-[#71717A]">/ min {p.min_stock}</span>
                          {isLow && (
                            <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]">
                              LOW
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-right space-x-1">
                        <button
                          onClick={() => handleOpenRestock(p)}
                          title="Restock Masuk"
                          disabled={deletingId !== null}
                          className="p-1.5 text-[#15803D] hover:bg-[#F0FDF4] rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <ArrowUpDown className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleOpenEdit(p)}
                          title="Edit Produk"
                          disabled={deletingId !== null}
                          className="p-1.5 text-[#18181B] hover:bg-[#F4F4F5] rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <LoadingButton
                          onClick={() => handleDeleteProduct(p)}
                          title="Hapus Produk (Soft Delete)"
                          loading={deletingId === p.id}
                          disabled={deletingId !== null}
                          className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] rounded-xl transition-colors"
                        >
                          {deletingId === p.id ? null : <Trash2 className="w-4 h-4" />}
                        </LoadingButton>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Add Product */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl border border-[#E5E7EB] max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-[#E5E7EB] mb-4">
              <h2 className="text-lg font-bold text-[#18181B]">Tambah Produk SKU Baru</h2>
              <button onClick={() => setShowAddModal(false)} className="text-[#71717A] hover:text-[#18181B]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateProduct} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-[#18181B]">Nama Produk *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Contoh: Kopi Susu Aren 250ml"
                  className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#18181B]">Barcode / SKU</label>
                  <input
                    type="text"
                    value={form.barcode}
                    onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                    placeholder="Contoh: 89912345678"
                    className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#18181B]">Kategori</label>
                  <select
                    value={form.category_id}
                    onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                    className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] bg-white"
                  >
                    <option value="">Pilih Kategori...</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#18181B]">
                    Harga Jual (Rp) *
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={form.selling_price}
                    onChange={(e) => setForm({ ...form, selling_price: e.target.value })}
                    placeholder="25000"
                    className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#18181B]">
                    Batas Minimum Stok
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={form.min_stock}
                    onChange={(e) => setForm({ ...form, min_stock: e.target.value })}
                    placeholder="5"
                    className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] tabular-nums"
                  />
                </div>
              </div>

              <div className="bg-[#F9FAFB] p-3.5 rounded-xl border border-[#E5E7EB]">
                <span className="block text-xs font-bold text-[#18181B] uppercase mb-2">
                  Saldo Awal Persediaan (Opsional)
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-[#71717A]">Stok Awal (pcs)</label>
                    <input
                      type="number"
                      min={0}
                      value={form.initial_stock}
                      onChange={(e) => setForm({ ...form, initial_stock: e.target.value })}
                      placeholder="0"
                      className="mt-1 block w-full px-3 py-1.5 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#71717A]">Harga Pokok / Modal (Rp)</label>
                    <input
                      type="number"
                      min={0}
                      value={form.initial_cost}
                      onChange={(e) => setForm({ ...form, initial_cost: e.target.value })}
                      placeholder="0"
                      className="mt-1 block w-full px-3 py-1.5 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] tabular-nums"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold uppercase text-[#18181B]">Foto Produk (product-images)</label>
                <div className="flex items-center space-x-3">
                  {form.image_url && (
                    <img
                      src={resolveMediaUrl(form.image_url)}
                      alt="Preview"
                      className="w-12 h-12 rounded-xl object-cover border border-[#E5E7EB] flex-shrink-0"
                    />
                  )}
                  <input
                    type="text"
                    value={form.image_url}
                    onChange={(e) => setForm({ ...form, image_url: e.target.value })}
                    placeholder="https://... atau upload file"
                    className="flex-1 px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]"
                  />
                  <label className="inline-flex items-center px-3 py-2 bg-[#F4F4F5] hover:bg-[#E5E7EB] text-[#18181B] rounded-xl text-xs font-semibold cursor-pointer">
                    <Upload className="w-4 h-4 mr-1" />
                    {uploadingImage ? 'Mengunggah...' : 'Upload'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleImageUpload}
                      disabled={uploadingImage}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div className="flex justify-end space-x-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  disabled={submitting}
                  className="px-4 py-2 border border-[#E5E7EB] rounded-xl text-sm font-medium text-[#18181B] hover:bg-[#F9FAFB] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Batal
                </button>
                <LoadingButton
                  type="submit"
                  loading={submitting}
                  className="px-4 py-2 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl text-sm font-semibold"
                >
                  Simpan Produk
                </LoadingButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Edit Product */}
      {showEditModal && currentProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl border border-[#E5E7EB] max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-[#E5E7EB] mb-4">
              <h2 className="text-lg font-bold text-[#18181B]">Edit Data Produk</h2>
              <button onClick={() => setShowEditModal(false)} className="text-[#71717A] hover:text-[#18181B]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleUpdateProduct} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-[#18181B]">Nama Produk *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#18181B]">Barcode / SKU</label>
                  <input
                    type="text"
                    value={form.barcode}
                    onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                    className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#18181B]">Kategori</label>
                  <select
                    value={form.category_id}
                    onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                    className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] bg-white"
                  >
                    <option value="">Pilih Kategori...</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#18181B]">
                    Harga Jual (Rp) *
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={form.selling_price}
                    onChange={(e) => setForm({ ...form, selling_price: e.target.value })}
                    className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#18181B]">
                    Batas Minimum Stok
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={form.min_stock}
                    onChange={(e) => setForm({ ...form, min_stock: e.target.value })}
                    className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold uppercase text-[#18181B]">Foto Produk (product-images)</label>
                <div className="flex items-center space-x-3">
                  {form.image_url && (
                    <img
                      src={resolveMediaUrl(form.image_url)}
                      alt="Preview"
                      className="w-12 h-12 rounded-xl object-cover border border-[#E5E7EB] flex-shrink-0"
                    />
                  )}
                  <input
                    type="text"
                    value={form.image_url}
                    onChange={(e) => setForm({ ...form, image_url: e.target.value })}
                    placeholder="https://... atau upload file"
                    className="flex-1 px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]"
                  />
                  <label className="inline-flex items-center px-3 py-2 bg-[#F4F4F5] hover:bg-[#E5E7EB] text-[#18181B] rounded-xl text-xs font-semibold cursor-pointer">
                    <Upload className="w-4 h-4 mr-1" />
                    {uploadingImage ? 'Mengunggah...' : 'Upload'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleImageUpload}
                      disabled={uploadingImage}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div className="flex justify-end space-x-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  disabled={submitting}
                  className="px-4 py-2 border border-[#E5E7EB] rounded-xl text-sm font-medium text-[#18181B] hover:bg-[#F9FAFB] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Batal
                </button>
                <LoadingButton
                  type="submit"
                  loading={submitting}
                  className="px-4 py-2 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl text-sm font-semibold"
                >
                  Perbarui Produk
                </LoadingButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Restock Moving Average */}
      {showRestockModal && currentProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl border border-[#E5E7EB] max-w-md w-full p-6">
            <div className="flex items-center justify-between pb-4 border-b border-[#E5E7EB] mb-4">
              <div>
                <h2 className="text-lg font-bold text-[#18181B]">Restock Barang Masuk</h2>
                <p className="text-xs text-[#71717A]">Perhitungan HPP Moving Average (ADR-005)</p>
              </div>
              <button onClick={() => setShowRestockModal(false)} className="text-[#71717A] hover:text-[#18181B]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleRestock} className="space-y-4">
              <div className="bg-[#F9FAFB] border border-[#E5E7EB] p-3 rounded-xl text-xs space-y-1">
                <div>
                  <span className="text-[#71717A]">Produk:</span>{' '}
                  <strong className="text-[#18181B]">{currentProduct.name}</strong>
                </div>
                <div>
                  <span className="text-[#71717A]">Stok Saat Ini:</span>{' '}
                  <span className="font-semibold text-[#15803D] tabular-nums">{currentProduct.current_stock} pcs</span>
                </div>
                <div>
                  <span className="text-[#71717A]">HPP Rata-Rata Berjalan:</span>{' '}
                  <span className="font-semibold text-[#18181B] tabular-nums">{formatRupiah(currentProduct.average_cost)}</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-[#18181B]">
                  Jumlah Tambahan Stok (pcs) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  value={restockForm.quantity}
                  onChange={(e) => setRestockForm({ ...restockForm, quantity: e.target.value })}
                  className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-[#18181B]">
                  Harga Beli Satuan Baru (Rp) *
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  value={restockForm.unit_cost}
                  onChange={(e) => setRestockForm({ ...restockForm, unit_cost: e.target.value })}
                  className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-[#18181B]">Catatan / Supplier</label>
                <input
                  type="text"
                  value={restockForm.notes}
                  onChange={(e) => setRestockForm({ ...restockForm, notes: e.target.value })}
                  placeholder="Contoh: Faktur No. 129 Supplier XYZ"
                  className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]"
                />
              </div>

              <div className="flex justify-end space-x-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowRestockModal(false)}
                  disabled={restocking}
                  className="px-4 py-2 border border-[#E5E7EB] rounded-xl text-sm font-medium text-[#18181B] hover:bg-[#F9FAFB] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Batal
                </button>
                <LoadingButton
                  type="submit"
                  loading={restocking}
                  className="px-4 py-2 bg-[#15803D] hover:bg-[#166534] text-white rounded-xl text-sm font-semibold"
                >
                  Konfirmasi Restock
                </LoadingButton>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
