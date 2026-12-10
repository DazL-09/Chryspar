import React, { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { parseAsString, useQueryStates } from 'nuqs';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { resolveMediaUrl } from '../lib/media';
import { formatRupiah, fromDateRange, toDateRange, toIsoEnd, toIsoStart } from '../lib/utils';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { SortableHeader } from '@/components/ui/sortable-header';
import { useTableSort } from '@/hooks/useTableSort';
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
  ShoppingBag,
  Search,
  RefreshCw,
  Eye,
  Ban,
  CheckCircle,
  AlertCircle,
  AlertTriangle,
  X,
  CreditCard,
  User,
  SlidersHorizontal,
  Store,
  Calendar,
} from 'lucide-react';

interface OrderItem {
  id: string;
  invoice_number: string;
  store_name: string;
  cashier_name: string;
  total_amount: number;
  total_cogs: number;
  payment_method: string;
  qris_proof_url?: string | null;
  status: 'COMPLETED' | 'VOID' | 'VOIDED';
  needs_review: boolean;
  void_reason: string | null;
  void_at: string | null;
  created_at: string;
  item_count: number;
}

export const OrdersPage: React.FC = () => {
  const { company, store } = useAuth();
  const queryClient = useQueryClient();

  const [filters, setFilters] = useQueryStates(
    {
      q: parseAsString.withDefault(''),
      status: parseAsString.withDefault(''),
      from: parseAsString.withDefault(''),
      to: parseAsString.withDefault(''),
    },
    { history: 'push' }
  );

  const [searchInput, setSearchInput] = useState(filters.q);
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [showVoidModal, setShowVoidModal] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [voidLoading, setVoidLoading] = useState(false);
  const [qrisPreviewUrl, setQrisPreviewUrl] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const debouncedSearch = useDebouncedValue(searchInput, 350);

  useEffect(() => {
    if (debouncedSearch === searchInput && debouncedSearch !== filters.q) {
      setFilters({ q: debouncedSearch || null });
    }
  }, [debouncedSearch, searchInput, filters.q, setFilters]);

  useEffect(() => {
    setSearchInput(filters.q);
  }, [filters.q]);

  const ordersQuery = useQuery({
    queryKey: ['orders', company?.id ?? null, store?.id ?? null, filters.q, filters.status, filters.from, filters.to],
    queryFn: async () => {
      const params: Record<string, string> = {};
      if (store?.id) params.store_id = store.id;
      if (filters.q) params.search = filters.q;
      if (filters.status) params.status = filters.status;
      if (filters.from) params.from = toIsoStart(filters.from);
      if (filters.to) params.to = toIsoEnd(filters.to);

      const res = await api.get<{
        success: boolean;
        data: OrderItem[];
        summary?: {
          completed_revenue: number;
          completed_count: number;
          void_amount: number;
        };
      }>('/orders', { params });
      if (!res.data?.success) {
        throw new Error('Gagal mengambil data pesanan');
      }
      return {
        items: res.data.data,
        summary: res.data.summary,
      };
    },
  });

  const orders = ordersQuery.data?.items ?? [];
  const serverSummary = ordersQuery.data?.summary;
  const loading = ordersQuery.isLoading;

  const {
    sortedItems: sortedOrders,
    toggleSort: toggleOrderSort,
    getDirection: getOrderSortDir,
  } = useTableSort(orders, {
    invoice: (o) => o.invoice_number,
    created_at: (o) => new Date(o.created_at).getTime(),
    payment_method: (o) => o.payment_method,
    total_amount: (o) => Number(o.total_amount ?? 0),
    status: (o) => o.status,
  });

  const dateRange: DateRange = toDateRange(filters.from, filters.to);

  const handleDateRangeChange = (range: DateRange) => {
    setFilters(fromDateRange(range));
  };

  const hasActiveFilters = Boolean(filters.q) || Boolean(filters.status) || Boolean(filters.from) || Boolean(filters.to);

  const resetFilters = () => {
    setSearchInput('');
    setFilters({ q: null, status: null, from: null, to: null });
  };

  const refreshOrders = () => {
    queryClient.invalidateQueries({ queryKey: ['orders'] });
  };

  const viewOrderDetail = async (order: OrderItem) => {
    try {
      const res = await api.get(`/orders/${order.id}`);
      if (res.data.success) {
        setSelectedOrder(res.data.data);
        setShowDetailModal(true);
      }
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Gagal memuat detail pesanan',
      });
    }
  };

  const openVoidModal = (order: OrderItem) => {
    setSelectedOrder(order);
    setVoidReason('');
    setShowVoidModal(true);
  };

  const handleVoidSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;

    try {
      setVoidLoading(true);
      const res = await api.post(`/orders/${selectedOrder.id}/void`, {
        reason: voidReason || 'Pembatalan transaksi oleh Owner',
      });

      if (res.data.success) {
        setMessage({ type: 'success', text: res.data.message });
        setShowVoidModal(false);
        refreshOrders();
        queryClient.invalidateQueries({ queryKey: ['reports'] });
        queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        queryClient.invalidateQueries({ queryKey: ['products'] });
        queryClient.invalidateQueries({ queryKey: ['shifts'] });
        queryClient.invalidateQueries({ queryKey: ['needs-review'] });
      }
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Gagal membatalkan pesanan',
      });
    } finally {
      setVoidLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <ShoppingBag className="w-6 h-6 text-emerald-600" />
            Riwayat Pesanan & Transaksi Kasir
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Daftar transaksi kasir, status pembayaran, dan pembatalan pesanan
          </p>
        </div>
        <button
          onClick={() => ordersQuery.refetch()}
          disabled={ordersQuery.isFetching}
          className="inline-flex items-center px-3.5 py-2 border border-slate-300 rounded-lg shadow-sm text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 mr-2 ${ordersQuery.isFetching ? 'animate-spin' : ''}`} />
          Muat Ulang
        </button>
      </div>

      {message && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between ${
            message.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-center space-x-2 text-sm">
            {message.type === 'success' ? (
              <CheckCircle className="w-5 h-5 text-emerald-600 flex-shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0" />
            )}
            <span>{message.text}</span>
          </div>
          <button
            onClick={() => setMessage(null)}
            className="text-slate-400 hover:text-slate-600 p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="bg-white p-3 sm:p-4 rounded-xl border border-slate-200 shadow-sm space-y-3">
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="flex-1 w-full relative min-w-0">
            <input
              type="text"
              placeholder="Cari no. invoice..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full pl-9 pr-3 h-10 md:h-9 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/20"
            />
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          </div>

          <button
            type="button"
            onClick={() => setMobileFiltersOpen(true)}
            className="md:hidden inline-flex items-center justify-center gap-1.5 h-10 px-3 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 flex-shrink-0"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Filter</span>
            {hasActiveFilters && <span className="w-2 h-2 rounded-full bg-emerald-600" />}
          </button>

          <div className="hidden md:flex items-center gap-2.5">
            <DateRangePicker value={dateRange} onChange={handleDateRangeChange} className="w-auto" />

            <div className="w-48">
              <Select
                value={filters.status || 'ALL'}
                onValueChange={(val) => setFilters({ status: val === 'ALL' ? null : val })}
              >
                <SelectTrigger aria-label="Filter status pesanan">
                  <SelectValue placeholder="Semua Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Semua Status</SelectItem>
                  <SelectItem value="COMPLETED">Selesai (COMPLETED)</SelectItem>
                  <SelectItem value="VOIDED">Dibatalkan (VOIDED)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        {hasActiveFilters && (
          <div className="flex items-center justify-between gap-3 text-xs text-slate-500">
            <span>Filter aktif diterapkan pada daftar pesanan.</span>
            <button type="button" onClick={resetFilters} className="font-semibold text-slate-900 hover:underline">
              Reset filter
            </button>
          </div>
        )}
      </div>

      {ordersQuery.isError && (
        <div className="p-4 bg-[#FEF2F2] border border-[#FECACA] rounded-xl flex items-center justify-between gap-3 text-sm text-[#B91C1C]">
          <span>Gagal memuat pesanan. {(ordersQuery.error as Error)?.message}</span>
          <button onClick={() => ordersQuery.refetch()} className="font-semibold underline">
            Coba lagi
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">Total Penjualan (Filter Ini)</p>
          {loading ? (
            <Skeleton className="h-7 w-32 mt-1.5" />
          ) : (
            <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
              {formatRupiah(
                serverSummary?.completed_revenue ??
                  orders
                    .filter((o) => o.status !== 'VOID' && o.status !== 'VOIDED')
                    .reduce((sum, o) => sum + Number(o.total_amount || 0), 0)
              )}
            </p>
          )}
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">Pesanan Selesai</p>
          {loading ? (
            <Skeleton className="h-7 w-20 mt-1.5" />
          ) : (
            <p className="text-xl font-bold text-emerald-700 mt-1 tabular-nums">
              {serverSummary?.completed_count ??
                orders.filter((o) => o.status !== 'VOID' && o.status !== 'VOIDED').length}{' '}
              Transaksi
            </p>
          )}
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">Dibatalkan (Void)</p>
          {loading ? (
            <Skeleton className="h-7 w-28 mt-1.5" />
          ) : (
            <p className="text-xl font-bold text-red-600 mt-1 tabular-nums">
              {formatRupiah(
                serverSummary?.void_amount ??
                  orders
                    .filter((o) => o.status === 'VOID' || o.status === 'VOIDED')
                    .reduce((sum, o) => sum + Number(o.total_amount || 0), 0)
              )}
            </p>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="md:hidden divide-y divide-slate-100">
          {loading ? (
            Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="p-4 space-y-2.5">
                <div className="flex justify-between">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-4 w-24" />
                </div>
                <Skeleton className="h-3 w-40" />
                <div className="flex justify-between pt-1">
                  <Skeleton className="h-5 w-24 rounded-full" />
                  <Skeleton className="h-8 w-28 rounded-lg" />
                </div>
              </div>
            ))
          ) : sortedOrders.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-slate-400">
              Tidak ada pesanan yang sesuai filter.
            </div>
          ) : (
            sortedOrders.map((o) => {
              const isVoided = o.status === 'VOID' || o.status === 'VOIDED';
              return (
                <div key={o.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono font-semibold text-sm text-slate-900 truncate">
                        {o.invoice_number}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {new Date(o.created_at).toLocaleDateString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                        })}{' '}
                        {new Date(o.created_at).toLocaleTimeString('id-ID', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}{' '}
                        &bull; {o.item_count} item
                      </div>
                    </div>
                    <div className="font-mono font-bold text-sm text-slate-900 tabular-nums flex-shrink-0">
                      {formatRupiah(o.total_amount)}
                    </div>
                  </div>

                  <div className="text-xs text-slate-600">
                    {o.cashier_name || 'Kasir Offline'} &bull; {o.store_name} &bull; {o.payment_method}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isVoided ? (
                        <span className="px-2 py-0.5 rounded text-xs font-semibold bg-red-100 text-red-700 border border-red-200 whitespace-nowrap">
                          VOIDED
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200 whitespace-nowrap">
                          COMPLETED
                        </span>
                      )}
                      {o.needs_review && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 whitespace-nowrap">
                          <AlertTriangle className="w-3 h-3 mr-1 text-amber-600" />
                          Stok Minus
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => viewOrderDetail(o)}
                        className="px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg"
                      >
                        Detail
                      </button>
                      {!isVoided && (
                        <button
                          type="button"
                          onClick={() => openVoidModal(o)}
                          className="px-3 py-1.5 text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-lg"
                        >
                          Void
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-slate-600 uppercase text-xs font-semibold">
              <tr>
                <th className="px-5 py-3">
                  <SortableHeader label="No. Invoice" direction={getOrderSortDir('invoice')} onClick={() => toggleOrderSort('invoice')} />
                </th>
                <th className="px-5 py-3">
                  <SortableHeader label="Waktu Transaksi" direction={getOrderSortDir('created_at')} onClick={() => toggleOrderSort('created_at')} />
                </th>
                <th className="px-5 py-3">Kasir &amp; Toko</th>
                <th className="px-5 py-3">
                  <SortableHeader label="Metode Bayar" direction={getOrderSortDir('payment_method')} onClick={() => toggleOrderSort('payment_method')} />
                </th>
                <th className="px-5 py-3 text-right">
                  <SortableHeader label="Nilai Transaksi" align="right" direction={getOrderSortDir('total_amount')} onClick={() => toggleOrderSort('total_amount')} />
                </th>
                <th className="px-5 py-3 text-center">
                  <SortableHeader label="Status" align="center" direction={getOrderSortDir('status')} onClick={() => toggleOrderSort('status')} />
                </th>
                <th className="px-5 py-3 text-center">Anomali Stok</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-5 py-4"><Skeleton className="h-4 w-28" /></td>
                    <td className="px-5 py-4"><Skeleton className="h-4 w-32" /></td>
                    <td className="px-5 py-4"><Skeleton className="h-4 w-28" /></td>
                    <td className="px-5 py-4"><Skeleton className="h-4 w-16" /></td>
                    <td className="px-5 py-4 text-right"><Skeleton className="h-4 w-24 ml-auto" /></td>
                    <td className="px-5 py-4 text-center"><Skeleton className="h-5 w-16 mx-auto rounded-full" /></td>
                    <td className="px-5 py-4 text-center"><Skeleton className="h-5 w-16 mx-auto rounded-full" /></td>
                    <td className="px-5 py-4 text-right"><Skeleton className="h-4 w-16 ml-auto" /></td>
                  </tr>
                ))
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-slate-400">
                    Tidak ada pesanan yang sesuai filter.
                  </td>
                </tr>
              ) : (
                sortedOrders.map((o) => {
                  const isVoided = o.status === 'VOID' || o.status === 'VOIDED';

                  return (
                    <tr key={o.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-5 py-4">
                        <div className="font-mono font-semibold text-slate-900">{o.invoice_number}</div>
                        <div className="text-xs text-slate-400 mt-0.5">{o.item_count} macam barang</div>
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-600">
                        {new Date(o.created_at).toLocaleDateString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}{' '}
                        {new Date(o.created_at).toLocaleTimeString('id-ID', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="px-5 py-4">
                        <div className="text-xs font-medium text-slate-800">{o.cashier_name || 'Kasir Offline'}</div>
                        <div className="text-xs text-slate-400">{o.store_name}</div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-slate-100 text-slate-700">
                            <CreditCard className="w-3 h-3 mr-1 text-slate-400" />
                            {o.payment_method}
                          </span>
                          {o.qris_proof_url && (
                            <button
                              type="button"
                              onClick={() => setQrisPreviewUrl(resolveMediaUrl(o.qris_proof_url) ?? null)}
                              title="Lihat Bukti QRIS"
                              className="group relative rounded border border-slate-200 overflow-hidden hover:ring-2 hover:ring-emerald-500 transition"
                            >
                              <img
                                src={resolveMediaUrl(o.qris_proof_url)}
                                alt={`Bukti QRIS ${o.invoice_number}`}
                                className="w-7 h-7 object-cover"
                              />
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-4 text-right font-mono font-bold text-slate-900">
                        {formatRupiah(o.total_amount)}
                      </td>
                      <td className="px-5 py-4 text-center">
                        {isVoided ? (
                          <span className="px-2 py-0.5 rounded text-xs font-semibold bg-red-100 text-red-700 border border-red-200">
                            VOIDED
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            COMPLETED
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-center">
                        {o.needs_review ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
                            <AlertTriangle className="w-3 h-3 mr-1 text-amber-600" />
                            Stok Minus
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">-</span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-right space-x-2">
                        <button
                          onClick={() => viewOrderDetail(o)}
                          className="text-xs font-medium text-emerald-600 hover:text-emerald-700 hover:underline"
                        >
                          Detail
                        </button>
                        {!isVoided && (
                          <button
                            onClick={() => openVoidModal(o)}
                            className="text-xs font-medium text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100 px-2 py-1 rounded"
                          >
                            Void Order
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Filter Pesanan</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-slate-500">Rentang Tanggal</label>
              <DateRangePicker value={dateRange} onChange={handleDateRangeChange} className="w-full" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-slate-500">Status Pesanan</label>
              <Select
                value={filters.status || 'ALL'}
                onValueChange={(val) => setFilters({ status: val === 'ALL' ? null : val })}
              >
                <SelectTrigger aria-label="Filter status pesanan">
                  <SelectValue placeholder="Semua Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Semua Status</SelectItem>
                  <SelectItem value="COMPLETED">Selesai (COMPLETED)</SelectItem>
                  <SelectItem value="VOIDED">Dibatalkan (VOIDED)</SelectItem>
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
              className="bg-slate-900 text-white hover:bg-slate-800"
            >
              Terapkan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {showDetailModal && selectedOrder && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100">
              <div>
                <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <ShoppingBag className="w-5 h-5 text-emerald-600" />
                  Detail Pesanan #{selectedOrder.invoice_number}
                </h3>
                <span className="text-xs text-slate-400">
                  {new Date(selectedOrder.created_at).toLocaleString('id-ID')}
                </span>
              </div>
              <button
                onClick={() => setShowDetailModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="py-4 space-y-3 text-sm">
              <div className="bg-slate-50 p-3 rounded-lg text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Cabang:</span>
                  <span className="font-semibold text-slate-800">{selectedOrder.store_name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Kasir:</span>
                  <span className="font-semibold text-slate-800">{selectedOrder.cashier_name || 'Kasir Offline'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Status:</span>
                  <span className="font-semibold">{selectedOrder.status}</span>
                </div>
                {selectedOrder.void_reason && (
                  <div className="text-red-600 pt-1 border-t border-slate-200">
                    Alasan Void: <strong>{selectedOrder.void_reason}</strong>
                  </div>
                )}
              </div>

              <div className="pt-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                  Daftar Barang Dibeli:
                </div>
                <div className="max-h-56 overflow-y-auto space-y-2 border border-slate-100 rounded-lg p-2.5 bg-white">
                  {selectedOrder.items?.map((item: any) => (
                    <div key={item.id} className="text-xs border-b border-slate-50 pb-1.5 last:border-0 last:pb-0">
                      <div className="flex justify-between font-semibold text-slate-900">
                        <span>{item.product_name}</span>
                        <span>{formatRupiah(item.subtotal)}</span>
                      </div>
                      <div className="flex justify-between text-slate-400 text-[11px] mt-0.5">
                        <span>
                          {item.quantity} x {formatRupiah(item.unit_price)}
                        </span>
                        <span>Snapshot HPP: {formatRupiah(item.unit_cost_snapshot)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex justify-between items-center text-sm">
                <span className="font-semibold text-slate-700">Total Transaksi:</span>
                <span className="font-mono font-bold text-lg text-emerald-700">
                  {formatRupiah(selectedOrder.total_amount)}
                </span>
              </div>

              {selectedOrder.qris_proof_url && (
                <div className="pt-2 border-t border-slate-100">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                    Bukti Pembayaran QRIS
                  </div>
                  <button
                    type="button"
                    onClick={() => setQrisPreviewUrl(resolveMediaUrl(selectedOrder.qris_proof_url) ?? null)}
                    className="block rounded-lg overflow-hidden border border-slate-200 hover:ring-2 hover:ring-emerald-500 transition"
                  >
                    <img
                      src={resolveMediaUrl(selectedOrder.qris_proof_url)}
                      alt={`Bukti QRIS ${selectedOrder.invoice_number}`}
                      className="max-h-40 w-auto object-contain bg-slate-50"
                    />
                  </button>
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-100 flex justify-end">
              <button
                onClick={() => setShowDetailModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm font-medium"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {showVoidModal && selectedOrder && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100">
              <h3 className="text-lg font-bold text-red-600 flex items-center gap-2">
                <Ban className="w-5 h-5 text-red-600" />
                Konfirmasi Void Order
              </h3>
              <button
                onClick={() => setShowVoidModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleVoidSubmit} className="space-y-4 py-4">
              <p className="text-sm text-slate-600">
                Apakah Anda yakin ingin membatalkan transaksi #{selectedOrder.invoice_number} senilai{' '}
                <strong className="text-slate-900">{formatRupiah(selectedOrder.total_amount)}</strong>?
              </p>

              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 space-y-1">
                <div>• Status pesanan akan berubah menjadi <strong>VOIDED</strong>.</div>
                <div>• Seluruh item barang akan dikembalikan ke stok persediaan (mutasi <strong>VOID_REVERSAL</strong>).</div>
                <div>• Omzet pesanan ini akan otomatis dikurangkan dari rekonsiliasi shift kasir terkait.</div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  Alasan Pembatalan (Wajib):
                </label>
                <textarea
                  required
                  rows={2}
                  placeholder="Contoh: Kesalahan input kasir, pelanggan komplain..."
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>

              <div className="pt-4 border-t border-slate-100 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowVoidModal(false)}
                  disabled={voidLoading}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={voidLoading}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-medium shadow-sm inline-flex items-center"
                >
                  {voidLoading && <RefreshCw className="w-4 h-4 mr-2 animate-spin" />}
                  Ya, Batalkan Pesanan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {qrisPreviewUrl && (
        <div
          className="fixed inset-0 bg-slate-900/75 backdrop-blur-sm z-[60] flex items-center justify-center p-4"
          onClick={() => setQrisPreviewUrl(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-xl w-full p-4 shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center pb-3 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">Bukti Pembayaran QRIS</h3>
              <button
                type="button"
                onClick={() => setQrisPreviewUrl(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="py-4 flex justify-center bg-slate-50 rounded-lg mt-3">
              <img
                src={resolveMediaUrl(qrisPreviewUrl)}
                alt="Bukti Pembayaran QRIS"
                className="max-h-[70vh] w-auto object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
