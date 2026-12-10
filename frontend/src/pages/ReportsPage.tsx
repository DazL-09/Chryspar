import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { parseAsString, useQueryStates } from 'nuqs';
import { eachDayOfInterval, format, parseISO, subDays } from 'date-fns';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatRupiah, fromDateRange, toDateRange, toIsoEnd, toIsoStart } from '../lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '@/components/ui/data-table';
import { SortableHeader } from '@/components/ui/sortable-header';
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
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';

interface ReportData {
  gross_sales: number;
  total_cogs: number;
  gross_profit: number;
  profit_margin_pct: number;
  total_orders: number;
  averageOrderValue: number;
  dailyTrend?: Array<{
    date: string;
    gross_sales: number;
    total_cogs: number;
    gross_profit: number;
  }>;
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
  const { company } = useAuth();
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
    queryKey: ['reports', 'summary', company?.id ?? null, filters.store, filters.from, filters.to],
    enabled: Boolean(filters.from && filters.to),
    queryFn: async () => {
      const params: Record<string, string> = {};
      if (filters.store) params.store_id = filters.store;
      if (filters.from) params.from = toIsoStart(filters.from);
      if (filters.to) params.to = toIsoEnd(filters.to);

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
    queryKey: ['stores', company?.id ?? null],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: StoreItem[] }>('/stores');
      return res.data?.data ?? [];
    },
  });

  const data = reportQuery.data ?? null;
  const stores = storesQuery.data ?? [];
  const loading = reportQuery.isLoading;

  type TopProduct = ReportData['topSellingProducts'][number];
  const topProductColumns = useMemo<ColumnDef<TopProduct>[]>(
    () => [
      {
        accessorKey: 'product_name',
        header: ({ column }) => (
          <SortableHeader
            label="Produk"
            direction={column.getIsSorted() || null}
            onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
          />
        ),
        cell: ({ row }) => (
          <div className="font-semibold text-[#18181B] flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-[#F4F4F5] text-[#18181B] flex items-center justify-center text-xs font-bold tabular-nums">
              {row.index + 1}
            </span>
            {row.original.product_name}
          </div>
        ),
      },
      {
        accessorKey: 'barcode',
        meta: { cellClassName: 'font-mono text-xs text-[#71717A] tabular-nums' },
        header: () => 'Barcode',
        cell: ({ row }) => row.original.barcode || '-',
      },
      {
        id: 'total_quantity',
        accessorFn: (row) => Number(row.total_quantity ?? 0),
        meta: { headerClassName: 'text-center', cellClassName: 'text-center font-medium text-[#18181B] tabular-nums' },
        header: ({ column }) => (
          <SortableHeader
            label="Kuantitas"
            align="center"
            direction={column.getIsSorted() || null}
            onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
          />
        ),
        cell: ({ row }) => row.original.total_quantity,
      },
      {
        id: 'total_revenue',
        accessorFn: (row) => Number(row.total_revenue ?? 0),
        meta: { headerClassName: 'text-right', cellClassName: 'text-right font-bold text-[#18181B] tabular-nums' },
        header: ({ column }) => (
          <SortableHeader
            label="Total Penjualan"
            align="right"
            direction={column.getIsSorted() || null}
            onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
          />
        ),
        cell: ({ row }) => formatRupiah(Number(row.original.total_revenue || 0)),
      },
    ],
    []
  );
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

  const dateRange: DateRange = toDateRange(filters.from, filters.to);

  const handleDateRangeChange = (range: DateRange) => {
    setFilters(fromDateRange(range));
  };

  const chartData = useMemo(() => {
    const raw = data?.dailyTrend ?? [];
    const byDate = new Map(raw.map((d) => [d.date, d]));
    const start = filters.from ? parseISO(filters.from) : null;
    const end = filters.to ? parseISO(filters.to) : null;
    if (start && end && !isNaN(start.getTime()) && !isNaN(end.getTime()) && start <= end) {
      const days = eachDayOfInterval({ start, end });
      if (days.length <= 60) {
        return days.map((day) => {
          const key = format(day, 'yyyy-MM-dd');
          const row = byDate.get(key);
          return {
            date: format(day, 'dd MMM'),
            gross_sales: row?.gross_sales ?? 0,
            total_cogs: row?.total_cogs ?? 0,
            gross_profit: row?.gross_profit ?? 0,
          };
        });
      }
    }
    return raw.length > 0
      ? raw
      : [
          {
            date: 'Ringkasan',
            gross_sales: data?.gross_sales || 0,
            total_cogs: data?.total_cogs || 0,
            gross_profit: data?.gross_profit || 0,
          },
        ];
  }, [data, filters.from, filters.to]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#18181B] flex items-center gap-2">
            <BarChart3 className="w-7 h-7 text-[#15803D]" />
            Laporan Finansial & Penjualan
          </h1>
          <p className="text-sm text-[#71717A] mt-1">
            Ringkasan omzet, harga pokok penjualan, laba kotor, dan metode pembayaran
          </p>
        </div>
        <button
          onClick={() => reportQuery.refetch()}
          disabled={reportQuery.isFetching}
          className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-[#E5E7EB] text-[#18181B] rounded-xl hover:bg-[#F9FAFB] transition font-medium disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${reportQuery.isFetching ? 'animate-spin' : ''}`} />
          Muat Ulang
        </button>
      </div>

      <div className="bg-white p-4 rounded-xl border border-[#E5E7EB] flex flex-wrap items-center justify-between gap-4">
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

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 w-full lg:w-auto">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Calendar className="w-4 h-4 text-[#71717A] flex-shrink-0" />
            <DateRangePicker value={dateRange} onChange={handleDateRangeChange} className="w-full sm:w-auto" />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Store className="w-4 h-4 text-[#71717A] flex-shrink-0" />
            <Select
              value={filters.store || 'ALL'}
              onValueChange={(val) => setFilters({ store: val === 'ALL' ? null : val })}
            >
              <SelectTrigger aria-label="Filter toko" className="w-full sm:w-56">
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

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
            {loading && !data ? (
              <>
                <Skeleton className="h-7 w-32" />
                <Skeleton className="h-3.5 w-28 mt-2" />
              </>
            ) : (
              <>
                <p className="text-2xl font-bold text-[#18181B] tabular-nums">
                  {formatRupiah(data?.gross_sales || 0)}
                </p>
                <p className="text-xs text-[#71717A] mt-1 tabular-nums">
                  Dari {data?.total_orders || 0} transaksi berhasil
                </p>
              </>
            )}
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-[#E5E7EB]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#71717A] uppercase tracking-wider">
              Total HPP
            </span>
            <div className="p-2 bg-[#FFFBEB] text-[#B45309] rounded-xl border border-[#FDE68A]">
              <ShoppingBag className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            {loading && !data ? (
              <Skeleton className="h-7 w-28" />
            ) : (
              <p className="text-2xl font-bold text-[#18181B] tabular-nums">
                {formatRupiah(data?.total_cogs || 0)}
              </p>
            )}
            <p className="text-xs text-[#71717A] mt-1">
              Biaya modal persediaan terjual
            </p>
          </div>
        </div>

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
            {loading && !data ? (
              <Skeleton className="h-7 w-28" />
            ) : (
              <p className={`text-2xl font-bold tabular-nums ${(data?.gross_profit || 0) >= 0 ? 'text-[#18181B]' : 'text-[#B91C1C]'}`}>
                {formatRupiah(data?.gross_profit || 0)}
              </p>
            )}
            <p className="text-xs text-[#71717A] mt-1">
              Omzet dikurangi Biaya Pokok terkunci
            </p>
          </div>
        </div>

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
            {loading && !data ? (
              <>
                <Skeleton className="h-7 w-16" />
                <Skeleton className="h-3.5 w-28 mt-2" />
              </>
            ) : (
              <>
                <p className="text-2xl font-bold text-[#18181B] tabular-nums">
                  {(data?.profit_margin_pct ?? 0).toFixed(1)}%
                </p>
                <p className="text-xs text-[#71717A] mt-1 tabular-nums">
                  Rata-rata: {formatRupiah(data?.averageOrderValue || 0)}/order
                </p>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="bg-white p-6 rounded-xl border border-[#E5E7EB]">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-[#18181B]">
            Grafik Pendapatan, Biaya Pokok &amp; Laba Kotor
          </h2>
          {loading && !data ? (
            <Skeleton className="h-6 w-24 rounded-full" />
          ) : (
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-[#F4F4F5] text-[#18181B] tabular-nums">
              Margin {(data?.profit_margin_pct ?? 0).toFixed(1)}%
            </span>
          )}
        </div>
        {loading && !data ? (
          <Skeleton className="h-64 w-full rounded-xl" />
        ) : (
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={chartData}
                margin={{ top: 8, right: 16, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="reportSalesGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#15803D" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#15803D" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="reportCogsGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#D97706" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#D97706" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="reportProfitGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#71717A' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#71717A' }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                  domain={['auto', 'auto']}
                  tickFormatter={(v) => {
                    if (v === 0) return 'Rp 0';
                    const abs = Math.abs(v);
                    const sign = v < 0 ? '-' : '';
                    if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}jt`;
                    if (abs >= 1000) return `${sign}${Math.round(abs / 1000)}rb`;
                    return String(v);
                  }}
                />
                <Tooltip
                  formatter={(value, name) => [formatRupiah(Number(value ?? 0)), String(name)]}
                  contentStyle={{
                    borderRadius: '0.75rem',
                    border: '1px solid #E5E7EB',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                <Area
                  type="monotone"
                  dataKey="gross_sales"
                  name="Pendapatan (Omzet)"
                  stroke="#15803D"
                  strokeWidth={2.5}
                  fill="url(#reportSalesGradient)"
                  dot={{ r: 3.5, fill: '#15803D', strokeWidth: 0 }}
                  activeDot={{ r: 5.5, fill: '#15803D' }}
                />
                <Area
                  type="monotone"
                  dataKey="total_cogs"
                  name="Biaya Pokok (HPP)"
                  stroke="#D97706"
                  strokeWidth={2.5}
                  fill="url(#reportCogsGradient)"
                  dot={{ r: 3.5, fill: '#D97706', strokeWidth: 0 }}
                  activeDot={{ r: 5.5, fill: '#D97706' }}
                />
                <Area
                  type="monotone"
                  dataKey="gross_profit"
                  name="Laba Kotor"
                  stroke="#2563EB"
                  strokeWidth={2.5}
                  fill="url(#reportProfitGradient)"
                  dot={{ r: 3.5, fill: '#2563EB', strokeWidth: 0 }}
                  activeDot={{ r: 5.5, fill: '#2563EB' }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-xl border border-[#E5E7EB] lg:col-span-1">
          <h2 className="text-base font-bold text-[#18181B] mb-4 flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-[#15803D]" />
            Metode Pembayaran
          </h2>

          <div className="space-y-4">
            {loading && !data ? (
              <>
                <Skeleton className="h-16 w-full rounded-xl" />
                <Skeleton className="h-16 w-full rounded-xl" />
              </>
            ) : !data?.paymentMethods || data.paymentMethods.length === 0 ? (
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
                        {formatRupiah(pm.total)}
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

        <div className="bg-white p-6 rounded-xl border border-[#E5E7EB] lg:col-span-2">
          <h2 className="text-base font-bold text-[#18181B] mb-4 flex items-center gap-2">
            <Award className="w-5 h-5 text-[#15803D]" />
            5 Produk Terlaris (Top Selling SKUs)
          </h2>

          <DataTable
            columns={topProductColumns}
            data={data?.topSellingProducts ?? []}
            loading={loading && !data}
            skeletonRows={5}
            getRowId={(p) => p.id}
            emptyState={<p className="text-sm text-[#71717A]">Belum ada penjualan pada periode ini.</p>}
            renderMobileCard={(p, idx) => (
              <div className="bg-white rounded-xl border border-[#E5E7EB] p-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-6 h-6 rounded-full bg-[#F4F4F5] text-[#18181B] flex items-center justify-center text-xs font-bold tabular-nums flex-shrink-0">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#18181B] truncate">{p.product_name}</p>
                    <p className="text-xs text-[#71717A] tabular-nums">
                      {p.total_quantity} terjual &bull; {p.barcode || '-'}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-bold text-[#18181B] tabular-nums flex-shrink-0">
                  {formatRupiah(Number(p.total_revenue || 0))}
                </span>
              </div>
            )}
          />
        </div>
      </div>
    </div>
  );
};

export default ReportsPage;
