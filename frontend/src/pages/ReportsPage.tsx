import React, { useState, useEffect } from 'react';
import { cachedGet } from '../api/cache';
import { Skeleton } from '@/components/ui/skeleton';
import {
  BarChart3,
  Calendar,
  DollarSign,
  TrendingUp,
  Percent,
  CreditCard,
  Banknote,
  Store,
  RefreshCw,
  ShoppingBag,
  Award,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';

interface ReportData {
  gross_sales: number;
  total_cogs: number;
  gross_profit: number;
  profit_margin_pct: number;
  total_orders: number;
  averageOrderValue: number;
  paymentMethods: Array<{
    method: string;
    count: number;
    total: number;
  }>;
  topSellingProducts: Array<{
    id: string;
    product_name: string;
    barcode: string;
    total_quantity: string | number;
    total_revenue: string | number;
  }>;
}

interface StoreItem {
  id: string;
  name: string;
}

export const ReportsPage: React.FC = () => {
  const [data, setData] = useState<ReportData | null>(null);
  const [stores, setStores] = useState<StoreItem[]>([]);
  const [selectedStore, setSelectedStore] = useState<string>('');
  const [dateRange, setDateRange] = useState<'today' | '7days' | '30days' | 'custom'>('today');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Helper date calculators
  const setQuickRange = (range: 'today' | '7days' | '30days') => {
    setDateRange(range);
    const now = new Date();
    const to = now.toISOString().split('T')[0];
    let from = to;

    if (range === '7days') {
      const past = new Date();
      past.setDate(past.getDate() - 7);
      from = past.toISOString().split('T')[0];
    } else if (range === '30days') {
      const past = new Date();
      past.setDate(past.getDate() - 30);
      from = past.toISOString().split('T')[0];
    }

    setFromDate(from);
    setToDate(to);
  };

  useEffect(() => {
    // Initialise default range to today
    setQuickRange('today');

    // Fetch stores for filter dropdown
    const fetchStores = async () => {
      try {
        await cachedGet<StoreItem[]>('/stores', (storeList) => {
          setStores(storeList);
        });
      } catch (err) {
        console.error('Failed to load stores:', err);
      }
    };
    fetchStores();
  }, []);

  const fetchReport = async () => {
    try {
      setError(null);
      const params: Record<string, string> = {};
      if (selectedStore) params.store_id = selectedStore;
      if (fromDate) params.from = `${fromDate}T00:00:00Z`;
      if (toDate) params.to = `${toDate}T23:59:59Z`;

      await cachedGet<ReportData>(
        '/reports/summary',
        (summary) => {
          setData(summary);
          setLoading(false);
        },
        { params }
      );
    } catch (err: any) {
      console.error('Failed to fetch report summary:', err);
      setError(err.response?.data?.message || 'Terjadi kesalahan saat memuat laporan');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (fromDate && toDate) {
      fetchReport();
    }
  }, [fromDate, toDate, selectedStore]);

  const formatCurrency = (val: number | string) => {
    const num = typeof val === 'string' ? parseFloat(val) : val;
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(num || 0);
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <BarChart3 className="w-7 h-7 text-emerald-600" />
            Laporan Finansial & Penjualan
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Ringkasan omzet, Moving Average Cost snapshot, laba kotor, dan metode pembayaran
          </p>
        </div>
        <button
          onClick={fetchReport}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition font-medium shadow-sm"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Segarkan Data
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
        {/* Quick Date Presets */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider mr-1">
            Periode:
          </span>
          <button
            onClick={() => setQuickRange('today')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
              dateRange === 'today'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Hari Ini
          </button>
          <button
            onClick={() => setQuickRange('7days')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
              dateRange === '7days'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            7 Hari Terakhir
          </button>
          <button
            onClick={() => setQuickRange('30days')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
              dateRange === '30days'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            30 Hari Terakhir
          </button>
          <button
            onClick={() => setDateRange('custom')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
              dateRange === 'custom'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Kustom
          </button>
        </div>

        {/* Date inputs & Store dropdown */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-slate-400" />
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setDateRange('custom');
                setFromDate(e.target.value);
              }}
              className="text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-700 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
            <span className="text-slate-400 text-xs">s/d</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setDateRange('custom');
                setToDate(e.target.value);
              }}
              className="text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-700 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <Store className="w-4 h-4 text-slate-400" />
            <select
              value={selectedStore}
              onChange={(e) => setSelectedStore(e.target.value)}
              className="text-xs border border-slate-300 rounded-lg px-3 py-1.5 text-slate-700 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            >
              <option value="">Semua Toko / Cabang</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-sm">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Skeleton className="h-32 rounded-xl" />
            <Skeleton className="h-32 rounded-xl" />
            <Skeleton className="h-32 rounded-xl" />
            <Skeleton className="h-32 rounded-xl" />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Skeleton className="h-72 rounded-xl" />
            <Skeleton className="h-72 rounded-xl" />
          </div>
        </div>
      ) : (
        <>
          {/* 4 Financial KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Omzet Kotor */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm hover:shadow transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Omzet Kotor (Gross Sales)
            </span>
            <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg">
              <DollarSign className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-bold text-slate-800">
              {formatCurrency(data?.gross_sales || 0)}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Dari {data?.total_orders || 0} transaksi berhasil
            </p>
          </div>
        </div>

        {/* Total Moving Average Cost */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm hover:shadow transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Total Moving Average Cost
            </span>
            <div className="p-2 bg-amber-50 text-amber-600 rounded-lg">
              <ShoppingBag className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-bold text-slate-800">
              {formatCurrency(data?.total_cogs || 0)}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Biaya modal persediaan terjual
            </p>
          </div>
        </div>

        {/* Laba Kotor */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm hover:shadow transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Laba Kotor (Gross Profit)
            </span>
            <div className="p-2 bg-blue-50 text-blue-600 rounded-lg">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <p className={`text-2xl font-bold ${(data?.gross_profit || 0) >= 0 ? 'text-slate-800' : 'text-rose-600'}`}>
              {formatCurrency(data?.gross_profit || 0)}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Omzet dikurangi Biaya Pokok terkunci
            </p>
          </div>
        </div>

        {/* Margin Laba */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm hover:shadow transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Margin Laba Kotor
            </span>
            <div className="p-2 bg-purple-50 text-purple-600 rounded-lg">
              <Percent className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-bold text-slate-800">
              {(data?.profit_margin_pct ?? 0).toFixed(1)}%
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Rata-rata: {formatCurrency(data?.averageOrderValue || 0)}/order
            </p>
          </div>
        </div>
      </div>

      {/* Operational Analytics Charts (Recharts) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-slate-800">
              Grafik Pendapatan, Biaya Pokok &amp; Laba Kotor
            </h2>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-purple-50 text-purple-700">
              Margin {(data?.profit_margin_pct ?? 0).toFixed(1)}%
            </span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={[
                  { name: 'Omzet', nilai: data?.gross_sales || 0 },
                  { name: 'Moving Average Cost', nilai: data?.total_cogs || 0 },
                  { name: 'Laba Kotor', nilai: data?.gross_profit || 0 },
                ]}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(value) => formatCurrency(Number(value ?? 0))} />
                <Bar dataKey="nilai" radius={[6, 6, 0, 0]}>
                  <Cell fill="#10b981" />
                  <Cell fill="#f59e0b" />
                  <Cell fill="#3b82f6" />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <h2 className="text-base font-bold text-slate-800 mb-4">
            Rasio Pembayaran (Cash vs QRIS)
          </h2>
          {(!data?.paymentMethods || data.paymentMethods.length === 0) ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-400">
              Belum ada data pembayaran pada periode ini
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.paymentMethods.map((pm) => ({
                      name: pm.method === 'CASH' ? 'Tunai (CASH)' : pm.method,
                      value: pm.total,
                    }))}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={85}
                    paddingAngle={4}
                  >
                    {data.paymentMethods.map((pm) => (
                      <Cell
                        key={pm.method}
                        fill={pm.method === 'CASH' ? '#10b981' : '#3b82f6'}
                      />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value) => formatCurrency(Number(value ?? 0))} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Payment Method Breakdown & Top SKUs */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Payment Breakdown Card */}
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm lg:col-span-1">
          <h2 className="text-base font-bold text-slate-800 mb-4 flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-emerald-600" />
            Metode Pembayaran
          </h2>

          <div className="space-y-4">
            {(!data?.paymentMethods || data.paymentMethods.length === 0) ? (
              <p className="text-sm text-slate-400 py-4 text-center">Belum ada transaksi</p>
            ) : (
              data.paymentMethods.map((pm) => {
                const isCash = pm.method === 'CASH';
                return (
                  <div
                    key={pm.method}
                    className="p-4 rounded-xl border border-slate-100 bg-slate-50/60 flex items-center justify-between"
                  >
                    <div className="flex items-center gap-3">
                      <div className={`p-2.5 rounded-lg ${isCash ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'}`}>
                        {isCash ? <Banknote className="w-5 h-5" /> : <CreditCard className="w-5 h-5" />}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-800">
                          {isCash ? 'Tunai (CASH)' : pm.method === 'QRIS' ? 'QRIS Digital' : pm.method}
                        </p>
                        <p className="text-xs text-slate-500">
                          {pm.count} transaksi
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-slate-800">
                        {formatCurrency(pm.total)}
                      </p>
                      <p className="text-xs text-slate-500">
                        {data.gross_sales > 0 ? ((pm.total / data.gross_sales) * 100).toFixed(1) : 0}%
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Top Selling SKUs */}
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm lg:col-span-2">
          <h2 className="text-base font-bold text-slate-800 mb-4 flex items-center gap-2">
            <Award className="w-5 h-5 text-emerald-600" />
            5 Produk Terlaris (Top Selling SKUs)
          </h2>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-slate-50 text-xs uppercase font-semibold text-slate-400 tracking-wider">
                <tr>
                  <th className="py-3 px-4 rounded-l-lg">Produk</th>
                  <th className="py-3 px-4">Barcode</th>
                  <th className="py-3 px-4 text-center">Kuantitas</th>
                  <th className="py-3 px-4 text-right rounded-r-lg">Total Penjualan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(!data?.topSellingProducts || data.topSellingProducts.length === 0) ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      Belum ada penjualan pada periode ini.
                    </td>
                  </tr>
                ) : (
                  data.topSellingProducts.map((p, idx) => (
                    <tr key={p.id} className="hover:bg-slate-50/50 transition">
                      <td className="py-3 px-4 font-semibold text-slate-800 flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center text-xs font-bold">
                          {idx + 1}
                        </span>
                        {p.product_name}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-500">
                        {p.barcode || '-'}
                      </td>
                      <td className="py-3 px-4 text-center font-medium text-slate-700">
                        {p.total_quantity}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-slate-800">
                        {formatCurrency(p.total_revenue)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
        </>
      )}
    </div>
  );
};

export default ReportsPage;
