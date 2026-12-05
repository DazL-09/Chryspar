import React, { useState, useEffect } from 'react';
import api from '../api/client';
import {
  AlertTriangle,
  RefreshCw,
  Package,
  Store,
  CheckCircle,
  ArrowRight,
  Info,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

interface ReviewOrder {
  id: string;
  invoice_number: string;
  store_name: string;
  cashier_name: string;
  total_amount: number;
  payment_method: string;
  created_at: string;
  items: Array<{
    id: string;
    product_id: string;
    product_name: string;
    barcode: string;
    quantity: number;
    unit_price: number;
    current_stock: number;
  }>;
}

export const NeedsReviewPage: React.FC = () => {
  const [orders, setOrders] = useState<ReviewOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const fetchNeedsReviewOrders = async () => {
    try {
      setLoading(true);
      const res = await api.get('/reports/needs-review');
      if (res.data.success) {
        setOrders(res.data.data);
      }
    } catch (err) {
      console.error('Error fetching review orders:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNeedsReviewOrders();
  }, []);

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
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <AlertTriangle className="w-6 h-6 text-amber-500" />
            Anomali Penjualan Stok Negatif (Needs Review)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Daftar transaksi kasir offline yang menyebabkan saldo stok persediaan minus (ADR-004)
          </p>
        </div>
        <button
          onClick={fetchNeedsReviewOrders}
          disabled={loading}
          className="inline-flex items-center px-3.5 py-2 border border-slate-300 rounded-lg shadow-sm text-sm font-medium text-slate-700 bg-white hover:bg-slate-50"
        >
          <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
          Muat Ulang
        </button>
      </div>

      {/* Explanatory Banner (ADR-004 Non-blocking sales) */}
      <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-3">
        <Info className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
        <div className="text-xs text-amber-900 space-y-1">
          <div className="font-semibold text-sm">Mengapa transaksi ini ditandai Needs Review?</div>
          <div>
            Sistem Chryspar mengadopsi prinsip <strong>Non-Blocking Offline Sales</strong> (ADR-004). Ketika kasir
            menjual barang secara offline namun stok di sistem telah habis, transaksi tidak dibatalkan agar operasional
            kasir tidak terhambat.
          </div>
          <div>
            Silakan lakukan <em>Stock Opname</em> fisik di toko dan perbarui stok masuk melalui menu Master Produk.
          </div>
        </div>
      </div>

      {/* Orders List */}
      <div className="space-y-4">
        {loading ? (
          <div className="p-12 text-center text-slate-400 bg-white rounded-xl border border-slate-200 shadow-sm">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-emerald-500" />
            Memuat transaksi review stok...
          </div>
        ) : orders.length === 0 ? (
          <div className="p-12 text-center text-slate-500 bg-white rounded-xl border border-slate-200 shadow-sm">
            <CheckCircle className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
            <div className="font-semibold text-slate-800">Semua Stok Aman</div>
            <div className="text-xs text-slate-400 mt-1">
              Tidak ada anomali transaksi dengan stok negatif yang memerlukan rekonsiliasi.
            </div>
          </div>
        ) : (
          orders.map((order) => (
            <div
              key={order.id}
              className="bg-white border border-amber-200 rounded-xl p-5 shadow-sm space-y-4"
            >
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-slate-100 pb-3 gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-slate-900">{order.invoice_number}</span>
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-100 text-amber-800">
                      Perlu Stock Opname
                    </span>
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5 flex items-center gap-3">
                    <span>Kasir: {order.cashier_name || 'Kasir Offline'}</span>
                    <span>•</span>
                    <span>Outlet: {order.store_name}</span>
                    <span>•</span>
                    <span>{new Date(order.created_at).toLocaleString('id-ID')}</span>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-xs text-slate-400">Total Transaksi</div>
                  <div className="font-mono font-bold text-slate-900">{formatRupiah(order.total_amount)}</div>
                </div>
              </div>

              {/* Items Breakdown */}
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Item yang Terjual Melebihi Stok Sistem:
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {order.items.map((item) => (
                    <div
                      key={item.id}
                      className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex justify-between items-center text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">{item.product_name}</div>
                        <div className="font-mono text-slate-400 text-[11px]">Barcode: {item.barcode}</div>
                        <div className="text-slate-600 mt-1">
                          Terjual: <strong>{item.quantity} pcs</strong> @ {formatRupiah(item.unit_price)}
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="text-[10px] text-slate-400 uppercase">Sisa Stok Sistem</div>
                        <div
                          className={`font-mono font-bold text-sm ${
                            item.current_stock < 0 ? 'text-red-600' : 'text-slate-700'
                          }`}
                        >
                          {item.current_stock} pcs
                        </div>
                        {item.current_stock < 0 && (
                          <button
                            onClick={() => navigate('/products')}
                            className="mt-1 text-[11px] text-emerald-600 hover:text-emerald-700 font-medium inline-flex items-center"
                          >
                            Restock <ArrowRight className="w-3 h-3 ml-0.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
