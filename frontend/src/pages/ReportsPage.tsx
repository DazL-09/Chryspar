import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { parseAsString, useQueryStates } from 'nuqs';
import { format, subDays } from 'date-fns';
import api from '../api/client';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { DateRangePicker, type DateRange } from '@/components/ui/date-range-picker';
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
  const defaultFrom = useMemo(() => format(new Date(), 'yyyy-MM-dd'), []);
  const defaultTo = useMemo(() => format(new Date(), 'yyyy-MM-dd'), []);

  const [filters, setFilters] = useQueryStates(
    {
      store: parseAsString.withDefault(''),
      from: parseAsString.withDefault(defaultFrom),
      to: parseAsString.withDefault(defaultTo),
    },
    { history: 'push' }
  );

  const activePreset = useMemo(() => {
    const today = format(new Date(), 'yyyy-MM-dd');
    if (filters.from === today && filters.to === today) return 'today';
    if (filters.from === format(subDays(new Date(), 7), 'yyyy-MM-dd') && filters.to === today) return '7days';
    if (filters.from === format(subDays(new Date(), 30), 'yyyy-MM-dd') && filters.to === today) return '30days';
    return 'custom';
  }, [filters.from, filters.to]);

  const reportQuery = useQuery({
    queryKey: ['reports', 'summary', filters.store, filters.from, filters.to],
    enabled: Boolean(filters.from && filters.to),
    queryFn: async () => {
      const params: Record<string, string> = {};
      if (filters.store) params.store_id = filters.store;
      if (filters.from) params.from = `${filters.from}T00:00:00Z`;
      if (filters.to) params.to = `${filters.to}T23:59:59Z`;

      const res = await api.get<{ success: boolean; data: ReportData; message?: string }>('/reports/summary', {
        params,
      });
      if (!res.data?.success) {
        throw new Error(res.data?.message || 'Terjadi kesalahan saat memuat laporan');
      }
      return res.data.data;
    },
  });

  const storesQuery = useQuery({
    queryKey: ['stores'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: StoreItem[] }>('/stores');
      return res.data?.data ?? [];
    },
  });

  const data = reportQuery.data ?? null;
  const stores = storesQuery.data ?? [];
  const loading = reportQuery.isLoading;
  const error = reportQuery.isError
    ? (reportQuery.error as Error)?.message || 'Terjadi kesalahan saat memuat laporan'
    : null;

  const setQuickRange = (range: 'today' | '7days' | '30days') => {
    const today = format(new Date(), 'yyyy-MM-dd');
    let from = today;
    if (range === '7days') from = format(subDays(new Date(), 7), 'yyyy-MM-dd');
    else if (range === '30days') from = format(subDays(new Date(), 30), 'yyyy-MM-dd');
    setFilters({ from, to: today });
  };

  const dateRange: DateRange = {
    from: filters.from ? new Date(`${filters.from}T00:00:00`) : undefined,
    to: filters.to ? new Date(`${filters.to}T00:00:00`) : undefined,
  };

  const handleDateRangeChange = (range: DateRange) => {
    setFilters({
      from: range.from ? format(range.from, 'yyyy-MM-dd') : null,
      to: range.to ? format(range.to, 'yyyy-MM-dd') : null,
    });
  };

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
          <h1 className="text-2xl font-bold text-[#18181B] flex items-center gap-2">
            <BarChart3 className="w-7 h-7 text-[#15803D]" />
            Laporan Finansial & Penjualan
          </h1>
          <p className="text-sm text-[#71717A] mt-1">
            Ringkasan omzet, Moving Average Cost snapshot, laba kotor, dan metode pembayaran
          </p>
        </div>
        <button
          onClick={() => reportQuery.refetch()}
          disabled={reportQuery.isFetching}
          className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-[#E5E7EB] text-[#18181B] rounded-xl hover:bg-[#F9FAFB] transition font-medium disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${reportQuery.isFetching ? 'animate-spin' : ''}`} />
          Segarkan Data
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-xl border border-[#E5E7EB] flex flex-wrap items-center justify-between gap-4">
        {/* Quick Date Presets */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-[#71717A] uppercase tracking-wider mr-1">
            Periode:
          </span>
          <button
            onClick={() => setQuickRange('today')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition ${
              activePreset === 'today'
                ? 'bg-[#18181B] text-white'
                : 'bg-[#F4F4F5] text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            Hari Ini
          </button>
          <button
            onClick={() => setQuickRange('7days')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition ${
              activePreset === '7days'
                ? 'bg-[#18181B] text-white'
                : 'bg-[#F4F4F5] text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            7 Hari Terakhir
          </button>
          <button
            onClick={() => setQuickRange('30days')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition ${
              activePreset === '30days'
                ? 'bg-[#18181B] text-white'
                : 'bg-[#F4F4F5] text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            30 Hari Terakhir
          </button>
          {activePreset === 'custom' && (
            <span className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-[#18181B] text-white">
              Kustom
            </span>
          )}
        </div>

        {/* Date range & Store dropdown */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#71717A]" />
            <DateRangePicker value={dateRange} onChange={handleDateRangeChange} />
          </div>

          <div className="flex items-center gap-2">
            <Store className="w-4 h-4 text-[#71717A]" />
            <Select
              value={filters.store || 'ALL'}
              onValueChange={(val) => setFilters({ store: val === 'ALL' ? null : val })}
            >
              <SelectTrigger aria-label="Filter toko" className="w-48">
                <SelectValue placeholder="Semua Toko / Cabang" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Semua Toko / Cabang</SelectItem>
                {stores.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-[#B91C1C] text-sm">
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
        <div className="bg-white p-5 rounded-xl border border-[#E5E7EB]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#71717A] uppercase tracking-wider">
              Omzet Kotor (Gross Sales)
            </span>
            <div className="p-2 bg-[#F0FDF4] text-[#15803D] rounded-xl border border-[#BBF7D0]">
              <DollarSign className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-bold text-[#18181B] tabular-nums">
              {formatCurrency(data?.gross_sales || 0)}
            </p>
            <p className="text-xs text-[#71717A] mt-1 tabular-nums">
              Dari {data?.total_orders || 0} transaksi berhasil
            </p>
          </div>
        </div>

        {/* Total Moving Average Cost */}
        <div className="bg-white p-5 rounded-xl border border-[#E5E7EB]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#71717A] uppercase tracking-wider">
              Total Moving Average Cost
            </span>
            <div className="p-2 bg-[#FFFBEB] text-[#B45309] rounded-xl border border-[#FDE68A]">
              <ShoppingBag className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-bold text-[#18181B] tabular-nums">
              {formatCurrency(data?.total_cogs || 0)}
            </p>
            <p className="text-xs text-[#71717A] mt-1">
              Biaya modal persediaan terjual
            </p>
          </div>
        </div>

        {/* Laba Kotor */}
        <div className="bg-white p-5 rounded-xl border border-[#E5E7EB]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#71717A] uppercase tracking-wider">
              Laba Kotor (Gross Profit)
            </span>
            <div className="p-2 bg-[#F4F4F5] text-[#18181B] rounded-xl border border-[#E5E7EB]">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <p className={`text-2xl font-bold tabular-nums ${(data?.gross_profit || 0) >= 0 ? 'text-[#18181B]' : 'text-[#B91C1C]'}`}>
              {formatCurrency(data?.gross_profit || 0)}
            </p>
            <p className="text-xs text-[#71717A] mt-1">
              Omzet dikurangi Biaya Pokok terkunci
            </p>
          </div>
        </div>

        {/* Margin Laba */}
        <div className="bg-white p-5 rounded-xl border border-[#E5E7EB]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#71717A] uppercase tracking-wider">
              Margin Laba Kotor
            </span>
            <div className="p-2 bg-[#F4F4F5] text-[#18181B] rounded-xl border border-[#E5E7EB]">
              <Percent className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-bold text-[#18181B] tabular-nums">
              {(data?.profit_margin_pct ?? 0).toFixed(1)}%
            </p>
            <p className="text-xs text-[#71717A] mt-1 tabular-nums">
              Rata-rata: {formatCurrency(data?.averageOrderValue || 0)}/order
            </p>
          </div>
        </div>
      </div>

      {/* Operational Analytics Charts (Recharts) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-xl border border-[#E5E7EB]">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-[#18181B]">
              Grafik Pendapatan, Biaya Pokok &amp; Laba Kotor
            </h2>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-[#F4F4F5] text-[#18181B] tabular-nums">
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
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(value) => formatCurrency(Number(value ?? 0))} />
                <Bar dataKey="nilai" radius={[6, 6, 0, 0]}>
                  <Cell fill="#15803D" />
                  <Cell fill="#B45309" />
                  <Cell fill="#18181B" />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white p-6 rounded-xl border border-[#E5E7EB]">
          <h2 className="text-base font-bold text-[#18181B] mb-4">
            Rasio Pembayaran (Cash vs QRIS)
          </h2>
          {(!data?.paymentMethods || data.paymentMethods.length === 0) ? (
            <div className="h-64 flex items-center justify-center text-sm text-[#71717A]">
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
                        fill={pm.method === 'CASH' ? '#15803D' : '#18181B'}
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
        <div className="bg-white p-6 rounded-xl border border-[#E5E7EB] lg:col-span-1">
          <h2 className="text-base font-bold text-[#18181B] mb-4 flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-[#15803D]" />
            Metode Pembayaran
          </h2>

          <div className="space-y-4">
            {(!data?.paymentMethods || data.paymentMethods.length === 0) ? (
              <p className="text-sm text-[#71717A] py-4 text-center">Belum ada transaksi</p>
            ) : (
              data.paymentMethods.map((pm) => {
                const isCash = pm.method === 'CASH';
                return (
                  <div
                    key={pm.method}
                    className="p-4 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] flex items-center justify-between"
                  >
                    <div className="flex items-center gap-3">
                      <div className={`p-2.5 rounded-xl ${isCash ? 'bg-[#F0FDF4] text-[#15803D]' : 'bg-[#F4F4F5] text-[#18181B]'}`}>
                        {isCash ? <Banknote className="w-5 h-5" /> : <CreditCard className="w-5 h-5" />}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-[#18181B]">
                          {isCash ? 'Tunai (CASH)' : pm.method === 'QRIS' ? 'QRIS Digital' : pm.method}
                        </p>
                        <p className="text-xs text-[#71717A] tabular-nums">
                          {pm.count} transaksi
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-[#18181B] tabular-nums">
                        {formatCurrency(pm.total)}
                      </p>
                      <p className="text-xs text-[#71717A] tabular-nums">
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
        <div className="bg-white p-6 rounded-xl border border-[#E5E7EB] lg:col-span-2">
          <h2 className="text-base font-bold text-[#18181B] mb-4 flex items-center gap-2">
            <Award className="w-5 h-5 text-[#15803D]" />
            5 Produk Terlaris (Top Selling SKUs)
          </h2>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-[#18181B]">
              <thead className="bg-[#F9FAFB] text-xs uppercase font-semibold text-[#71717A] tracking-wider">
                <tr>
                  <th className="py-3 px-4 rounded-l-xl">Produk</th>
                  <th className="py-3 px-4">Barcode</th>
                  <th className="py-3 px-4 text-center">Kuantitas</th>
                  <th className="py-3 px-4 text-right rounded-r-xl">Total Penjualan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {(!data?.topSellingProducts || data.topSellingProducts.length === 0) ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-[#71717A]">
                      Belum ada penjualan pada periode ini.
                    </td>
                  </tr>
                ) : (
                  data.topSellingProducts.map((p, idx) => (
                    <tr key={p.id} className="hover:bg-[#F9FAFB] transition">
                      <td className="py-3 px-4 font-semibold text-[#18181B] flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-[#F4F4F5] text-[#18181B] flex items-center justify-center text-xs font-bold tabular-nums">
                          {idx + 1}
                        </span>
                        {p.product_name}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#71717A] tabular-nums">
                        {p.barcode || '-'}
                      </td>
                      <td className="py-3 px-4 text-center font-medium text-[#18181B] tabular-nums">
                        {p.total_quantity}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-[#18181B] tabular-nums">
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
