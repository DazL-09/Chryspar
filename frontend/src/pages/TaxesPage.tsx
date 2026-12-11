import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ColumnDef } from '@tanstack/react-table';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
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
import { AlertCircle, CheckCircle, ChevronRight, Pencil, Plus, Trash2, X } from 'lucide-react';

interface StoreTaxItem {
  id: string;
  store_id: string;
  store_name: string;
  name: string;
  rate_bps: number;
  tax_mode: 'EXCLUSIVE' | 'INCLUSIVE';
  is_active: boolean;
  created_at: string;
}

interface StoreOption {
  id: string;
  name: string;
}

function formatRate(bps: number): string {
  return `${(Number(bps || 0) / 100).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')}%`;
}

export const TaxesPage: React.FC = () => {
  const { user, company, store } = useAuth();
  const isOwner = user?.role === 'OWNER';
  const queryClient = useQueryClient();

  const [selectedStoreId, setSelectedStoreId] = useState<string>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTax, setEditingTax] = useState<StoreTaxItem | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [form, setForm] = useState({
    name: '',
    store_id: store?.id || '',
    ratePct: '11',
    taxMode: 'EXCLUSIVE' as 'EXCLUSIVE' | 'INCLUSIVE',
    isActive: true,
  });

  const storesQuery = useQuery({
    queryKey: ['stores', company?.id ?? null],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: StoreOption[] }>('/stores');
      return res.data?.data ?? [];
    },
  });

  const taxesQuery = useQuery({
    queryKey: ['taxes', company?.id ?? null, selectedStoreId],
    queryFn: async () => {
      const params = selectedStoreId !== 'ALL' ? { store_id: selectedStoreId } : undefined;
      const res = await api.get<{ success: boolean; data: StoreTaxItem[] }>('/taxes', { params });
      if (!res.data?.success) {
        throw new Error('Gagal memuat daftar pajak');
      }
      return res.data.data;
    },
  });

  const stores = storesQuery.data ?? [];
  const taxes = taxesQuery.data ?? [];

  const saveMutation = useMutation({
    mutationFn: async (payload: {
      id?: string;
      name: string;
      store_id: string;
      rate_bps: number;
      tax_mode: 'EXCLUSIVE' | 'INCLUSIVE';
      is_active: boolean;
    }) => {
      if (payload.id) {
        const res = await api.patch(`/taxes/${payload.id}`, {
          name: payload.name,
          rate_bps: payload.rate_bps,
          tax_mode: payload.tax_mode,
          is_active: payload.is_active,
        });
        if (!res.data?.success) throw new Error(res.data?.message || 'Gagal memperbarui pajak.');
        return 'edit';
      }
      const res = await api.post('/taxes', {
        name: payload.name,
        store_id: payload.store_id,
        rate_bps: payload.rate_bps,
        tax_mode: payload.tax_mode,
        is_active: payload.is_active,
      });
      if (!res.data?.success) throw new Error(res.data?.message || 'Gagal menambahkan pajak.');
      return 'add';
    },
    onSuccess: async (mode) => {
      setMessage({
        type: 'success',
        text: mode === 'edit' ? 'Pajak berhasil diperbarui.' : 'Pajak baru berhasil ditambahkan.',
      });
      setModalOpen(false);
      setEditingTax(null);
      await queryClient.invalidateQueries({ queryKey: ['taxes', company?.id ?? null] });
    },
    onError: (err: any) => {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || err.message || 'Gagal menyimpan pajak.',
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.delete(`/taxes/${id}`);
      if (!res.data?.success) throw new Error(res.data?.message || 'Gagal menghapus pajak.');
    },
    onSuccess: async () => {
      setMessage({ type: 'success', text: 'Pajak berhasil dihapus.' });
      await queryClient.invalidateQueries({ queryKey: ['taxes', company?.id ?? null] });
    },
    onError: (err: any) => {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || err.message || 'Gagal menghapus pajak.',
      });
    },
  });

  const openCreateModal = () => {
    setEditingTax(null);
    setForm({
      name: '',
      store_id: selectedStoreId !== 'ALL' ? selectedStoreId : (store?.id || stores[0]?.id || ''),
      ratePct: '11',
      taxMode: 'EXCLUSIVE',
      isActive: true,
    });
    setModalOpen(true);
  };

  const openEditModal = (tax: StoreTaxItem) => {
    setEditingTax(tax);
    const pct = Number(tax.rate_bps || 0) / 100;
    setForm({
      name: tax.name,
      store_id: tax.store_id,
      ratePct: Number.isInteger(pct) ? String(pct) : pct.toFixed(2).replace(/0+$/, '').replace(/\.$/, ''),
      taxMode: tax.tax_mode,
      isActive: tax.is_active,
    });
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || saveMutation.isPending) return;
    const pct = Math.min(100, Math.max(0, Number(form.ratePct) || 0));
    saveMutation.mutate({
      id: editingTax?.id,
      name: form.name.trim(),
      store_id: form.store_id || store?.id || stores[0]?.id || '',
      rate_bps: Math.round(pct * 100),
      tax_mode: form.taxMode,
      is_active: form.isActive,
    });
  };

  const columns = useMemo<ColumnDef<StoreTaxItem>[]>(
    () => [
      {
        accessorKey: 'name',
        header: 'Nama Pajak / Biaya',
        cell: ({ row }) => <span className="font-semibold text-[#18181B]">{row.original.name}</span>,
      },
      {
        accessorKey: 'store_name',
        header: 'Cabang',
        cell: ({ row }) => <span className="text-sm text-[#52525B]">{row.original.store_name}</span>,
      },
      {
        accessorKey: 'rate_bps',
        header: 'Tarif',
        cell: ({ row }) => (
          <span className="font-mono font-semibold text-[#18181B] tabular-nums">
            {formatRate(row.original.rate_bps)}
          </span>
        ),
      },
      {
        accessorKey: 'tax_mode',
        header: 'Mode',
        cell: ({ row }) => (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]">
            {row.original.tax_mode === 'INCLUSIVE' ? 'Inklusif' : 'Eksklusif'}
          </span>
        ),
      },
      {
        accessorKey: 'is_active',
        header: 'Status',
        cell: ({ row }) => (
          <span
            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
              row.original.is_active
                ? 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                : 'bg-[#F4F4F5] text-[#71717A] border-[#E5E7EB]'
            }`}
          >
            {row.original.is_active ? 'Aktif' : 'Nonaktif'}
          </span>
        ),
      },
      ...(isOwner
        ? [
            {
              id: 'actions',
              header: () => <span className="sr-only">Aksi</span>,
              cell: ({ row }: { row: { original: StoreTaxItem } }) => (
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditModal(row.original)}
                    className="p-1.5 text-[#71717A] hover:text-[#18181B] hover:bg-[#F4F4F5] rounded-lg"
                    title="Edit Pajak"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteMutation.mutate(row.original.id)}
                    disabled={deleteMutation.isPending}
                    className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg"
                    title="Hapus Pajak"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ),
            } satisfies ColumnDef<StoreTaxItem>,
          ]
        : []),
    ],
    [isOwner, deleteMutation.isPending]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="space-y-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-[#71717A]">
            <span>Pengaturan</span>
            <ChevronRight className="w-3.5 h-3.5" />
            <span className="font-medium text-[#18181B]">Pajak &amp; Biaya</span>
          </nav>
          <h1 className="text-2xl font-bold text-[#18181B] tracking-tight">Pajak &amp; Biaya Layanan</h1>
          <p className="text-sm text-[#71717A]">
            Tambah tarif pajak atau biaya layanan (mis. PPN, PB1, Service Charge) per cabang.
          </p>
        </div>

        {isOwner && (
          <Button
            type="button"
            onClick={openCreateModal}
            className="bg-[#18181B] hover:bg-[#27272A] text-white font-semibold"
          >
            <Plus className="w-4 h-4" />
            Tambah Pajak
          </Button>
        )}
      </div>

      {message && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between text-sm ${
            message.type === 'success'
              ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
          }`}
        >
          <div className="flex items-center gap-2">
            {message.type === 'success' ? (
              <CheckCircle className="w-5 h-5 text-[#15803D]" />
            ) : (
              <AlertCircle className="w-5 h-5 text-[#B91C1C]" />
            )}
            <span>{message.text}</span>
          </div>
          <button onClick={() => setMessage(null)} className="text-[#71717A] hover:text-[#18181B]">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <DataTable
        columns={columns}
        data={taxes}
        loading={taxesQuery.isLoading}
        skeletonRows={4}
        getRowId={(t) => t.id}
        toolbar={
          isOwner && stores.length > 1 ? (
            <div className="w-48">
              <Select value={selectedStoreId} onValueChange={setSelectedStoreId}>
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="Semua Cabang" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Semua Cabang</SelectItem>
                  {stores.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : undefined
        }
        emptyState={<p className="text-sm text-[#71717A]">Belum ada pajak atau biaya tambahan yang dikonfigurasi.</p>}
        renderMobileCard={(t) => (
          <div className="bg-white rounded-xl border border-[#E5E7EB] p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-sm text-[#18181B]">{t.name}</p>
                <p className="text-xs text-[#71717A]">{t.store_name}</p>
              </div>
              <span className="font-mono font-bold text-sm text-[#18181B] tabular-nums">
                {formatRate(t.rate_bps)}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1">
              <div className="flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]">
                  {t.tax_mode === 'INCLUSIVE' ? 'Inklusif' : 'Eksklusif'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                    t.is_active
                      ? 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                      : 'bg-[#F4F4F5] text-[#71717A] border-[#E5E7EB]'
                  }`}
                >
                  {t.is_active ? 'Aktif' : 'Nonaktif'}
                </span>
              </div>
              {isOwner && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEditModal(t)}
                    className="p-1.5 text-[#71717A] hover:text-[#18181B] rounded-lg border border-[#E5E7EB]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteMutation.mutate(t.id)}
                    className="p-1.5 text-[#B91C1C] rounded-lg border border-[#FECACA]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      />

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingTax ? 'Edit Pajak / Biaya' : 'Tambah Pajak / Biaya'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase text-[#18181B]">Nama Pajak *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Contoh: PPN, PB1, Service Charge"
                className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]"
              />
            </div>

            {!editingTax && (
              <div>
                <label className="block text-xs font-semibold uppercase text-[#18181B]">Cabang *</label>
                <Select
                  value={form.store_id}
                  onValueChange={(val) => setForm({ ...form, store_id: val })}
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Pilih Cabang" />
                  </SelectTrigger>
                  <SelectContent>
                    {stores.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold uppercase text-[#18181B]">Tarif (%) *</label>
                <input
                  type="number"
                  required
                  min={0}
                  max={100}
                  step="0.01"
                  value={form.ratePct}
                  onChange={(e) => setForm({ ...form, ratePct: e.target.value })}
                  className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-[#18181B]">Mode Hitung</label>
                <Select
                  value={form.taxMode}
                  onValueChange={(val) => setForm({ ...form, taxMode: val as 'EXCLUSIVE' | 'INCLUSIVE' })}
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="EXCLUSIVE">Eksklusif (+ Harga)</SelectItem>
                    <SelectItem value="INCLUSIVE">Inklusif (Termasuk)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                id="tax_active"
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                className="w-4 h-4 rounded border-[#E5E7EB]"
              />
              <label htmlFor="tax_active" className="text-sm text-[#18181B]">
                Aktif diterapkan saat transaksi POS
              </label>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)} disabled={saveMutation.isPending}>
                Batal
              </Button>
              <LoadingButton
                type="submit"
                loading={saveMutation.isPending}
                className="bg-[#18181B] hover:bg-[#27272A] text-white font-semibold"
              >
                Simpan
              </LoadingButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};
