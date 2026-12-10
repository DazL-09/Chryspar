import React, { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../api/client';
import { formatRupiah, toIsoStart, toIsoEnd } from '../lib/utils';
import { useAuth } from '../context/AuthContext';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { SortableHeader } from '@/components/ui/sortable-header';
import { useTableSort } from '@/hooks/useTableSort';
import { LoadingButton } from '@/components/ui/loading-button';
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
  SlidersHorizontal,
  Info,
  Calculator,
  Trash2,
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
  status: 'OPEN' | 'CLOSED' | 'VOIDED';
  opened_at: string;
  closed_at: string | null;
  total_orders: number;
  total_sales: number;
}

const VOID_QUICK_REASONS = ['Salah buka shift', 'Duplikat', 'Lainnya'] as const;

const STATUS_BADGE_CLASSES: Record<ShiftItem['status'], string> = {
  OPEN: 'bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]',
  CLOSED: 'bg-[#F4F4F5] text-[#71717A] border border-[#E5E7EB]',
  VOIDED: 'bg-[#F4F4F5] text-[#71717A] border border-[#E5E7EB]',
};

export const ShiftsPage: React.FC = () => {
  const { company } = useAuth();
  const queryClient = useQueryClient();
  const [selectedStore, setSelectedStore] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [selectedShift, setSelectedShift] = useState<any | null>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [showReconcileModal, setShowReconcileModal] = useState(false);
  const [reconcileCash, setReconcileCash] = useState('');
  const [reconcileError, setReconcileError] = useState('');
  const [reconcileSuccess, setReconcileSuccess] = useState('');
  const [showVoidModal, setShowVoidModal] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [voidError, setVoidError] = useState('');
  const [voidSuccess, setVoidSuccess] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const reconcileTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const voidTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (reconcileTimeoutRef.current) {
        clearTimeout(reconcileTimeoutRef.current);
      }
      if (voidTimeoutRef.current) {
        clearTimeout(voidTimeoutRef.current);
      }
    };
  }, []);

  const storesQuery = useQuery({
    queryKey: ['stores', company?.id ?? null],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: Array<{ id: string; name: string }> }>('/stores');
      return res.data?.data ?? [];
    },
  });

  const shiftsQuery = useQuery({
    queryKey: ['shifts', company?.id ?? null, statusFilter, selectedStore, fromDate, toDate, page],
    queryFn: async () => {
      const params: Record<string, string | number> = { page, page_size: pageSize };
      if (statusFilter) params.status = statusFilter;
      if (selectedStore) params.store_id = selectedStore;
      if (fromDate) params.from = toIsoStart(fromDate);
      if (toDate) params.to = toIsoEnd(toDate);

      const res = await api.get<{
        success: boolean;
        data: ShiftItem[];
        pagination?: { page: number; page_size: number; total: number; total_pages: number };
      }>('/shifts', { params });
      if (!res.data?.success) {
        throw new Error('Gagal memuat data shift');
      }
      return {
        items: res.data.data,
        pagination: res.data.pagination ?? { page: 1, page_size: pageSize, total: res.data.data.length, total_pages: 1 },
      };
    },
  });

  const stores = storesQuery.data ?? [];
  const shifts = shiftsQuery.data?.items ?? [];
  const pagination = shiftsQuery.data?.pagination ?? { page: 1, page_size: pageSize, total: 0, total_pages: 1 };
  const loading = shiftsQuery.isLoading;
  const refreshing = shiftsQuery.isFetching;

  useEffect(() => {
    setPage(1);
  }, [statusFilter, selectedStore, fromDate, toDate]);

  const {
    sortedItems: sortedShifts,
    toggleSort: toggleShiftSort,
    getDirection: getShiftSortDir,
  } = useTableSort(shifts, {
    cashier: (s) => s.cashier_name,
    opened_at: (s) => new Date(s.opened_at).getTime(),
    start_cash: (s) => Number(s.start_cash ?? 0),
    expected_cash: (s) => Number(s.expected_cash ?? 0),
    actual_cash: (s) => (s.actual_cash === null ? null : Number(s.actual_cash)),
    variance: (s) => (s.variance === null ? null : Number(s.variance)),
  });

  const reconcileMutation = useMutation({
    mutationFn: async ({ shiftId, actualCash }: { shiftId: string; actualCash: number }) => {
      const res = await api.post(`/shifts/${shiftId}/reconcile`, {
        actual_cash: actualCash,
      });
      if (!res.data?.success) {
        throw new Error(res.data?.message || 'Gagal merekonsiliasi shift');
      }
      return res.data;
    },
    onSuccess: () => {
      setReconcileSuccess('Rekonsiliasi kas shift berhasil disimpan');
      if (reconcileTimeoutRef.current) {
        clearTimeout(reconcileTimeoutRef.current);
      }
      reconcileTimeoutRef.current = setTimeout(() => {
        setShowReconcileModal(false);
        queryClient.invalidateQueries({ queryKey: ['shifts', company?.id ?? null] });
        queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      }, 800);
    },
    onError: (err: any) => {
      setReconcileError(err.response?.data?.message || err.message || 'Gagal merekonsiliasi shift');
    },
  });

  const reconciling = reconcileMutation.isPending;

  const voidMutation = useMutation({
    mutationFn: async ({ shiftId, reason }: { shiftId: string; reason: string }) => {
      const res = await api.post(`/shifts/${shiftId}/void`, { reason });
      if (!res.data?.success) {
        throw new Error(res.data?.message || 'Gagal membatalkan shift');
      }
      return res.data;
    },
    onSuccess: () => {
      setVoidSuccess('Shift kosong berhasil di-void');
      if (voidTimeoutRef.current) {
        clearTimeout(voidTimeoutRef.current);
      }
      voidTimeoutRef.current = setTimeout(() => {
        setShowVoidModal(false);
        queryClient.invalidateQueries({ queryKey: ['shifts'] });
        queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      }, 800);
    },
    onError: (err: any) => {
      setVoidError(err.response?.data?.message || err.message || 'Gagal membatalkan shift');
    },
  });

  const voiding = voidMutation.isPending;

  const viewShiftDetail = async (shift: ShiftItem) => {
    setErrorMessage(null);
    try {
      const res = await api.get(`/shifts/${shift.id}`);
      if (res.data.success) {
        setSelectedShift(res.data.data);
        setShowDetailModal(true);
      }
    } catch (err: any) {
      setErrorMessage(err.response?.data?.message || 'Gagal memuat rincian shift.');
    }
  };

  const openReconcileModal = (shift: ShiftItem) => {
    setSelectedShift(shift);
    setReconcileCash(shift.actual_cash !== null ? String(shift.actual_cash) : '');
    setReconcileError('');
    setReconcileSuccess('');
    setShowReconcileModal(true);
  };

  const openVoidModal = (shift: ShiftItem) => {
    setSelectedShift(shift);
    setVoidReason('');
    setVoidError('');
    setVoidSuccess('');
    setShowVoidModal(true);
  };

  const handleReconcileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedShift || reconciling) return;

    const actual = parseInt(reconcileCash, 10);
    if (isNaN(actual) || actual < 0) {
      setReconcileError('Masukkan jumlah uang fisik aktual yang valid');
      return;
    }

    setReconcileError('');
    reconcileMutation.mutate({ shiftId: selectedShift.id, actualCash: actual });
  };

  const handleVoidSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedShift || voiding) return;

    const trimmedReason = voidReason.trim();
    if (!trimmedReason) {
      setVoidError('Alasan void wajib diisi');
      return;
    }

    setVoidError('');
    voidMutation.mutate({ shiftId: selectedShift.id, reason: trimmedReason });
  };

  const renderStatusBadge = (status: ShiftItem['status']) => (
    <span
      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${STATUS_BADGE_CLASSES[status]}`}
    >
      {status}
    </span>
  );

  const renderActionButtons = (s: ShiftItem) => (
    <div className="inline-flex items-center justify-end gap-1.5">
      <button
        type="button"
        onClick={() => viewShiftDetail(s)}
        title="Rincian Shift"
        aria-label="Rincian Shift"
        className="p-1.5 rounded-lg text-[#15803D] bg-[#F0FDF4] hover:bg-[#DCFCE7] border border-[#BBF7D0] transition-colors"
      >
        <Info className="w-4 h-4" />
      </button>
      {s.status !== 'VOIDED' && (
        <button
          type="button"
          onClick={() => openReconcileModal(s)}
          title="Rekonsiliasi Shift"
          aria-label="Rekonsiliasi Shift"
          className="p-1.5 rounded-lg text-[#18181B] bg-[#F4F4F5] hover:bg-[#E5E7EB] border border-[#E5E7EB] transition-colors"
        >
          <Calculator className="w-4 h-4" />
        </button>
      )}
      {s.total_orders === 0 && s.status !== 'VOIDED' && (
        <button
          type="button"
          onClick={() => openVoidModal(s)}
          title="Void Shift Kosong"
          aria-label="Void Shift Kosong"
          className="p-1.5 rounded-lg text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] transition-colors"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#18181B] flex items-center gap-2">
            <Clock className="w-6 h-6 text-[#15803D]" />
            Rekonsiliasi Shift Kasir
          </h1>
          <p className="text-sm text-[#71717A] mt-1">
            Cocokkan uang fisik laci dengan catatan sistem kasir
          </p>
        </div>
        <button
          onClick={() => shiftsQuery.refetch()}
          disabled={refreshing}
          className="inline-flex items-center px-3.5 py-2 border border-[#E5E7EB] rounded-xl text-sm font-medium text-[#18181B] bg-white hover:bg-[#F9FAFB]"
        >
          <RefreshCw className={`w-4 h-4 mr-2 ${refreshing ? 'animate-spin' : ''}`} />
          Muat Ulang
        </button>
      </div>

      {errorMessage && (
        <div className="p-4 bg-[#FEF2F2] border border-[#FECACA] rounded-xl flex items-center justify-between gap-3 text-sm text-[#B91C1C]">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button onClick={() => setErrorMessage(null)} className="text-[#B91C1C] hover:text-[#991B1B] p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="bg-white p-3 sm:p-4 rounded-xl border border-[#E5E7EB] flex items-center justify-between gap-3">
        <div className="flex md:hidden items-center justify-between w-full gap-2">
          <span className="text-xs text-[#71717A] tabular-nums">
            Total shift: <strong className="text-[#18181B]">{pagination.total}</strong>
          </span>
          <button
            type="button"
            onClick={() => setMobileFiltersOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 h-10 px-3 border border-[#E5E7EB] rounded-xl text-xs font-semibold text-[#18181B] bg-white hover:bg-[#F9FAFB]"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Filter Shift</span>
            {(statusFilter || selectedStore || fromDate || toDate) && (
              <span className="w-2 h-2 rounded-full bg-[#15803D]" />
            )}
          </button>
        </div>

        <div className="hidden md:flex md:flex-wrap lg:flex-nowrap items-center justify-between gap-3 w-full">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-[#18181B]">Status:</span>
              <Select
                value={statusFilter || 'ALL'}
                onValueChange={(val) => setStatusFilter(val === 'ALL' ? '' : val)}
              >
                <SelectTrigger aria-label="Filter status shift" className="w-44">
                  <SelectValue placeholder="Semua Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Semua Status</SelectItem>
                  <SelectItem value="OPEN">Shift Aktif (OPEN)</SelectItem>
                  <SelectItem value="CLOSED">Shift Ditutup (CLOSED)</SelectItem>
                  <SelectItem value="VOIDED">Shift Dibatalkan (VOIDED)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Select
              value={selectedStore || 'ALL'}
              onValueChange={(val) => setSelectedStore(val === 'ALL' ? '' : val)}
            >
              <SelectTrigger aria-label="Filter cabang" className="w-44">
                <SelectValue placeholder="Semua Cabang" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Semua Cabang</SelectItem>
                {stores.map((st) => (
                  <SelectItem key={st.id} value={st.id}>
                    {st.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              aria-label="Dari tanggal"
              className="text-sm border border-[#E5E7EB] rounded-xl px-3 py-1.5 text-[#18181B] focus:outline-none focus:ring-2 focus:ring-[#18181B] tabular-nums"
            />
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              aria-label="Sampai tanggal"
              className="text-sm border border-[#E5E7EB] rounded-xl px-3 py-1.5 text-[#18181B] focus:outline-none focus:ring-2 focus:ring-[#18181B] tabular-nums"
            />
          </div>
          <div className="text-xs text-[#71717A] tabular-nums flex-shrink-0">
            Total shift terdaftar: <span className="font-semibold text-[#18181B]">{pagination.total}</span>
          </div>
        </div>
      </div>

      <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden">
        <div className="md:hidden divide-y divide-[#E5E7EB]">
          {loading ? (
            Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="p-4 space-y-2.5">
                <div className="flex justify-between">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-5 w-16 rounded-full" />
                </div>
                <Skeleton className="h-3 w-40" />
                <Skeleton className="h-8 w-full rounded-lg" />
              </div>
            ))
          ) : sortedShifts.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-[#71717A]">
              Belum ada riwayat shift yang tercatat.
            </div>
          ) : (
            sortedShifts.map((s) => {
              const isClosed = s.status === 'CLOSED';
              const variance = s.variance;
              return (
                <div key={s.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-[#18181B] truncate">{s.cashier_name}</div>
                      <div className="text-xs text-[#71717A] flex items-center gap-1 mt-0.5">
                        <Store className="w-3 h-3 flex-shrink-0" />
                        <span className="truncate">{s.store_name}</span>
                      </div>
                    </div>
                    {renderStatusBadge(s.status)}
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs bg-[#F9FAFB] p-2.5 rounded-xl border border-[#E5E7EB]">
                    <div>
                      <div className="text-[10px] text-[#71717A]">Modal Awal</div>
                      <div className="font-semibold text-[#18181B] tabular-nums">{formatRupiah(s.start_cash)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#71717A]">Catatan Sistem</div>
                      <div className="font-semibold text-[#18181B] tabular-nums">{formatRupiah(s.expected_cash)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#71717A]">Uang Fisik</div>
                      <div className="font-semibold text-[#18181B] tabular-nums">{formatRupiah(s.actual_cash)}</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      {!isClosed || variance === null ? (
                        <span className="text-xs text-[#71717A] italic">Belum dihitung</span>
                      ) : variance === 0 ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0] tabular-nums whitespace-nowrap">
                          Pas (Rp 0)
                        </span>
                      ) : variance < 0 ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA] tabular-nums whitespace-nowrap">
                          Kurang: {formatRupiah(variance)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] tabular-nums whitespace-nowrap">
                          Lebih: +{formatRupiah(variance)}
                        </span>
                      )}
                    </div>
                    {renderActionButtons(s)}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="min-w-full divide-y divide-[#E5E7EB] text-left text-sm">
            <thead className="bg-[#F9FAFB] text-[#71717A] uppercase text-xs font-semibold">
              <tr>
                <th className="px-5 py-3">
                  <SortableHeader label="Kasir & Cabang" direction={getShiftSortDir('cashier')} onClick={() => toggleShiftSort('cashier')} />
                </th>
                <th className="px-5 py-3">
                  <SortableHeader label="Waktu Buka / Tutup" direction={getShiftSortDir('opened_at')} onClick={() => toggleShiftSort('opened_at')} />
                </th>
                <th className="px-5 py-3 text-right">
                  <SortableHeader label="Modal Awal" align="right" direction={getShiftSortDir('start_cash')} onClick={() => toggleShiftSort('start_cash')} />
                </th>
                <th className="px-5 py-3 text-right">
                  <SortableHeader label="Catatan Sistem" align="right" direction={getShiftSortDir('expected_cash')} onClick={() => toggleShiftSort('expected_cash')} />
                </th>
                <th className="px-5 py-3 text-right">
                  <SortableHeader label="Uang Fisik" align="right" direction={getShiftSortDir('actual_cash')} onClick={() => toggleShiftSort('actual_cash')} />
                </th>
                <th className="px-5 py-3 text-right">
                  <SortableHeader label="Selisih Kas" align="right" direction={getShiftSortDir('variance')} onClick={() => toggleShiftSort('variance')} />
                </th>
                <th className="px-5 py-3 text-center">Status</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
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
                  <td colSpan={8} className="px-5 py-12 text-center text-[#71717A]">
                    Belum ada riwayat shift yang tercatat.
                  </td>
                </tr>
              ) : (
                sortedShifts.map((s) => {
                  const isClosed = s.status === 'CLOSED';
                  const variance = s.variance;

                  return (
                    <tr key={s.id} className="hover:bg-[#F9FAFB] transition-colors">
                      <td className="px-5 py-4">
                        <div className="font-semibold text-[#18181B]">{s.cashier_name}</div>
                        <div className="text-xs text-[#71717A] flex items-center mt-0.5">
                          <Store className="w-3 h-3 mr-1 text-[#71717A]" />
                          {s.store_name}
                        </div>
                      </td>
                      <td className="px-5 py-4 tabular-nums">
                        <div className="text-xs text-[#18181B]">
                          Buka: {new Date(s.opened_at).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })}{' '}
                          {new Date(s.opened_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                        </div>
                        <div className="text-xs text-[#71717A] mt-0.5">
                          {s.closed_at
                            ? `Tutup: ${new Date(s.closed_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`
                            : 'Sedang berjalan'}
                        </div>
                      </td>
                      <td className="px-5 py-4 text-right text-[#18181B] tabular-nums">
                        {formatRupiah(s.start_cash)}
                      </td>
                      <td className="px-5 py-4 text-right font-medium text-[#18181B] tabular-nums">
                        {formatRupiah(s.expected_cash)}
                      </td>
                      <td className="px-5 py-4 text-right text-[#18181B] font-semibold tabular-nums">
                        {formatRupiah(s.actual_cash)}
                      </td>
                      <td className="px-5 py-4 text-right">
                        {!isClosed || variance === null ? (
                          <span className="text-xs text-[#71717A] italic">Belum dihitung</span>
                        ) : variance === 0 ? (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0] tabular-nums">
                            <CheckCircle className="w-3 h-3 mr-1 text-[#15803D]" />
                            Pas (Rp 0)
                          </span>
                        ) : variance < 0 ? (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA] tabular-nums">
                            <AlertCircle className="w-3 h-3 mr-1 text-[#B91C1C]" />
                            Kurang: {formatRupiah(variance)}
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] tabular-nums">
                            <AlertTriangle className="w-3 h-3 mr-1 text-[#B45309]" />
                            Lebih: +{formatRupiah(variance)}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-center">
                        {renderStatusBadge(s.status)}
                      </td>
                      <td className="px-5 py-4 text-right">
                        {renderActionButtons(s)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {pagination.total_pages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-[#E5E7EB] text-xs text-[#71717A]">
            <span>
              Halaman {pagination.page} dari {pagination.total_pages} ({pagination.total} shift)
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Sebelumnya
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= pagination.total_pages}
                onClick={() => setPage((p) => Math.min(pagination.total_pages, p + 1))}
              >
                Berikutnya
              </Button>
            </div>
          </div>
        )}
      </div>

      {showDetailModal && selectedShift && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 border border-[#E5E7EB] animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center pb-4 border-b border-[#E5E7EB]">
              <h3 className="text-lg font-bold text-[#18181B] flex items-center gap-2">
                <Coins className="w-5 h-5 text-[#15803D]" />
                Rincian Shift Kasir
              </h3>
              <button
                onClick={() => setShowDetailModal(false)}
                className="text-[#71717A] hover:text-[#18181B] p-1 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="py-4 space-y-3 text-sm">
              <div className="flex justify-between py-1 border-b border-[#E5E7EB]">
                <span className="text-[#71717A]">Kasir:</span>
                <span className="font-semibold text-[#18181B]">{selectedShift.cashier_name}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#E5E7EB]">
                <span className="text-[#71717A]">Cabang Outlet:</span>
                <span className="font-semibold text-[#18181B]">{selectedShift.store_name}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#E5E7EB]">
                <span className="text-[#71717A]">Modal Kas Awal:</span>
                <span className="font-medium tabular-nums">{formatRupiah(selectedShift.start_cash)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#E5E7EB]">
                <span className="text-[#71717A]">Kas Menurut Sistem:</span>
                <span className="font-semibold text-[#18181B] tabular-nums">{formatRupiah(selectedShift.expected_cash)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#E5E7EB]">
                <span className="text-[#71717A]">Uang Fisik Laci:</span>
                <span className="font-bold text-[#15803D] tabular-nums">{formatRupiah(selectedShift.actual_cash)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#E5E7EB]">
                <span className="text-[#71717A]">Selisih Kas:</span>
                <span className="font-bold tabular-nums">
                  {selectedShift.variance === 0
                    ? 'Rp 0 (Pas)'
                    : formatRupiah(selectedShift.variance)}
                </span>
              </div>

              <div className="pt-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#71717A] mb-2 tabular-nums">
                  Daftar Transaksi Kasir ({selectedShift.orders?.length || 0} pesanan):
                </div>
                <div className="max-h-40 overflow-y-auto space-y-1.5 border border-[#E5E7EB] rounded-xl p-2 bg-[#F9FAFB]">
                  {selectedShift.orders && selectedShift.orders.length > 0 ? (
                    selectedShift.orders.map((o: any) => (
                      <div key={o.id} className="flex justify-between items-center text-xs">
                        <span className="font-mono text-[#18181B] tabular-nums">{o.invoice_number}</span>
                        <span className="text-[#71717A]">{o.payment_method}</span>
                        <span className="font-medium tabular-nums">{formatRupiah(o.total_amount)}</span>
                      </div>
                    ))
                  ) : (
                    <div className="text-center text-xs text-[#71717A] py-2">
                      Belum ada transaksi pada shift ini.
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-[#E5E7EB] flex justify-end">
              <button
                onClick={() => setShowDetailModal(false)}
                className="px-4 py-2 bg-[#F4F4F5] hover:bg-[#E5E7EB] text-[#18181B] rounded-xl text-sm font-medium"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {showReconcileModal && selectedShift && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 border border-[#E5E7EB] animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center pb-4 border-b border-[#E5E7EB]">
              <h3 className="text-lg font-bold text-[#18181B]">Input Setoran Kas Fisik</h3>
              <button
                onClick={() => setShowReconcileModal(false)}
                className="text-[#71717A] hover:text-[#18181B] p-1 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleReconcileSubmit} className="space-y-4 py-4">
              {reconcileError && (
                <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-xs text-[#B91C1C] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  {reconcileError}
                </div>
              )}
              {reconcileSuccess && (
                <div className="p-3 bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl text-xs text-[#15803D] flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 flex-shrink-0" />
                  {reconcileSuccess}
                </div>
              )}

              <div className="bg-[#F9FAFB] border border-[#E5E7EB] p-3 rounded-xl text-xs text-[#71717A] space-y-1">
                <div>Kasir: <strong className="text-[#18181B]">{selectedShift.cashier_name}</strong></div>
                <div>Modal Kas Awal: <strong className="text-[#18181B] tabular-nums">{formatRupiah(selectedShift.start_cash)}</strong></div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#18181B] uppercase tracking-wider mb-1">
                  Uang Fisik Aktual di Laci (Rp)
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  placeholder="Misal: 500000"
                  value={reconcileCash}
                  onChange={(e) => setReconcileCash(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E5E7EB] rounded-xl text-[#18181B] focus:outline-none focus:ring-2 focus:ring-[#18181B] text-base tabular-nums"
                />
                <p className="text-[11px] text-[#71717A] mt-1">
                  Sistem akan otomatis menghitung selisih kas.
                </p>
              </div>

              <div className="pt-4 border-t border-[#E5E7EB] flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowReconcileModal(false)}
                  disabled={reconciling}
                  className="px-4 py-2 bg-[#F4F4F5] hover:bg-[#E5E7EB] text-[#18181B] rounded-xl text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Batal
                </button>
                <LoadingButton
                  type="submit"
                  loading={reconciling}
                  className="px-4 py-2 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl text-sm font-medium"
                >
                  Simpan & Tutup Shift
                </LoadingButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {showVoidModal && selectedShift && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 border border-[#E5E7EB] animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center pb-4 border-b border-[#E5E7EB]">
              <h3 className="text-lg font-bold text-[#18181B] flex items-center gap-2">
                <Trash2 className="w-5 h-5 text-[#B91C1C]" />
                Void Shift Kosong
              </h3>
              <button
                type="button"
                onClick={() => setShowVoidModal(false)}
                className="text-[#71717A] hover:text-[#18181B] p-1 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleVoidSubmit} className="space-y-4 py-4">
              {voidError && (
                <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-xs text-[#B91C1C] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  {voidError}
                </div>
              )}
              {voidSuccess && (
                <div className="p-3 bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl text-xs text-[#15803D] flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 flex-shrink-0" />
                  {voidSuccess}
                </div>
              )}

              <div className="bg-[#F9FAFB] border border-[#E5E7EB] p-3 rounded-xl text-xs text-[#71717A] space-y-1">
                <div>Kasir: <strong className="text-[#18181B]">{selectedShift.cashier_name}</strong></div>
                <div>Cabang: <strong className="text-[#18181B]">{selectedShift.store_name}</strong></div>
                <div>Total Pesanan: <strong className="text-[#18181B] tabular-nums">{selectedShift.total_orders}</strong></div>
              </div>

              <div>
                <div className="block text-xs font-semibold text-[#18181B] uppercase tracking-wider mb-2">
                  Pilih Alasan Cepat
                </div>
                <div className="flex flex-wrap gap-2">
                  {VOID_QUICK_REASONS.map((chip) => {
                    const active = voidReason === chip;
                    return (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => {
                          setVoidReason(chip);
                          setVoidError('');
                        }}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                          active
                            ? 'bg-[#18181B] text-white border-[#18181B]'
                            : 'bg-[#F4F4F5] text-[#18181B] border-[#E5E7EB] hover:bg-[#E5E7EB]'
                        }`}
                      >
                        {chip}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#18181B] uppercase tracking-wider mb-1">
                  Alasan Void
                </label>
                <input
                  type="text"
                  required
                  placeholder="Masukkan alasan void shift..."
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E5E7EB] rounded-xl text-sm text-[#18181B] focus:outline-none focus:ring-2 focus:ring-[#18181B]"
                />
              </div>

              <div className="pt-4 border-t border-[#E5E7EB] flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowVoidModal(false)}
                  disabled={voiding}
                  className="px-4 py-2 bg-[#F4F4F5] hover:bg-[#E5E7EB] text-[#18181B] rounded-xl text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Batal
                </button>
                <LoadingButton
                  type="submit"
                  loading={voiding}
                  className="px-4 py-2 bg-[#B91C1C] hover:bg-[#991B1B] text-white rounded-xl text-sm font-medium"
                >
                  Void Shift
                </LoadingButton>
              </div>
            </form>
          </div>
        </div>
      )}

      <Dialog open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Filter Shift</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-[#71717A]">Status</label>
              <Select
                value={statusFilter || 'ALL'}
                onValueChange={(val) => setStatusFilter(val === 'ALL' ? '' : val)}
              >
                <SelectTrigger aria-label="Filter status shift">
                  <SelectValue placeholder="Semua Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Semua Status</SelectItem>
                  <SelectItem value="OPEN">Shift Aktif (OPEN)</SelectItem>
                  <SelectItem value="CLOSED">Shift Ditutup (CLOSED)</SelectItem>
                  <SelectItem value="VOIDED">Shift Dibatalkan (VOIDED)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-[#71717A]">Cabang</label>
              <Select
                value={selectedStore || 'ALL'}
                onValueChange={(val) => setSelectedStore(val === 'ALL' ? '' : val)}
              >
                <SelectTrigger aria-label="Filter cabang">
                  <SelectValue placeholder="Semua Cabang" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Semua Cabang</SelectItem>
                  {stores.map((st) => (
                    <SelectItem key={st.id} value={st.id}>
                      {st.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase text-[#71717A]">Dari Tanggal</label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full text-sm border border-[#E5E7EB] rounded-xl px-3 py-2 text-[#18181B]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase text-[#71717A]">Sampai Tanggal</label>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full text-sm border border-[#E5E7EB] rounded-xl px-3 py-2 text-[#18181B]"
                />
              </div>
            </div>
          </div>
          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setStatusFilter('');
                setSelectedStore('');
                setFromDate('');
                setToDate('');
                setMobileFiltersOpen(false);
              }}
            >
              Reset
            </Button>
            <Button
              type="button"
              onClick={() => setMobileFiltersOpen(false)}
              className="bg-[#18181B] text-white hover:bg-[#27272A]"
            >
              Terapkan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
