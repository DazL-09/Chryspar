import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  AlertTriangle,
  RefreshCw,
  CheckCircle,
  ArrowRight,
  Info,
  Package,
  X,
  Loader2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

interface ReviewOrderItem {
  id: string;
  product_id: string;
  product_name: string;
  barcode: string;
  quantity: number;
  unit_price: number;
  min_stock?: number;
  average_cost?: number;
  current_stock: number;
}

interface ReviewOrder {
  id: string;
  store_id: string;
  invoice_number: string;
  store_name: string;
  cashier_name: string;
  total_amount: number;
  payment_method: string;
  created_at: string;
  items: ReviewOrderItem[];
}

interface LowStockItem {
  product_id: string;
  store_id: string;
  name: string;
  barcode: string | null;
  min_stock: number;
  current_stock: number;
  average_cost: number;
  low_stock_alert: boolean;
}

export const NeedsReviewPage: React.FC = () => {
  const { company } = useAuth();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Resolution Modal State
  const [resolvingOrder, setResolvingOrder] = useState<ReviewOrder | null>(null);
  const [resolutionAction, setResolutionAction] = useState<'ADJUSTMENT' | 'RESTOCK' | 'ACKNOWLEDGE'>('ADJUSTMENT');
  const [resolutionReason, setResolutionReason] = useState('Stock opname fisik & rekonsiliasi anomali');
  const [itemInputs, setItemInputs] = useState<Record<string, { actual_quantity: string; quantity: string; unit_cost: string }>>({});

  const navigate = useNavigate();

  const reviewOrdersQuery = useQuery({
    queryKey: ['needs-review', company?.id ?? null],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: ReviewOrder[] }>('/reports/needs-review');
      if (!res.data?.success) {
        throw new Error('Gagal memuat data anomali');
      }
      return res.data.data;
    },
  });

  const lowStockQuery = useQuery({
    queryKey: ['inventory', 'stock', company?.id ?? null],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: LowStockItem[] }>('/inventory/stock');
      if (!res.data?.success) {
        return [];
      }
      return res.data.data.filter((i) => i.low_stock_alert);
    },
  });

  const orders = reviewOrdersQuery.data ?? [];
  const lowStockItems = lowStockQuery.data ?? [];
  const loading = reviewOrdersQuery.isLoading;
  const refreshing = reviewOrdersQuery.isFetching || lowStockQuery.isFetching;

  const resolveMutation = useMutation({
    mutationFn: async ({
      orderId,
      action,
      reason,
      items,
    }: {
      orderId: string;
      action: 'ADJUSTMENT' | 'RESTOCK' | 'ACKNOWLEDGE';
      reason: string;
      items: any[];
    }) => {
      const res = await api.post(`/reports/needs-review/${orderId}/resolve`, {
        action,
        reason,
        items,
      });
      if (!res.data?.success) {
        throw new Error(res.data?.message || 'Gagal menyelesaikan anomali order.');
      }
      return res.data;
    },
    onSuccess: async (data) => {
      setMessage({ type: 'success', text: data.message || 'Anomali berhasil diselesaikan.' });
      setResolvingOrder(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['needs-review', company?.id ?? null] }),
        queryClient.invalidateQueries({ queryKey: ['inventory', 'stock', company?.id ?? null] }),
        queryClient.invalidateQueries({ queryKey: ['products'] }),
      ]);
    },
    onError: (err: any) => {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || err.message || 'Gagal menyelesaikan anomali order.',
      });
    },
  });

  const submitting = resolveMutation.isPending;

  const openResolveModal = (order: ReviewOrder) => {
    setResolvingOrder(order);
    setResolutionAction('ADJUSTMENT');
    setResolutionReason(`Rekonsiliasi anomali ${order.invoice_number}`);
    const initial: Record<string, { actual_quantity: string; quantity: string; unit_cost: string }> = {};
    for (const item of order.items) {
      initial[item.product_id] = {
        actual_quantity: Math.max(0, item.current_stock).toString(),
        quantity: Math.max(1, Math.abs(item.current_stock)).toString(),
        unit_cost: (item.average_cost ?? 0).toString(),
      };
    }
    setItemInputs(initial);
  };

  const handleResolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvingOrder || submitting) return;

    const itemsPayload =
      resolutionAction === 'ACKNOWLEDGE'
        ? []
        : resolvingOrder.items.map((item) => {
            const input = itemInputs[item.product_id] || { actual_quantity: '0', quantity: '1', unit_cost: '0' };
            if (resolutionAction === 'RESTOCK') {
              return {
                product_id: item.product_id,
                quantity: Number(input.quantity),
                unit_cost: Number(input.unit_cost),
                reason: resolutionReason,
              };
            }
            return {
              product_id: item.product_id,
              actual_quantity: Number(input.actual_quantity),
              reason: resolutionReason,
            };
          });

    resolveMutation.mutate({
      orderId: resolvingOrder.id,
      action: resolutionAction,
      reason: resolutionReason,
      items: itemsPayload,
    });
  };

  const formatRupiah = (val: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(val);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#18181B] flex items-center gap-2">
            <AlertTriangle className="w-6 h-6 text-[#B45309]" />
            Anomali Penjualan Stok Negatif (Needs Review)
          </h1>
          <p className="text-sm text-[#71717A] mt-1">
            Daftar transaksi kasir offline yang menyebabkan saldo stok persediaan minus & peringatan batas minimum stok
          </p>
        </div>
        <button
          onClick={() => {
            reviewOrdersQuery.refetch();
            lowStockQuery.refetch();
          }}
          disabled={refreshing}
          className="inline-flex items-center px-3.5 py-2 border border-[#E5E7EB] rounded-xl text-sm font-medium text-[#18181B] bg-white hover:bg-[#F9FAFB]"
        >
          <RefreshCw className={`w-4 h-4 mr-2 ${refreshing ? 'animate-spin' : ''}`} />
          Muat Ulang
        </button>
      </div>

      {message && (
        <div
          className={`p-3.5 rounded-xl border text-sm flex justify-between items-center ${
            message.type === 'success'
              ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
          }`}
        >
          <span>{message.text}</span>
          <button onClick={() => setMessage(null)} className="text-xs font-semibold underline">
            Tutup
          </button>
        </div>
      )}

      {/* Explanatory Banner (ADR-002 Non-blocking sales) */}
      <div className="p-4 bg-[#FFFBEB] border border-[#FDE68A] rounded-xl flex items-start gap-3">
        <Info className="w-5 h-5 text-[#B45309] flex-shrink-0 mt-0.5" />
        <div className="text-xs text-[#18181B] space-y-1">
          <div className="font-semibold text-sm text-[#B45309]">Mengapa transaksi ini ditandai Needs Review?</div>
          <div>
            Sistem Chryspar mengadopsi prinsip <strong>Non-Blocking Offline Sales</strong> (ADR-0002). Ketika kasir
            menjual barang secara offline namun stok di sistem telah habis, transaksi tetap diterima agar operasional
            kasir tidak terhambat dan ditandai untuk rekonsiliasi.
          </div>
          <div>
            Gunakan tombol <strong>Selesaikan Anomali</strong> untuk melakukan penyesuaian stok fisik (<em>ADJUSTMENT</em>)
            atau penambahan stok masuk (<em>RESTOCK</em>).
          </div>
        </div>
      </div>

      {/* Low Stock (min_stock) Alerts */}
      {lowStockItems.length > 0 && (
        <div className="bg-white border border-[#FECACA] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Package className="w-5 h-5 text-[#B91C1C]" />
              <h2 className="text-sm font-bold text-[#18181B]">
                Peringatan Stok Minimum ({lowStockItems.length} Produk)
              </h2>
            </div>
            <button
              onClick={() => navigate('/products')}
              className="text-xs font-semibold text-[#15803D] hover:underline inline-flex items-center"
            >
              Kelola di Master Produk <ArrowRight className="w-3.5 h-3.5 ml-1" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {lowStockItems.map((item) => (
              <div
                key={item.product_id}
                className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-xl flex justify-between items-center text-xs"
              >
                <div>
                  <div className="font-semibold text-[#18181B]">{item.name}</div>
                  <div className="text-[#71717A] mt-0.5 tabular-nums">
                    Batas Min: <strong>{item.min_stock} pcs</strong> • Moving Average Cost: {formatRupiah(item.average_cost)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-[#B91C1C] uppercase font-semibold">Stok Saat Ini</div>
                  <div className="font-bold text-sm text-[#B91C1C] tabular-nums">{item.current_stock} pcs</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Orders List */}
      <div className="space-y-4">
        {loading ? (
          <div className="space-y-4">
            <Skeleton className="h-36 w-full rounded-xl" />
            <Skeleton className="h-36 w-full rounded-xl" />
            <Skeleton className="h-36 w-full rounded-xl" />
          </div>
        ) : orders.length === 0 ? (
          <div className="p-12 text-center text-[#71717A] bg-white rounded-xl border border-[#E5E7EB]">
            <CheckCircle className="w-8 h-8 text-[#15803D] mx-auto mb-2" />
            <div className="font-semibold text-[#18181B]">Semua Stok Aman</div>
            <div className="text-xs text-[#71717A] mt-1">
              Tidak ada anomali transaksi dengan stok negatif yang memerlukan rekonsiliasi.
            </div>
          </div>
        ) : (
          orders.map((order) => (
            <div
              key={order.id}
              className="bg-white border border-[#FDE68A] rounded-xl p-5 space-y-4"
            >
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-[#E5E7EB] pb-3 gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-[#18181B] tabular-nums">{order.invoice_number}</span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]">
                      Perlu Stock Opname
                    </span>
                  </div>
                  <div className="text-xs text-[#71717A] mt-0.5 flex items-center gap-3 tabular-nums">
                    <span>Kasir: {order.cashier_name || 'Kasir Offline'}</span>
                    <span>•</span>
                    <span>Store: {order.store_name}</span>
                    <span>•</span>
                    <span>{new Date(order.created_at).toLocaleString('id-ID')}</span>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <div className="text-xs text-[#71717A]">Total Transaksi</div>
                    <div className="font-bold text-[#18181B] tabular-nums">{formatRupiah(order.total_amount)}</div>
                  </div>
                  <button
                    onClick={() => openResolveModal(order)}
                    className="px-3.5 py-2 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-semibold transition-colors"
                  >
                    Selesaikan Anomali
                  </button>
                </div>
              </div>

              {/* Items Breakdown */}
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#71717A]">
                  Item yang Terjual Melebihi Stok Sistem:
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {order.items.map((item) => (
                    <div
                      key={item.id}
                      className="p-3 bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl flex justify-between items-center text-xs"
                    >
                      <div>
                        <div className="font-semibold text-[#18181B]">{item.product_name}</div>
                        <div className="font-mono text-[#71717A] text-[11px]">Barcode: {item.barcode}</div>
                        <div className="text-[#71717A] mt-1 tabular-nums">
                          Terjual: <strong className="text-[#18181B]">{item.quantity} pcs</strong> @ {formatRupiah(item.unit_price)}
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="text-[10px] text-[#71717A] uppercase">Sisa Stok Store</div>
                        <div
                          className={`font-bold text-sm tabular-nums ${
                            item.current_stock < 0 ? 'text-[#B91C1C]' : 'text-[#18181B]'
                          }`}
                        >
                          {item.current_stock} pcs
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Resolve Modal */}
      {resolvingOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E5E7EB] max-w-lg w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Rekonsiliasi {resolvingOrder.invoice_number}
                </h3>
                <p className="text-xs text-slate-500">Store: {resolvingOrder.store_name}</p>
              </div>
              <button
                onClick={() => setResolvingOrder(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleResolveSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Metode Penyelesaian
                </label>
                <Select
                  value={resolutionAction}
                  onValueChange={(val) => setResolutionAction(val as any)}
                >
                  <SelectTrigger aria-label="Metode penyelesaian">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ADJUSTMENT">Penyesuaian Stok Opname (ADJUSTMENT)</SelectItem>
                    <SelectItem value="RESTOCK">Restock Barang Masuk (RESTOCK)</SelectItem>
                    <SelectItem value="ACKNOWLEDGE">Tandai Selesai Tanpa Mutasi Stok</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {resolutionAction !== 'ACKNOWLEDGE' && (
                <div className="space-y-3 max-h-60 overflow-y-auto">
                  {resolvingOrder.items.map((item) => {
                    const input = itemInputs[item.product_id] || {
                      actual_quantity: '0',
                      quantity: '1',
                      unit_cost: '0',
                    };
                    return (
                      <div key={item.product_id} className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-2">
                        <div className="flex justify-between text-xs font-semibold text-slate-800">
                          <span>{item.product_name}</span>
                          <span className="text-red-600">Stok saat ini: {item.current_stock} pcs</span>
                        </div>
                        {resolutionAction === 'ADJUSTMENT' ? (
                          <div>
                            <label className="block text-[11px] text-slate-600 mb-1">
                              Stok Fisik Aktual (pcs)
                            </label>
                            <input
                              type="number"
                              min="0"
                              required
                              value={input.actual_quantity}
                              onChange={(e) =>
                                setItemInputs({
                                  ...itemInputs,
                                  [item.product_id]: { ...input, actual_quantity: e.target.value },
                                })
                              }
                              className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 text-sm"
                            />
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] text-slate-600 mb-1">Jumlah Restock</label>
                              <input
                                type="number"
                                min="1"
                                required
                                value={input.quantity}
                                onChange={(e) =>
                                  setItemInputs({
                                    ...itemInputs,
                                    [item.product_id]: { ...input, quantity: e.target.value },
                                  })
                                }
                                className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 text-sm"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-slate-600 mb-1">Harga Beli / Unit (Rp)</label>
                              <input
                                type="number"
                                min="0"
                                required
                                value={input.unit_cost}
                                onChange={(e) =>
                                  setItemInputs({
                                    ...itemInputs,
                                    [item.product_id]: { ...input, unit_cost: e.target.value },
                                  })
                                }
                                className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 text-sm"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Alasan / Catatan Audit
                </label>
                <input
                  type="text"
                  required
                  value={resolutionReason}
                  onChange={(e) => setResolutionReason(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResolvingOrder(null)}
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50"
                >
                  {submitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                  {submitting ? 'Menyimpan...' : 'Simpan & Selesaikan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
