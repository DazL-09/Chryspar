import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import {
  Package,
  Users,
  Store,
  DollarSign,
  AlertTriangle,
  PlusCircle,
  TrendingUp,
  Receipt,
  ArrowUpRight,
} from 'lucide-react';

interface DashboardData {
  totalProducts: number;
  totalStaff: number;
  totalStores: number;
  todaySales: number;
  todayOrders: number;
  lowStockItems: Array<{
    id: string;
    name: string;
    barcode: string;
    min_stock: number;
    current_stock: number;
  }>;
  recentOrders: Array<{
    id: string;
    invoice_number: string;
    total_amount: number;
    payment_method: string;
    status: string;
    created_at: string;
    store_name: string;
    cashier_name: string;
  }>;
}

export const DashboardPage: React.FC = () => {
  const { company, store } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchSummary = async () => {
      try {
        const res = await api.get('/dashboard/summary');
        if (res.data.success) {
          setData(res.data.data);
        }
      } catch (err) {
        console.error('Failed to load dashboard summary:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchSummary();
  }, []);

  const formatRupiah = (val: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
    }).format(val);
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center py-20">
        <div className="w-8 h-8 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Welcome Banner */}
      <div className="bg-gradient-to-r from-emerald-800 to-slate-900 rounded-2xl p-6 text-white shadow-lg flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <span className="inline-block px-3 py-1 bg-emerald-500/20 text-emerald-300 rounded-full text-xs font-semibold mb-2">
            Tenant Aktif: {company?.name}
          </span>
          <h1 className="text-2xl font-bold tracking-tight">Selamat Datang di Back-Office Chryspar</h1>
          <p className="text-slate-300 text-sm mt-1">
            Pantau performa penjualan, ketersediaan stok, dan manajemen staf gerai ({store?.name || 'Toko Utama'}).
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            to="/products"
            className="inline-flex items-center px-4 py-2 bg-emerald-600 hover:bg-emerald-500 rounded-lg text-sm font-semibold transition-colors shadow-sm"
          >
            <PlusCircle className="w-4 h-4 mr-2" />
            Kelola Produk
          </Link>
          <Link
            to="/staff"
            className="inline-flex items-center px-4 py-2 bg-white/10 hover:bg-white/20 rounded-lg text-sm font-semibold transition-colors backdrop-blur-sm"
          >
            <Users className="w-4 h-4 mr-2" />
            Kelola Staf
          </Link>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase text-gray-500 tracking-wider">Penjualan Hari Ini</p>
            <p className="text-xl font-bold text-gray-900 mt-1">{formatRupiah(data?.todaySales || 0)}</p>
            <p className="text-xs text-emerald-600 mt-1 flex items-center">
              <TrendingUp className="w-3.5 h-3.5 mr-1" />
              {data?.todayOrders || 0} transaksi berhasil
            </p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <DollarSign className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase text-gray-500 tracking-wider">Master Produk</p>
            <p className="text-xl font-bold text-gray-900 mt-1">{data?.totalProducts || 0} SKU</p>
            <Link to="/products" className="text-xs text-emerald-600 hover:underline mt-1 inline-flex items-center">
              Lihat katalog <ArrowUpRight className="w-3 h-3 ml-0.5" />
            </Link>
          </div>
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <Package className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase text-gray-500 tracking-wider">Staf Kasir Terdaftar</p>
            <p className="text-xl font-bold text-gray-900 mt-1">{data?.totalStaff || 0} Pengguna</p>
            <Link to="/staff" className="text-xs text-emerald-600 hover:underline mt-1 inline-flex items-center">
              Atur PIN kasir <ArrowUpRight className="w-3 h-3 ml-0.5" />
            </Link>
          </div>
          <div className="w-12 h-12 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
            <Users className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase text-gray-500 tracking-wider">Gerai / Cabang</p>
            <p className="text-xl font-bold text-gray-900 mt-1">{data?.totalStores || 1} Lokasi</p>
            <Link to="/stores" className="text-xs text-emerald-600 hover:underline mt-1 inline-flex items-center">
              Detail toko <ArrowUpRight className="w-3 h-3 ml-0.5" />
            </Link>
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <Store className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Grid: Low Stock Warnings & Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Low Stock Alerts */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center space-x-2">
              <AlertTriangle className="w-5 h-5 text-amber-500" />
              <h2 className="text-base font-bold text-gray-900">Peringatan Stok Menipis</h2>
            </div>
            <Link to="/products" className="text-xs font-medium text-emerald-600 hover:underline">
              Kelola Inventaris &rarr;
            </Link>
          </div>

          {(!data?.lowStockItems || data.lowStockItems.length === 0) ? (
            <div className="py-8 text-center text-gray-400 text-sm">
              Semua stok produk saat ini dalam batas aman.
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {data.lowStockItems.map((item) => (
                <div key={item.id} className="py-3 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-gray-900">{item.name}</p>
                    <p className="text-xs text-gray-500">Barcode: {item.barcode || '-'}</p>
                  </div>
                  <div className="text-right">
                    <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-semibold ${
                      item.current_stock <= 0
                        ? 'bg-red-100 text-red-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}>
                      {item.current_stock} pcs (Min: {item.min_stock})
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Transactions */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center space-x-2">
              <Receipt className="w-5 h-5 text-emerald-600" />
              <h2 className="text-base font-bold text-gray-900">Transaksi Terakhir</h2>
            </div>
            <span className="text-xs text-gray-400">Sinkronisasi Cloud Terverifikasi</span>
          </div>

          {(!data?.recentOrders || data.recentOrders.length === 0) ? (
            <div className="py-8 text-center text-gray-400 text-sm">
              Belum ada data transaksi yang disinkronkan dari kasir mobile.
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {data.recentOrders.map((order) => (
                <div key={order.id} className="py-3 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-gray-900">{order.invoice_number}</p>
                    <p className="text-xs text-gray-500">
                      Kasir: {order.cashier_name || 'Staf'} &bull; {order.store_name}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-gray-900">{formatRupiah(order.total_amount)}</p>
                    <span className="text-[11px] text-gray-400">
                      {new Date(order.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
