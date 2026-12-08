import React, { useState, useEffect } from 'react';
import api from '../api/client';
import { cachedGet } from '../api/cache';
import { Skeleton } from '@/components/ui/skeleton';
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
    fetchProducts();
    fetchCategories();
  }, [search, selectedCategory]);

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
      };

      const res = await api.post('/products', payload);
      if (res.data.success) {
        setMessage({ type: 'success', text: 'Produk SKU berhasil ditambahkan.' });
        setShowAddModal(false);
        fetchProducts();
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Gagal menambahkan produk.' });
    }
  };

  const handleUpdateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentProduct) return;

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
    }
  };

  const handleDeleteProduct = async (p: Product) => {
    if (!window.confirm(`Yakin ingin menghapus produk "${p.name}"? Riwayat transaksi tetap aman tersimpan.`)) {
      return;
    }

    try {
      const res = await api.delete(`/products/${p.id}`);
      if (res.data.success) {
        setMessage({ type: 'success', text: res.data.message });
        fetchProducts();
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Gagal menghapus produk.' });
    }
  };

  const handleRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentProduct) return;

    try {
      const res = await api.post('/inventory/restock', {
        product_id: currentProduct.id,
        quantity: Number(restockForm.quantity),
        unit_cost: Number(restockForm.unit_cost),
        notes: restockForm.notes,
      });

      if (res.data.success) {
        setMessage({ type: 'success', text: 'Restock berhasil. HPP Moving Average telah diperbarui.' });
        setShowRestockModal(false);
        fetchProducts();
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Gagal melakukan restock.' });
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
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Katalog Master Produk</h1>
          <p className="text-sm text-gray-500">
            Kelola data SKU produk, barcode unik, harga jual seragam, dan pemantauan stok real-time.
          </p>
        </div>
        <button
          onClick={handleOpenAdd}
          className="inline-flex items-center justify-center px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm rounded-lg shadow-sm transition-colors"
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
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-red-50 text-red-800 border border-red-200'
          }`}
        >
          <div className="flex items-center space-x-2">
            {message.type === 'success' ? (
              <CheckCircle className="w-5 h-5 text-emerald-600" />
            ) : (
              <AlertCircle className="w-5 h-5 text-red-600" />
            )}
            <span>{message.text}</span>
          </div>
          <button onClick={() => setMessage(null)} className="text-gray-400 hover:text-gray-600">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm flex flex-col md:flex-row items-center gap-4">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-3.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari berdasarkan nama produk atau nomor barcode..."
            className="w-full pl-9 pr-4 py-2 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
          />
        </div>
        <div className="w-full md:w-56">
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="w-full py-2 px-3 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white"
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
          className="p-2 border border-gray-200 rounded-lg hover:bg-gray-50 text-gray-600 transition-colors"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 text-left text-sm">
            <thead className="bg-gray-50 text-gray-600 font-semibold uppercase text-xs tracking-wider">
              <tr>
                <th className="px-6 py-3.5">Produk</th>
                <th className="px-6 py-3.5">Kategori</th>
                <th className="px-6 py-3.5">Harga Jual</th>
                <th className="px-6 py-3.5">HPP (Moving Avg)</th>
                <th className="px-6 py-3.5">Stok Real-Time</th>
                <th className="px-6 py-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-6 py-4">
                      <div className="flex items-center space-x-3">
                        <Skeleton className="w-10 h-10 rounded-lg" />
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
                  <td colSpan={6} className="text-center py-12 text-gray-400">
                    Belum ada produk yang cocok dengan pencarian atau kriteria Anda.
                  </td>
                </tr>
              ) : (
                products.map((p) => {
                  const isLow = p.current_stock <= p.min_stock;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center space-x-3">
                          {p.image_url ? (
                            <img
                              src={p.image_url}
                              alt={p.name}
                              className="w-10 h-10 rounded-lg object-cover border border-gray-200 flex-shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center flex-shrink-0">
                              <Package className="w-5 h-5 text-emerald-600" />
                            </div>
                          )}
                          <div>
                            <div className="font-semibold text-gray-900">{p.name}</div>
                            <div className="text-xs text-gray-500 flex items-center space-x-2 mt-0.5">
                              <span>Barcode: {p.barcode || '—'}</span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700">
                          {p.category_name || 'Tanpa Kategori'}
                        </span>
                      </td>
                      <td className="px-6 py-4 font-semibold text-gray-900">
                        {formatRupiah(p.selling_price)}
                      </td>
                      <td className="px-6 py-4 text-gray-600 text-xs">
                        {formatRupiah(p.average_cost)}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center space-x-2">
                          <span
                            className={`font-bold ${
                              p.current_stock <= 0
                                ? 'text-red-600'
                                : isLow
                                ? 'text-amber-600'
                                : 'text-emerald-700'
                            }`}
                          >
                            {p.current_stock}
                          </span>
                          <span className="text-xs text-gray-400">/ min {p.min_stock}</span>
                          {isLow && (
                            <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-amber-100 text-amber-800">
                              LOW
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-right space-x-1">
                        <button
                          onClick={() => handleOpenRestock(p)}
                          title="Restock Masuk"
                          className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-md transition-colors"
                        >
                          <ArrowUpDown className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleOpenEdit(p)}
                          title="Edit Produk"
                          className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-md transition-colors"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteProduct(p)}
                          title="Hapus Produk (Soft Delete)"
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-md transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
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
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
              <h2 className="text-lg font-bold text-gray-900">Tambah Produk SKU Baru</h2>
              <button onClick={() => setShowAddModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateProduct} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-gray-700">Nama Produk *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Contoh: Kopi Susu Aren 250ml"
                  className="mt-1 block w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-gray-700">Barcode / SKU</label>
                  <input
                    type="text"
                    value={form.barcode}
                    onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                    placeholder="Contoh: 89912345678"
                    className="mt-1 block w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-gray-700">Kategori</label>
                  <select
                    value={form.category_id}
                    onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                    className="mt-1 block w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white"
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
                  <label className="block text-xs font-semibold uppercase text-gray-700">
                    Harga Jual (Rp) *
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={form.selling_price}
                    onChange={(e) => setForm({ ...form, selling_price: e.target.value })}
                    placeholder="25000"
                    className="mt-1 block w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-gray-700">
                    Batas Minimum Stok
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={form.min_stock}
                    onChange={(e) => setForm({ ...form, min_stock: e.target.value })}
                    placeholder="5"
                    className="mt-1 block w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <span className="block text-xs font-bold text-slate-700 uppercase mb-2">
                  Saldo Awal Persediaan (Opsional)
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-gray-600">Stok Awal (pcs)</label>
                    <input
                      type="number"
                      min={0}
                      value={form.initial_stock}
                      onChange={(e) => setForm({ ...form, initial_stock: e.target.value })}
                      placeholder="0"
                      className="mt-1 block w-full px-3 py-1.5 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-gray-600">Harga Pokok / Modal (Rp)</label>
                    <input
                      type="number"
                      min={0}
                      value={form.initial_cost}
                      onChange={(e) => setForm({ ...form, initial_cost: e.target.value })}
                      placeholder="0"
                      className="mt-1 block w-full px-3 py-1.5 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold uppercase text-gray-700">Foto Produk (product-images)</label>
                <div className="flex items-center space-x-3">
                  {form.image_url && (
                    <img
                      src={form.image_url}
                      alt="Preview"
                      className="w-12 h-12 rounded-lg object-cover border border-gray-200 flex-shrink-0"
                    />
                  )}
                  <input
                    type="text"
                    value={form.image_url}
                    onChange={(e) => setForm({ ...form, image_url: e.target.value })}
                    placeholder="https://... atau upload file"
                    className="flex-1 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  />
                  <label className="inline-flex items-center px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer">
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
                  className="px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold shadow-sm"
                >
                  Simpan Produk
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Edit Product */}
      {showEditModal && currentProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
              <h2 className="text-lg font-bold text-gray-900">Edit Data Produk</h2>
              <button onClick={() => setShowEditModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleUpdateProduct} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-gray-700">Nama Produk *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="mt-1 block w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-gray-700">Barcode / SKU</label>
                  <input
                    type="text"
                    value={form.barcode}
                    onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                    className="mt-1 block w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-gray-700">Kategori</label>
                  <select
                    value={form.category_id}
                    onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                    className="mt-1 block w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white"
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
                  <label className="block text-xs font-semibold uppercase text-gray-700">
                    Harga Jual (Rp) *
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={form.selling_price}
                    onChange={(e) => setForm({ ...form, selling_price: e.target.value })}
                    className="mt-1 block w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-gray-700">
                    Batas Minimum Stok
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={form.min_stock}
                    onChange={(e) => setForm({ ...form, min_stock: e.target.value })}
                    className="mt-1 block w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold uppercase text-gray-700">Foto Produk (product-images)</label>
                <div className="flex items-center space-x-3">
                  {form.image_url && (
                    <img
                      src={form.image_url}
                      alt="Preview"
                      className="w-12 h-12 rounded-lg object-cover border border-gray-200 flex-shrink-0"
                    />
                  )}
                  <input
                    type="text"
                    value={form.image_url}
                    onChange={(e) => setForm({ ...form, image_url: e.target.value })}
                    placeholder="https://... atau upload file"
                    className="flex-1 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  />
                  <label className="inline-flex items-center px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer">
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
                  className="px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold shadow-sm"
                >
                  Perbarui Produk
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Restock Moving Average */}
      {showRestockModal && currentProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
              <div>
                <h2 className="text-lg font-bold text-gray-900">Restock Barang Masuk</h2>
                <p className="text-xs text-gray-500">Perhitungan HPP Moving Average (ADR-005)</p>
              </div>
              <button onClick={() => setShowRestockModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleRestock} className="space-y-4">
              <div className="bg-slate-50 p-3 rounded-lg text-xs space-y-1">
                <div>
                  <span className="text-gray-500">Produk:</span>{' '}
                  <strong className="text-gray-800">{currentProduct.name}</strong>
                </div>
                <div>
                  <span className="text-gray-500">Stok Saat Ini:</span>{' '}
                  <span className="font-semibold text-emerald-600">{currentProduct.current_stock} pcs</span>
                </div>
                <div>
                  <span className="text-gray-500">HPP Rata-Rata Berjalan:</span>{' '}
                  <span className="font-semibold text-gray-800">{formatRupiah(currentProduct.average_cost)}</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-gray-700">
                  Jumlah Tambahan Stok (pcs) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  value={restockForm.quantity}
                  onChange={(e) => setRestockForm({ ...restockForm, quantity: e.target.value })}
                  className="mt-1 block w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-gray-700">
                  Harga Beli Satuan Baru (Rp) *
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  value={restockForm.unit_cost}
                  onChange={(e) => setRestockForm({ ...restockForm, unit_cost: e.target.value })}
                  className="mt-1 block w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-gray-700">Catatan / Supplier</label>
                <input
                  type="text"
                  value={restockForm.notes}
                  onChange={(e) => setRestockForm({ ...restockForm, notes: e.target.value })}
                  placeholder="Contoh: Faktur No. 129 Supplier XYZ"
                  className="mt-1 block w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                />
              </div>

              <div className="flex justify-end space-x-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowRestockModal(false)}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold shadow-sm"
                >
                  Konfirmasi Restock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
