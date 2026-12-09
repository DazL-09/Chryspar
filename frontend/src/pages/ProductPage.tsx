import React, { useState, useEffect, useMemo } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  type SortingState,
  useReactTable,
} from '@tanstack/react-table';
import { parseAsInteger, parseAsString, parseAsStringLiteral, useQueryStates } from 'nuqs';
import api from '../api/client';
import { resolveMediaUrl } from '../lib/media';
import { formatRupiah, fromDateRange, toDateRange } from '../lib/utils';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useAuth } from '../context/AuthContext';
import { ProductFormModal, type Category, type Product } from '@/components/products/ProductFormModal';
import { ProductStockModal } from '@/components/products/ProductStockModal';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { LoadingButton } from '@/components/ui/loading-button';
import { SortableHeader } from '@/components/ui/sortable-header';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { DateRangePicker, type DateRange } from '@/components/ui/date-range-picker';
import {
  Package,
  Plus,
  Search,
  Trash2,
  Edit,
  RefreshCw,
  AlertCircle,
  CheckCircle,
  X,
  SlidersHorizontal,
} from 'lucide-react';

const PAGE_SIZE = 20;

const STOCK_FILTERS = ['all', 'low', 'out'] as const;
const SORT_OPTIONS = ['name_asc', 'name_desc', 'price_asc', 'price_desc', 'stock_asc', 'stock_desc', 'created_desc'] as const;

const productColumnHelper = createColumnHelper<Product>();

interface ProductListResponse {
  data: Product[];
  success: boolean;
  message?: string;
  meta?: { total: number; page: number; page_size: number; total_pages: number };
}

