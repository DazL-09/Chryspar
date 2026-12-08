import React, { useState, useEffect } from 'react';
import api from '../api/client';
import { cachedGet } from '../api/cache';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Clock,
  RefreshCw,
  Coins,
  CheckCircle,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  X,
  Store,
  User,
  Calendar,
} from 'lucide-react';

interface ShiftItem {
  id: string;
  store_id: string;
  store_name: string;
  user_id: string;
  cashier_name: string;
  start_cash: number;
  actual_cash: number | null;
  expected_cash: number | null;
  variance: number | null;
  status: 'OPEN' | 'CLOSED';
  opened_at: string;
  closed_at: string | null;
  total_orders: number;
  total_sales: number;
}

export const ShiftsPage: React.FC = () => {
  const [shifts, setShifts] = useState<ShiftItem[]>([]);
  const [stores, setStores] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedStore, setSelectedStore] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedShift, setSelectedShift] = useState<any | null>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [showReconcileModal, setShowReconcileModal] = useState(false);
  const [reconcileCash, setReconcileCash] = useState('');
  const [reconcileError, setReconcileError] = useState('');
  const [reconcileSuccess, setReconcileSuccess] = useState('');

  useEffect(() => {
    cachedGet<Array<{ id: string; name: string }>>('/stores', (data) => {
      setStores(data);
    }).catch((err) => console.error('Failed to load stores:', err));
  }, []);

  const fetchShifts = async () => {
    try {
      const params: Record<string, string> = {};
      if (statusFilter) params.status = statusFilter;
      if (selectedStore) params.store_id = selectedStore;
      if (fromDate) params.from = `${fromDate}T00:00:00Z`;
      if (toDate) params.to = `${toDate}T23:59:59Z`;

      await cachedGet<ShiftItem[]>(
        '/shifts',
        (data) => {
          setShifts(data);
          setLoading(false);
        },
        { params }
      );
    } catch (err: any) {
      console.error('Error fetching shifts:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchShifts();
  }, [statusFilter, selectedStore, fromDate, toDate]);

  const viewShiftDetail = async (shift: ShiftItem) => {
    try {
      const res = await api.get(`/shifts/${shift.id}`);
      if (res.data.success) {
        setSelectedShift(res.data.data);
        setShowDetailModal(true);
      }
    } catch (err) {
      console.error('Failed to get shift detail:', err);
    }
  };

  const openReconcileModal = (shift: ShiftItem) => {
    setSelectedShift(shift);
    setReconcileCash(shift.actual_cash !== null ? String(shift.actual_cash) : '');
    setReconcileError('');
    setReconcileSuccess('');
    setShowReconcileModal(true);
  };

  const handleReconcileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedShift) return;

    const actual = parseInt(reconcileCash, 10);
    if (isNaN(actual) || actual < 0) {
      setReconcileError('Masukkan jumlah uang fisik aktual yang valid');
      return;
    }

    try {
      setReconcileError('');
      const res = await api.post(`/shifts/${selectedShift.id}/reconcile`, {
        actual_cash: actual,
      });

      if (res.data.success) {
        setReconcileSuccess('Rekonsiliasi kas shift berhasil disimpan');
        setTimeout(() => {
          setShowReconcileModal(false);
          fetchShifts();
        }, 800);
      }
    } catch (err: any) {
      setReconcileError(err.response?.data?.message || 'Gagal merekonsiliasi shift');
    }
  };

  const formatRupiah = (val: number | null | undefined) => {
    if (val === null || val === undefined) return '-';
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
            <Clock className="w-6 h-6 text-emerald-600" />
            Rekonsiliasi Shift Kasir (Blind Count)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Verifikasi fisik kas laci vs sistem kasir offline sesuai prinsip Blind Count (ADR-007)
          </p>
        </div>
        <button
          onClick={fetchShifts}
          disabled={loading}
          className="inline-flex items-center px-3.5 py-2 border border-slate-300 rounded-lg shadow-sm text-sm font-medium text-slate-700 bg-white hover:bg-slate-50"
        >
          <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
          Muat Ulang
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center space-x-2">
            <span className="text-sm font-medium text-slate-700">Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-sm border border-slate-300 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">Semua Status</option>
              <option value="OPEN">Shift Aktif (OPEN)</option>
              <option value="CLOSED">Shift Ditutup (CLOSED)</option>
            </select>
          </div>
          <select
            value={selectedStore}
            onChange={(e) => setSelectedStore(e.target.value)}
            className="text-sm border border-slate-300 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            <option value="">Semua Cabang</option>
            {stores.map((st) => (
              <option key={st.id} value={st.id}>{st.name}</option>
            ))}
          </select>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            aria-label="Dari tanggal"
            className="text-sm border border-slate-300 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            aria-label="Sampai tanggal"
            className="text-sm border border-slate-300 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
        <div className="text-xs text-slate-500">
          Total shift terdaftar: <span className="font-semibold text-slate-800">{shifts.length}</span>
        </div>
      </div>

      {/* Shifts Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-slate-600 uppercase text-xs font-semibold">
              <tr>
                <th className="px-5 py-3">Kasir & Cabang</th>
                <th className="px-5 py-3">Waktu Buka / Tutup</th>
                <th className="px-5 py-3 text-right">Modal Awal</th>
                <th className="px-5 py-3 text-right">Ekspektasi Sistem</th>
                <th className="px-5 py-3 text-right">Setoran Fisik</th>
                <th className="px-5 py-3 text-center">Varians Selisih</th>
                <th className="px-5 py-3 text-center">Status</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-5 py-4"><Skeleton className="h-4 w-32" /></td>
                    <td className="px-5 py-4"><Skeleton className="h-4 w-36" /></td>
                    <td className="px-5 py-4 text-right"><Skeleton className="h-4 w-20 ml-auto" /></td>
                    <td className="px-5 py-4 text-right"><Skeleton className="h-4 w-20 ml-auto" /></td>
                    <td className="px-5 py-4 text-right"><Skeleton className="h-4 w-20 ml-auto" /></td>
                    <td className="px-5 py-4 text-center"><Skeleton className="h-5 w-20 mx-auto rounded-full" /></td>
                    <td className="px-5 py-4 text-center"><Skeleton className="h-5 w-16 mx-auto rounded-full" /></td>
                    <td className="px-5 py-4 text-right"><Skeleton className="h-4 w-16 ml-auto" /></td>
                  </tr>
                ))
              ) : shifts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-slate-400">
                    Belum ada riwayat shift yang tercatat.
                  </td>
                </tr>
              ) : (
                shifts.map((s) => {
                  const isClosed = s.status === 'CLOSED';
                  const variance = s.variance;

                  return (
                    <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-5 py-4">
                        <div className="font-semibold text-slate-900">{s.cashier_name}</div>
                        <div className="text-xs text-slate-500 flex items-center mt-0.5">
                          <Store className="w-3 h-3 mr-1 text-slate-400" />
                          {s.store_name}
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="text-xs text-slate-700">
                          Buka: {new Date(s.opened_at).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })}{' '}
                          {new Date(s.opened_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          {s.closed_at
                            ? `Tutup: ${new Date(s.closed_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`
                            : 'Sedang berjalan'}
                        </div>
                      </td>
                      <td className="px-5 py-4 text-right font-mono text-slate-700">
                        {formatRupiah(s.start_cash)}
                      </td>
                      <td className="px-5 py-4 text-right font-mono font-medium text-slate-800">
                        {formatRupiah(s.expected_cash)}
                      </td>
                      <td className="px-5 py-4 text-right font-mono text-slate-900 font-semibold">
                        {formatRupiah(s.actual_cash)}
                      </td>
                      <td className="px-5 py-4 text-center">
                        {!isClosed || variance === null ? (
                          <span className="text-xs text-slate-400 italic">Belum dihitung</span>
                        ) : variance === 0 ? (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                            <CheckCircle className="w-3 h-3 mr-1 text-emerald-600" />
                            Pas (Rp 0)
                          </span>
                        ) : variance < 0 ? (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-red-100 text-red-800">
                            <AlertCircle className="w-3 h-3 mr-1 text-red-600" />
                            Short: {formatRupiah(variance)}
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
                            <AlertTriangle className="w-3 h-3 mr-1 text-amber-600" />
                            Over: +{formatRupiah(variance)}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-center">
                        {isClosed ? (
                          <span className="px-2 py-0.5 rounded text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                            CLOSED
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded text-xs font-semibold bg-blue-100 text-blue-700 border border-blue-200 animate-pulse">
                            OPEN
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-right space-x-2">
                        <button
                          onClick={() => viewShiftDetail(s)}
                          className="text-xs font-medium text-emerald-600 hover:text-emerald-700 hover:underline"
                        >
                          Rincian
                        </button>
                        <button
                          onClick={() => openReconcileModal(s)}
                          className="text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-2 py-1 rounded"
                        >
                          Hitung Fisik
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Detail Shift */}
      {showDetailModal && selectedShift && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Coins className="w-5 h-5 text-emerald-600" />
                Rincian Shift Kasir
              </h3>
              <button
                onClick={() => setShowDetailModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="py-4 space-y-3 text-sm">
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Kasir:</span>
                <span className="font-semibold text-slate-800">{selectedShift.cashier_name}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Cabang Outlet:</span>
                <span className="font-semibold text-slate-800">{selectedShift.store_name}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Modal Kas Awal:</span>
                <span className="font-mono font-medium">{formatRupiah(selectedShift.start_cash)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Total Ekspektasi Kas:</span>
                <span className="font-mono font-semibold text-slate-900">{formatRupiah(selectedShift.expected_cash)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Kas Fisik Aktual (Blind Count):</span>
                <span className="font-mono font-bold text-emerald-700">{formatRupiah(selectedShift.actual_cash)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-50">
                <span className="text-slate-500">Varians Selisih Kas:</span>
                <span className="font-mono font-bold">
                  {selectedShift.variance === 0
                    ? 'Rp 0 (Pas)'
                    : formatRupiah(selectedShift.variance)}
                </span>
              </div>

              {/* Associated Orders */}
              <div className="pt-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                  Daftar Transaksi Kasir ({selectedShift.orders?.length || 0} pesanan):
                </div>
                <div className="max-h-40 overflow-y-auto space-y-1.5 border border-slate-100 rounded-lg p-2 bg-slate-50">
                  {selectedShift.orders && selectedShift.orders.length > 0 ? (
                    selectedShift.orders.map((o: any) => (
                      <div key={o.id} className="flex justify-between items-center text-xs">
                        <span className="font-mono text-slate-700">{o.invoice_number}</span>
                        <span className="text-slate-500">{o.payment_method}</span>
                        <span className="font-mono font-medium">{formatRupiah(o.total_amount)}</span>
                      </div>
                    ))
                  ) : (
                    <div className="text-center text-xs text-slate-400 py-2">
                      Belum ada transaksi pada shift ini.
                    </div>
                  )}
                </div>
              </div>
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

      {/* Modal Reconcile / Input Kas Fisik */}
      {showReconcileModal && selectedShift && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100">
              <h3 className="text-lg font-bold text-slate-900">Input Setoran Kas Fisik</h3>
              <button
                onClick={() => setShowReconcileModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleReconcileSubmit} className="space-y-4 py-4">
              {reconcileError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-600 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  {reconcileError}
                </div>
              )}
              {reconcileSuccess && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-600 flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 flex-shrink-0" />
                  {reconcileSuccess}
                </div>
              )}

              <div className="bg-slate-50 p-3 rounded-lg text-xs text-slate-600 space-y-1">
                <div>Kasir: <strong className="text-slate-800">{selectedShift.cashier_name}</strong></div>
                <div>Modal Kas Awal: <strong className="text-slate-800">{formatRupiah(selectedShift.start_cash)}</strong></div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  Uang Fisik Aktual di Laci (Rp)
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  placeholder="Misal: 500000"
                  value={reconcileCash}
                  onChange={(e) => setReconcileCash(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono text-base"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Server akan secara otomatis menghitung ekspektasi kas dan selisih (varians).
                </p>
              </div>

              <div className="pt-4 border-t border-slate-100 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowReconcileModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-medium shadow-sm"
                >
                  Simpan & Tutup Shift
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
