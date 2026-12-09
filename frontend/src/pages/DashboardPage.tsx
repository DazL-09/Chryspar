import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import api from '../api/client';
import { formatRupiah } from '../lib/utils';
import { useAuth } from '../context/AuthContext';
import {
  Award,
  Users,
  DollarSign,
  AlertTriangle,
  PlusCircle,
  TrendingUp,
  Receipt,
  ArrowUpRight,
  ShoppingBag,
  Calculator,
  RefreshCw,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

interface DashboardData {
  totalProducts: number;
  totalStaff: number;
  totalStores: number;
  todaySales: number;
  todayOrders: number;
  pendingShiftsCount?: number;
  needsReviewCount?: number;
  topProductToday?: {
    name: string;
    qty: number;
  } | null;
  lastSyncAt?: string | null;
  salesTrend7Days?: Array<{
    date: string;
    total_sales: number;
    order_count: number;
  }>;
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

  const dashboardQuery = useQuery({
    queryKey: ['dashboard', 'summary', company?.id ?? null, store?.id ?? null],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: DashboardData }>(
        '/dashboard/summary',
        store?.id ? { params: { store_id: store.id } } : undefined
      );
      if (!res.data?.success) {
        throw new Error('Gagal memuat ringkasan dashboard');
      }
      return res.data.data;
    },
  });

  const data = dashboardQuery.data ?? null;
  const loading = dashboardQuery.isLoading;

  const todaySales = data?.todaySales ?? 0;
  const todayOrders = data?.todayOrders ?? 0;
  const averageOrderValue = todayOrders > 0 ? Math.round(todaySales / todayOrders) : 0;
  const topProduct = data?.topProductToday ?? null;
  const salesTrend = (data?.salesTrend7Days ?? []).map((d) => ({
    ...d,
    label: new Date(`${d.date}T00:00:00`).toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
    }),
  }));

  const lastSyncText = data?.lastSyncAt
    ? new Date(data.lastSyncAt).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Belum ada sinkronisasi';

  return (
    <div className="space-y-6">
      {/* Clean Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#18181B]">Ringkasan Operasional</h1>
          <p className="text-sm text-[#71717A] mt-0.5">
            Gerai aktif: <span className="font-medium text-[#18181B]">{store?.name || 'Toko Utama'}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button asChild variant="success">
            <Link to="/products">
              <PlusCircle className="w-4 h-4" />
              Kelola Produk
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/staff">
              <Users className="w-4 h-4" />
              Kelola Staf
            </Link>
          </Button>
        </div>
      </div>

      {/* Sharpened Daily KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <Card>
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase text-[#71717A] tracking-wider">Penjualan Hari Ini</p>
              {loading ? (
                <>
                  <Skeleton className="h-7 w-28 mt-1.5" />
                  <Skeleton className="h-3.5 w-24 mt-2" />
                </>
              ) : (
                <>
                  <p className="text-xl font-bold text-[#18181B] mt-1 tabular-nums">{formatRupiah(todaySales)}</p>
                  {todayOrders > 0 ? (
                    <p className="text-xs text-[#15803D] mt-1 flex items-center tabular-nums">
                      <TrendingUp className="w-3.5 h-3.5 mr-1" />
                      {todayOrders} transaksi selesai
                    </p>
                  ) : (
                    <p className="text-xs text-[#71717A] mt-1 tabular-nums">0 transaksi hari ini</p>
                  )}
                </>
              )}
            </div>
            <div className="w-11 h-11 rounded-xl bg-[#F0FDF4] text-[#15803D] flex items-center justify-center border border-[#BBF7D0]">
              <DollarSign className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase text-[#71717A] tracking-wider">Total Transaksi</p>
              {loading ? (
                <>
                  <Skeleton className="h-7 w-24 mt-1.5" />
                  <Skeleton className="h-3.5 w-20 mt-2" />
                </>
              ) : (
                <>
                  <p className="text-xl font-bold text-[#18181B] mt-1 tabular-nums">{todayOrders} Pesanan</p>
                  <Link to="/orders" className="text-xs text-[#15803D] hover:underline mt-1 inline-flex items-center">
                    Lihat pesanan <ArrowUpRight className="w-3 h-3 ml-0.5" />
                  </Link>
                </>
              )}
            </div>
            <div className="w-11 h-11 rounded-xl bg-[#F4F4F5] text-[#18181B] flex items-center justify-center border border-[#E5E7EB]">
              <ShoppingBag className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase text-[#71717A] tracking-wider">Rata-rata Transaksi</p>
              {loading ? (
                <>
                  <Skeleton className="h-7 w-28 mt-1.5" />
                  <Skeleton className="h-3.5 w-24 mt-2" />
                </>
              ) : (
                <>
                  <p className="text-xl font-bold text-[#18181B] mt-1 tabular-nums">
                    {formatRupiah(averageOrderValue)}
                  </p>
                  <p className="text-xs text-[#71717A] mt-1">Nilai rata-rata per struk</p>
                </>
              )}
            </div>
            <div className="w-11 h-11 rounded-xl bg-[#F4F4F5] text-[#18181B] flex items-center justify-center border border-[#E5E7EB]">
              <Calculator className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase text-[#71717A] tracking-wider">Produk Terlaris</p>
              {loading ? (
                <>
                  <Skeleton className="h-6 w-28 mt-1.5" />
                  <Skeleton className="h-3.5 w-20 mt-2" />
                </>
              ) : (
                <>
                  <p className="text-base font-bold text-[#18181B] mt-1 truncate">
                    {topProduct ? topProduct.name : 'Belum ada penjualan'}
                  </p>
                  {topProduct ? (
                    <p className="text-xs text-[#15803D] mt-1 tabular-nums">{topProduct.qty} pcs terjual hari ini</p>
                  ) : (
                    <Link to="/products" className="text-xs text-[#15803D] hover:underline mt-1 inline-flex items-center">
                      {data?.totalProducts || 0} SKU aktif <ArrowUpRight className="w-3 h-3 ml-0.5" />
                    </Link>
                  )}
                </>
              )}
            </div>
            <div className="w-11 h-11 rounded-xl bg-[#FFFBEB] text-[#B45309] flex items-center justify-center border border-[#FDE68A] flex-shrink-0">
              <Award className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 7-Day Sales Trend Graph */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="text-base">Tren Penjualan (7 Hari Terakhir)</CardTitle>
            <p className="text-xs text-[#71717A] mt-0.5">Grafik omzet harian dari transaksi selesai</p>
          </div>
          <Link to="/reports" className="text-xs font-medium text-[#15803D] hover:underline inline-flex items-center">
            Laporan lengkap <ArrowUpRight className="w-3.5 h-3.5 ml-0.5" />
          </Link>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="h-60 w-full rounded-xl" />
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={salesTrend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="salesAreaGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#15803D" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#15803D" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#71717A' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#71717A' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}rb` : String(v))}
                  />
                  <Tooltip
                    formatter={(value: any) => [formatRupiah(Number(value || 0)), 'Penjualan']}
                    contentStyle={{
                      borderRadius: '0.75rem',
                      border: '1px solid #E5E7EB',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="total_sales"
                    stroke="#15803D"
                    strokeWidth={2.5}
                    fill="url(#salesAreaGradient)"
                    dot={{ r: 3, fill: '#15803D', strokeWidth: 0 }}
                    activeDot={{ r: 5, fill: '#15803D' }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Grid: Low Stock Warnings & Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Low Stock Alerts */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-4">
            <div className="flex items-center space-x-2">
              <AlertTriangle className="w-5 h-5 text-[#B45309]" />
              <CardTitle>Stok Menipis</CardTitle>
            </div>
            <Link to="/products" className="text-xs font-medium text-[#15803D] hover:underline">
              Kelola Stok &rarr;
            </Link>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-3">
                <Skeleton className="h-12 w-full rounded-lg" />
                <Skeleton className="h-12 w-full rounded-lg" />
                <Skeleton className="h-12 w-full rounded-lg" />
              </div>
            ) : !data?.lowStockItems || data.lowStockItems.length === 0 ? (
              <div className="py-8 text-center text-[#71717A] text-sm">Semua stok aman.</div>
            ) : (
              <div className="divide-y divide-[#E5E7EB]">
                {data.lowStockItems.map((item) => (
                  <div key={item.id} className="py-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#18181B] truncate">{item.name}</p>
                      <p className="text-xs text-[#71717A] tabular-nums truncate">Barcode: {item.barcode || '-'}</p>
                    </div>
                    <Badge variant={item.current_stock <= 0 ? 'destructive' : 'warning'} className="tabular-nums flex-shrink-0 whitespace-nowrap">
                      {item.current_stock} pcs (Min: {item.min_stock})
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Transactions */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-4">
            <div className="flex items-center space-x-2">
              <Receipt className="w-5 h-5 text-[#15803D]" />
              <CardTitle>Transaksi Terakhir</CardTitle>
            </div>
            <Badge variant="outline" className="text-[#71717A] font-normal gap-1.5">
              <RefreshCw className="w-3 h-3" />
              <span className="tabular-nums">{loading ? 'Memuat...' : lastSyncText}</span>
            </Badge>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-3">
                <Skeleton className="h-12 w-full rounded-lg" />
                <Skeleton className="h-12 w-full rounded-lg" />
                <Skeleton className="h-12 w-full rounded-lg" />
              </div>
            ) : !data?.recentOrders || data.recentOrders.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-sm font-medium text-[#18181B]">
                  Menunggu transaksi pertama dari aplikasi POS kasir
                </p>
                <p className="text-xs text-[#71717A]">
                  Status sinkronisasi terakhir: <span className="font-medium">{lastSyncText}</span>
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#E5E7EB]">
                {data.recentOrders.map((order) => (
                  <div key={order.id} className="py-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#18181B] tabular-nums truncate">{order.invoice_number}</p>
                      <p className="text-xs text-[#71717A] truncate">
                        Kasir: {order.cashier_name || 'Staf'} &bull; {order.store_name}
                      </p>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className="text-sm font-bold text-[#18181B] tabular-nums">{formatRupiah(order.total_amount)}</p>
                      <span className="text-[11px] text-[#71717A] tabular-nums">
                        {new Date(order.created_at).toLocaleTimeString('id-ID', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