export const ProductPage: React.FC = () => {
  const { store } = useAuth();
  const queryClient = useQueryClient();

  const [filters, setFilters] = useQueryStates(
    {
      q: parseAsString.withDefault(''),
      category: parseAsString.withDefault(''),
      stock: parseAsStringLiteral(STOCK_FILTERS).withDefault('all'),
      from: parseAsString.withDefault(''),
      to: parseAsString.withDefault(''),
      sort: parseAsStringLiteral(SORT_OPTIONS).withDefault('name_asc'),
      page: parseAsInteger.withDefault(1),
    },
    { history: 'push' }
  );

  const [searchInput, setSearchInput] = useState(filters.q);
  const debouncedSearch = useDebouncedValue(searchInput, 350);

  // Debounce the search box into the URL so every keystroke does not refetch.
  useEffect(() => {
    if (debouncedSearch === searchInput && debouncedSearch !== filters.q) {
      setFilters({ q: debouncedSearch || null, page: 1 });
    }
  }, [debouncedSearch, searchInput, filters.q, setFilters]);

  // Keep the box in sync when the URL changes (back/forward, reset).
  useEffect(() => {
    setSearchInput(filters.q);
  }, [filters.q]);

  const productQuery = useQuery({
    queryKey: [
      'products',
      store?.id ?? null,
      filters.q,
      filters.category,
      filters.stock,
      filters.from,
      filters.to,
      filters.sort,
      filters.page,
    ],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params: Record<string, string | number> = {
        page: filters.page,
        page_size: PAGE_SIZE,
        stock_status: filters.stock,
        sort: filters.sort,
      };
      if (filters.q) params.search = filters.q;
      if (filters.category) params.category_id = filters.category;
      if (filters.from) params.from = filters.from;
      if (filters.to) params.to = filters.to;
      if (store?.id) params.store_id = store.id;

      const res = await api.get<ProductListResponse>('/products', { params });
      if (!res.data?.success) {
        throw new Error(res.data?.message || 'Gagal mengambil data produk');
      }
      return res.data;
    },
  });

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: Category[] }>('/categories');
      return res.data?.data ?? [];
    },
  });

  const products = productQuery.data?.data ?? [];
  const meta = productQuery.data?.meta;
  const categories = categoriesQuery.data ?? [];
  const loading = productQuery.isLoading;

  // If a filter shrinks the result set below the current page, snap back.
  useEffect(() => {
    if (meta && filters.page > meta.total_pages) {
      setFilters({ page: meta.total_pages });
    }
  }, [meta, filters.page, setFilters]);

  const refreshProducts = () => {
    queryClient.invalidateQueries({ queryKey: ['products'] });
    queryClient.invalidateQueries({ queryKey: ['categories'] });
  };

  const resetFilters = () => {
    setSearchInput('');
    setFilters({
      q: null,
      category: null,
      stock: 'all',
      from: null,
      to: null,
      sort: 'name_asc',
      page: 1,
    });
  };

  const dateRange: DateRange = toDateRange(filters.from, filters.to);

  const handleDateRangeChange = (range: DateRange) => {
    setFilters({ ...fromDateRange(range), page: 1 });
  };

  const hasActiveFilters =
    Boolean(filters.q) ||
    Boolean(filters.category) ||
    filters.stock !== 'all' ||
    Boolean(filters.from) ||
    Boolean(filters.to) ||
    filters.sort !== 'name_asc';

  // Modals state
  const [formModalMode, setFormModalMode] = useState<'add' | 'edit' | null>(null);
  const [showRestockModal, setShowRestockModal] = useState(false);
  const [currentProduct, setCurrentProduct] = useState<Product | null>(null);

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<{ src: string; title: string } | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleOpenAdd = () => {
    setCurrentProduct(null);
    setFormModalMode('add');
  };

  const handleOpenEdit = (p: Product) => {
    setCurrentProduct(p);
    setFormModalMode('edit');
  };

  const handleOpenRestock = (p: Product) => {
    setCurrentProduct(p);
    setShowRestockModal(true);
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
        refreshProducts();
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Gagal menghapus produk.' });
    } finally {
      setDeletingId(null);
    }
  };

  const sorting = useMemo<SortingState>(() => {
    switch (filters.sort) {
      case 'name_desc':
        return [{ id: 'name', desc: true }];
      case 'price_asc':
        return [{ id: 'selling_price', desc: false }];
      case 'price_desc':
        return [{ id: 'selling_price', desc: true }];
      case 'stock_asc':
        return [{ id: 'current_stock', desc: false }];
      case 'stock_desc':
        return [{ id: 'current_stock', desc: true }];
      case 'name_asc':
      default:
        return [{ id: 'name', desc: false }];
    }
  }, [filters.sort]);

  const toggleColumnSort = (ascKey: (typeof SORT_OPTIONS)[number], descKey: (typeof SORT_OPTIONS)[number]) => {
    setFilters({
      sort: filters.sort === ascKey ? descKey : ascKey,
      page: 1,
    });
  };

  const columns = [
    productColumnHelper.accessor('name', {
      header: () => (
        <SortableHeader
          label="Produk"
          direction={filters.sort === 'name_asc' ? 'asc' : filters.sort === 'name_desc' ? 'desc' : null}
          onClick={() => toggleColumnSort('name_asc', 'name_desc')}
        />
      ),
      cell: ({ row }) => {
        const p = row.original;
        return (
          <div className="flex items-center space-x-3">
            {p.image_url ? (
              <button
                type="button"
                onClick={() => setPreviewImage({ src: resolveMediaUrl(p.image_url!) || p.image_url!, title: p.name })}
                title="Lihat Preview Gambar"
                className="flex-shrink-0 rounded-xl overflow-hidden border border-[#E5E7EB] hover:border-[#18181B] transition-colors focus:outline-none"
              >
                <img
                  src={resolveMediaUrl(p.image_url)}
                  alt={p.name}
                  className="w-10 h-10 object-cover"
                />
              </button>
            ) : (
              <div className="w-10 h-10 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] flex items-center justify-center flex-shrink-0">
                <Package className="w-5 h-5 text-[#15803D]" />
              </div>
            )}
            <div>
              <div className="font-semibold text-[#18181B]">{p.name}</div>
              <div className="text-xs text-[#71717A] mt-0.5 tabular-nums">Barcode: {p.barcode || '—'}</div>
            </div>
          </div>
        );
      },
    }),
    productColumnHelper.accessor('category_name', {
      header: 'Kategori',
      cell: ({ getValue }) => (
        <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#F4F4F5] text-[#18181B] border border-[#E5E7EB] whitespace-nowrap">
          {getValue() || 'Tanpa Kategori'}
        </span>
      ),
    }),
    productColumnHelper.accessor('selling_price', {
      header: () => (
        <div className="flex justify-end">
          <SortableHeader
            label="Harga Jual"
            align="right"
            direction={filters.sort === 'price_asc' ? 'asc' : filters.sort === 'price_desc' ? 'desc' : null}
            onClick={() => toggleColumnSort('price_asc', 'price_desc')}
          />
        </div>
      ),
      cell: ({ getValue }) => (
        <div className="text-right font-semibold text-[#18181B] tabular-nums">{formatRupiah(getValue())}</div>
      ),
    }),
    productColumnHelper.accessor('average_cost', {
      header: () => <div className="text-right">Harga Pokok (HPP)</div>,
      cell: ({ getValue }) => (
        <div className="text-right text-[#71717A] text-xs tabular-nums">{formatRupiah(getValue())}</div>
      ),
    }),
    productColumnHelper.accessor('current_stock', {
      header: () => (
        <SortableHeader
          label="Stok Real-Time"
          direction={filters.sort === 'stock_asc' ? 'asc' : filters.sort === 'stock_desc' ? 'desc' : null}
          onClick={() => toggleColumnSort('stock_asc', 'stock_desc')}
        />
      ),
      cell: ({ row }) => {
        const p = row.original;
        const isLow = p.current_stock <= p.min_stock;
        return (
          <div className="flex items-center space-x-2 tabular-nums">
            <span
              className={`font-bold ${
                p.current_stock <= 0 ? 'text-[#B91C1C]' : isLow ? 'text-[#B45309]' : 'text-[#15803D]'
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
        );
      },
    }),
    productColumnHelper.display({
      id: 'actions',
      header: () => <span className="block text-right">Aksi</span>,
      cell: ({ row }) => {
        const p = row.original;
        return (
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => handleOpenRestock(p)}
              disabled={deletingId !== null}
              className="px-2.5 py-1 text-xs font-semibold text-[#15803D] bg-[#F0FDF4] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              Atur Stok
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
          </div>
        );
      },
    }),
  ];

  const table = useReactTable({
    data: products,
    columns,
    state: { sorting },
    manualSorting: true,
    getCoreRowModel: getCoreRowModel(),
  });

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
      <div className="bg-white p-3 sm:p-4 rounded-xl border border-[#E5E7EB] space-y-3">
        <div className="flex items-center gap-2 md:gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari produk atau barcode..."
              className="w-full pl-9 pr-3 h-10 md:h-9 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]/20"
            />
          </div>

          {/* Mobile Filter Trigger */}
          <button
            type="button"
            onClick={() => setMobileFiltersOpen(true)}
            className="md:hidden inline-flex items-center justify-center gap-1.5 h-10 px-3 border border-[#E5E7EB] rounded-xl text-xs font-semibold text-[#18181B] bg-white hover:bg-[#F9FAFB] flex-shrink-0"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Filter</span>
            {hasActiveFilters && <span className="w-2 h-2 rounded-full bg-[#15803D]" />}
          </button>

          {/* Desktop/Tablet Inline Filters */}
          <div className="hidden md:flex md:flex-wrap lg:flex-nowrap items-center gap-2.5">
            <DateRangePicker value={dateRange} onChange={handleDateRangeChange} className="w-auto" />

            <div className="w-40 lg:w-44">
              <Select
                value={filters.category || 'ALL'}
                onValueChange={(val) => setFilters({ category: val === 'ALL' ? null : val, page: 1 })}
              >
                <SelectTrigger aria-label="Filter kategori">
                  <SelectValue placeholder="Semua Kategori" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Semua Kategori</SelectItem>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="w-36 lg:w-40">
              <Select
                value={filters.stock}
                onValueChange={(val) =>
                  setFilters({ stock: val as (typeof STOCK_FILTERS)[number], page: 1 })
                }
              >
                <SelectTrigger aria-label="Filter stok">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Stok</SelectItem>
                  <SelectItem value="low">Stok Rendah</SelectItem>
                  <SelectItem value="out">Stok Habis</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="w-40 lg:w-44">
              <Select
                value={filters.sort}
                onValueChange={(val) =>
                  setFilters({ sort: val as (typeof SORT_OPTIONS)[number], page: 1 })
                }
              >
                <SelectTrigger aria-label="Urutkan produk">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="name_asc">Nama (A–Z)</SelectItem>
                  <SelectItem value="name_desc">Nama (Z–A)</SelectItem>
                  <SelectItem value="price_asc">Harga Terendah</SelectItem>
                  <SelectItem value="price_desc">Harga Tertinggi</SelectItem>
                  <SelectItem value="stock_asc">Stok Terendah</SelectItem>
                  <SelectItem value="stock_desc">Stok Tertinggi</SelectItem>
                  <SelectItem value="created_desc">Terbaru</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <button
            type="button"
            onClick={() => productQuery.refetch()}
            title="Muat Ulang"
            aria-label="Muat Ulang"
            disabled={productQuery.isFetching}
            className="inline-flex items-center justify-center h-10 w-10 md:h-9 md:w-9 border border-[#E5E7EB] rounded-xl hover:bg-[#F9FAFB] text-[#71717A] hover:text-[#18181B] transition-colors disabled:opacity-50 flex-shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${productQuery.isFetching ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {hasActiveFilters && (
          <div className="flex items-center justify-between gap-3 text-xs text-[#71717A]">
            <span>Filter aktif diterapkan pada daftar produk.</span>
            <button
              type="button"
              onClick={resetFilters}
              className="font-semibold text-[#18181B] hover:underline"
            >
              Reset filter
            </button>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-[#E5E7EB] overflow-hidden">
        {productQuery.isError ? (
          <div className="p-10 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-[#B91C1C] mx-auto" />
            <p className="text-sm font-semibold text-[#18181B]">Gagal memuat daftar produk.</p>
            <p className="text-xs text-[#71717A]">
              {(productQuery.error as Error)?.message || 'Terjadi kesalahan saat mengambil data.'}
            </p>
            <button
              onClick={() => productQuery.refetch()}
              className="inline-flex items-center px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#18181B] text-white hover:bg-[#27272A]"
            >
              Coba lagi
            </button>
          </div>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-[#E5E7EB]">
              {loading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="p-4 space-y-3">
                    <div className="flex items-start gap-3">
                      <Skeleton className="w-11 h-11 rounded-xl flex-shrink-0" />
                      <div className="flex-1 space-y-1.5">
                        <Skeleton className="h-4 w-36" />
                        <Skeleton className="h-3 w-24" />
                      </div>
                      <Skeleton className="h-4 w-20" />
                    </div>
                    <div className="flex items-center justify-between">
                      <Skeleton className="h-5 w-24 rounded-full" />
                      <Skeleton className="h-8 w-32 rounded-lg" />
                    </div>
                  </div>
                ))
              ) : table.getRowModel().rows.length === 0 ? (
                <div className="text-center py-10 px-4 text-[#71717A]">
                  <p className="text-sm">Belum ada produk yang cocok dengan pencarian atau kriteria Anda.</p>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="mt-2 text-xs font-semibold text-[#18181B] hover:underline"
                    >
                      Reset filter
                    </button>
                  )}
                </div>
              ) : (
                table.getRowModel().rows.map((row) => {
                  const p = row.original;
                  const isLow = p.current_stock <= p.min_stock;
                  return (
                    <div key={p.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          {p.image_url ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewImage({ src: resolveMediaUrl(p.image_url!) || p.image_url!, title: p.name })
                              }
                              className="flex-shrink-0 rounded-xl overflow-hidden border border-[#E5E7EB]"
                            >
                              <img
                                src={resolveMediaUrl(p.image_url)}
                                alt={p.name}
                                className="w-11 h-11 object-cover"
                              />
                            </button>
                          ) : (
                            <div className="w-11 h-11 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] flex items-center justify-center flex-shrink-0">
                              <Package className="w-5 h-5 text-[#15803D]" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-[#18181B] truncate">{p.name}</div>
                            <div className="text-xs text-[#71717A] mt-0.5 tabular-nums truncate">
                              Barcode: {p.barcode || '—'}
                            </div>
                          </div>
                        </div>
                        <div className="text-right flex-shrink-0">
                          <div className="text-sm font-bold text-[#18181B] tabular-nums">
                            {formatRupiah(p.selling_price)}
                          </div>
                          <div className="text-[11px] text-[#71717A] tabular-nums">
                            HPP {formatRupiah(p.average_cost)}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#F4F4F5] text-[#18181B] border border-[#E5E7EB] whitespace-nowrap">
                            {p.category_name || 'Tanpa Kategori'}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold tabular-nums whitespace-nowrap border ${
                              p.current_stock <= 0
                                ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                                : isLow
                                ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                                : 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                            }`}
                          >
                            Stok: {p.current_stock} / min {p.min_stock}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenRestock(p)}
                            disabled={deletingId !== null}
                            className="px-2.5 py-1.5 text-xs font-semibold text-[#15803D] bg-[#F0FDF4] hover:bg-[#DCFCE7] border border-[#BBF7D0] rounded-lg whitespace-nowrap"
                          >
                            Atur Stok
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(p)}
                            title="Edit Produk"
                            disabled={deletingId !== null}
                            className="p-2 text-[#18181B] hover:bg-[#F4F4F5] rounded-lg border border-[#E5E7EB]"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                          <LoadingButton
                            onClick={() => handleDeleteProduct(p)}
                            title="Hapus Produk"
                            loading={deletingId === p.id}
                            disabled={deletingId !== null}
                            className="p-2 text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg border border-[#FECACA]"
                          >
                            {deletingId === p.id ? null : <Trash2 className="w-4 h-4" />}
                          </LoadingButton>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop/Tablet Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E5E7EB] text-left text-sm">
                <thead className="bg-[#F9FAFB] text-[#71717A] font-semibold uppercase text-xs tracking-wider">
                  {table.getHeaderGroups().map((headerGroup) => (
                    <tr key={headerGroup.id}>
                      {headerGroup.headers.map((header) => (
                        <th key={header.id} className="md:px-4 lg:px-6 py-3.5 whitespace-nowrap">
                          {header.isPlaceholder
                            ? null
                            : flexRender(header.column.columnDef.header, header.getContext())}
                        </th>
                      ))}
                    </tr>
                  ))}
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
                  ) : table.getRowModel().rows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center py-12 text-[#71717A]">
                        <p className="text-sm">Belum ada produk yang cocok dengan pencarian atau kriteria Anda.</p>
                        {hasActiveFilters && (
                          <button
                            type="button"
                            onClick={resetFilters}
                            className="mt-2 text-xs font-semibold text-[#18181B] hover:underline"
                          >
                            Reset filter
                          </button>
                        )}
                      </td>
                    </tr>
                  ) : (
                    table.getRowModel().rows.map((row) => (
                      <tr key={row.id} className="hover:bg-[#F9FAFB] transition-colors">
                        {row.getVisibleCells().map((cell) => (
                          <td key={cell.id} className="md:px-4 lg:px-6 py-4">
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {meta && meta.total > 0 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-[#E5E7EB] px-6 py-3 text-xs text-[#71717A]">
                <span className="tabular-nums">
                  Menampilkan {(meta.page - 1) * meta.page_size + 1}–
                  {Math.min(meta.page * meta.page_size, meta.total)} dari {meta.total} produk
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFilters({ page: Math.max(1, filters.page - 1) })}
                    disabled={meta.page <= 1}
                    className="px-3 py-1.5 rounded-xl border border-[#E5E7EB] font-semibold text-[#18181B] hover:bg-[#F9FAFB] disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Sebelumnya
                  </button>
                  <span className="tabular-nums font-semibold text-[#18181B]">
                    {meta.page} / {meta.total_pages}
                  </span>
                  <button
                    type="button"
                    onClick={() => setFilters({ page: Math.min(meta.total_pages, filters.page + 1) })}
                    disabled={meta.page >= meta.total_pages}
                    className="px-3 py-1.5 rounded-xl border border-[#E5E7EB] font-semibold text-[#18181B] hover:bg-[#F9FAFB] disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Berikutnya
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <ProductFormModal
        open={formModalMode !== null}
        mode={formModalMode ?? 'add'}
        product={currentProduct}
        categories={categories}
        storeId={store?.id}
        onClose={() => setFormModalMode(null)}
        onSuccess={(text) => {
          setMessage({ type: 'success', text });
          setFormModalMode(null);
          refreshProducts();
        }}
        onError={(text) => setMessage({ type: 'error', text })}
      />

      <ProductStockModal
        open={showRestockModal}
        product={currentProduct}
        storeId={store?.id}
        onClose={() => setShowRestockModal(false)}
        onSuccess={(text) => {
          setMessage({ type: 'success', text });
          setShowRestockModal(false);
          refreshProducts();
        }}
        onError={(text) => setMessage({ type: 'error', text })}
      />

      <Dialog open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Filter Produk</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-[#71717A]">Rentang Tanggal</label>
              <DateRangePicker value={dateRange} onChange={handleDateRangeChange} className="w-full" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-[#71717A]">Kategori</label>
              <Select
                value={filters.category || 'ALL'}
                onValueChange={(val) => setFilters({ category: val === 'ALL' ? null : val, page: 1 })}
              >
                <SelectTrigger aria-label="Filter kategori">
                  <SelectValue placeholder="Semua Kategori" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Semua Kategori</SelectItem>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-[#71717A]">Status Stok</label>
              <Select
                value={filters.stock}
                onValueChange={(val) =>
                  setFilters({ stock: val as (typeof STOCK_FILTERS)[number], page: 1 })
                }
              >
                <SelectTrigger aria-label="Filter stok">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Stok</SelectItem>
                  <SelectItem value="low">Stok Rendah</SelectItem>
                  <SelectItem value="out">Stok Habis</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-[#71717A]">Urutkan</label>
              <Select
                value={filters.sort}
                onValueChange={(val) =>
                  setFilters({ sort: val as (typeof SORT_OPTIONS)[number], page: 1 })
                }
              >
                <SelectTrigger aria-label="Urutkan produk">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="name_asc">Nama (A–Z)</SelectItem>
                  <SelectItem value="name_desc">Nama (Z–A)</SelectItem>
                  <SelectItem value="price_asc">Harga Terendah</SelectItem>
                  <SelectItem value="price_desc">Harga Tertinggi</SelectItem>
                  <SelectItem value="stock_asc">Stok Terendah</SelectItem>
                  <SelectItem value="stock_desc">Stok Tertinggi</SelectItem>
                  <SelectItem value="created_desc">Terbaru</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                resetFilters();
                setMobileFiltersOpen(false);
              }}
            >
              Reset
            </Button>
            <Button
              type="button"
              onClick={() => setMobileFiltersOpen(false)}
              className="bg-[#18181B] text-white hover:bg-[#27272A]"
            >
              Terapkan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(previewImage)} onOpenChange={(open) => { if (!open) setPreviewImage(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{previewImage?.title || 'Preview Gambar Produk'}</DialogTitle>
          </DialogHeader>
          {previewImage && (
            <div className="flex items-center justify-center bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl p-3">
              <img
                src={previewImage.src}
                alt={previewImage.title}
                className="max-h-[70vh] w-auto rounded-xl object-contain"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};
