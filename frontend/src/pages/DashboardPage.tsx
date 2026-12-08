import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { cachedGet } from '../api/cache';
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
        await cachedGet<DashboardData>('/dashboard/summary', (summary) => {
          setData(summary);
          setLoading(false);
        });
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
      <div className="space-y-8">
        <Skeleton className="h-32 w-full rounded-2xl" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <Skeleton className="h-64 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Banner */}
      <div className="bg-gradient-to-r from-emerald-800 to-slate-900 rounded-2xl p-6 text-white shadow-lg flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <Badge className="mb-2 bg-emerald-500/20 text-emerald-300 border-emerald-500/30">
            Tenant: {company?.name}
          </Badge>
          <h1 className="text-2xl font-bold tracking-tight">Ringkasan Operasional</h1>
          <p className="text-slate-300 text-sm mt-1">
            Gerai aktif: {store?.name || 'Toko Utama'}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Button asChild className="bg-emerald-600 hover:bg-emerald-500">
            <Link to="/products">
              <PlusCircle className="w-4 h-4" />
              Kelola Produk
            </Link>
          </Button>
          <Button asChild variant="secondary" className="bg-white/10 text-white hover:bg-white/20 border-0">
            <Link to="/staff">
              <Users className="w-4 h-4" />
              Kelola Staf
            </Link>
          </Button>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <Card>
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase text-gray-500 tracking-wider">Penjualan Hari Ini</p>
              <p className="text-xl font-bold text-gray-900 mt-1">{formatRupiah(data?.todaySales || 0)}</p>
              <p className="text-xs text-emerald-600 mt-1 flex items-center">
                <TrendingUp className="w-3.5 h-3.5 mr-1" />
                {data?.todayOrders || 0} transaksi
              </p>
            </div>
            <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <DollarSign className="w-6 h-6" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 flex items-center justify-between">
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
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase text-gray-500 tracking-wider">Staf Kasir</p>
              <p className="text-xl font-bold text-gray-900 mt-1">{data?.totalStaff || 0} Pengguna</p>
              <Link to="/staff" className="text-xs text-emerald-600 hover:underline mt-1 inline-flex items-center">
                Atur PIN kasir <ArrowUpRight className="w-3 h-3 ml-0.5" />
              </Link>
            </div>
            <div className="w-12 h-12 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
              <Users className="w-6 h-6" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase text-gray-500 tracking-wider">Gerai</p>
              <p className="text-xl font-bold text-gray-900 mt-1">{data?.totalStores || 1} Lokasi</p>
              <Link to="/stores" className="text-xs text-emerald-600 hover:underline mt-1 inline-flex items-center">
                Detail toko <ArrowUpRight className="w-3 h-3 ml-0.5" />
              </Link>
            </div>
            <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Store className="w-6 h-6" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Grid: Low Stock Warnings & Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Low Stock Alerts */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-4">
            <div className="flex items-center space-x-2">
              <AlertTriangle className="w-5 h-5 text-amber-500" />
              <CardTitle>Stok Menipis</CardTitle>
            </div>
            <Link to="/products" className="text-xs font-medium text-emerald-600 hover:underline">
              Kelola Stok &rarr;
            </Link>
          </CardHeader>
          <CardContent>
            {(!data?.lowStockItems || data.lowStockItems.length === 0) ? (
              <div className="py-8 text-center text-gray-400 text-sm">
                Semua stok aman.
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {data.lowStockItems.map((item) => (
                  <div key={item.id} className="py-3 flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold text-gray-900">{item.name}</p>
                      <p className="text-xs text-gray-500">Barcode: {item.barcode || '-'}</p>
                    </div>
                    <Badge variant={item.current_stock <= 0 ? 'destructive' : 'warning'}>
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
              <Receipt className="w-5 h-5 text-emerald-600" />
              <CardTitle>Transaksi Terakhir</CardTitle>
            </div>
            <Badge variant="outline" className="text-gray-500 font-normal">
              Tersinkron
            </Badge>
          </CardHeader>
          <CardContent>
            {(!data?.recentOrders || data.recentOrders.length === 0) ? (
              <div className="py-8 text-center text-gray-400 text-sm">
                Belum ada transaksi dari kasir.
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
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
