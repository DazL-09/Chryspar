import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { LoadingButton } from '@/components/ui/loading-button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Store,
  Plus,
  CheckCircle,
  AlertCircle,
  X,
  MapPin,
  Phone,
  Pencil,
  ChevronRight,
  QrCode,
} from 'lucide-react';
import { PairingCodeModal, PairingStoreTarget } from '../components/PairingCodeModal';
import { DEFAULT_CURRENCY_CODE, SUPPORTED_CURRENCIES } from '@/lib/utils';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface StoreItem {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  tax_rate_bps: number;
  tax_mode: 'EXCLUSIVE' | 'INCLUSIVE';
  currency_code?: string | null;
  is_default: boolean;
  staff_count: string;
  created_at: string;
}

export const StorePage: React.FC = () => {
  const { user, company, refreshProfile } = useAuth();
  const isOwner = user?.role === 'OWNER';
  const queryClient = useQueryClient();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingStore, setEditingStore] = useState<StoreItem | null>(null);
  const [pairingStore, setPairingStore] = useState<PairingStoreTarget | null>(null);
  const [form, setForm] = useState({
    name: '',
    address: '',
    phone: '',
    taxRatePct: '0',
    taxMode: 'EXCLUSIVE' as 'EXCLUSIVE' | 'INCLUSIVE',
    currencyCode: DEFAULT_CURRENCY_CODE,
  });
  const [confirmCurrencyOpen, setConfirmCurrencyOpen] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const storesQuery = useQuery({
    queryKey: ['stores', company?.id ?? null],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: StoreItem[] }>('/stores');
      if (!res.data?.success) {
        throw new Error('Gagal memuat daftar gerai');
      }
      return res.data.data;
    },
  });

  const stores = storesQuery.data ?? [];
  const loading = storesQuery.isLoading;

  const saveStoreMutation = useMutation({
    mutationFn: async (payload: {
      id?: string;
      name: string;
      address: string;
      phone: string;
      tax_rate_bps: number;
      tax_mode: 'EXCLUSIVE' | 'INCLUSIVE';
      currency_code: string;
    }) => {
      const body: Record<string, any> = {
        name: payload.name,
        address: payload.address,
        phone: payload.phone,
      };
      if (isOwner) {
        body.tax_rate_bps = payload.tax_rate_bps;
        body.tax_mode = payload.tax_mode;
        body.currency_code = payload.currency_code;
      }
      if (payload.id) {
        const res = await api.patch(`/stores/${payload.id}`, body);
        if (!res.data?.success) {
          throw new Error(res.data?.message || 'Gagal memperbarui cabang.');
        }
        return { mode: 'edit' as const };
      }

      const res = await api.post('/stores', body);
      if (!res.data?.success) {
        throw new Error(res.data?.message || 'Gagal menambahkan cabang.');
      }
      return { mode: 'add' as const };
    },
    onSuccess: async (result) => {
      setMessage({
        type: 'success',
        text:
          result.mode === 'edit'
            ? 'Data cabang toko berhasil diperbarui.'
            : 'Cabang toko baru berhasil ditambahkan.',
      });
      setModalOpen(false);
      setEditingStore(null);
      setForm({ name: '', address: '', phone: '', taxRatePct: '0', taxMode: 'EXCLUSIVE', currencyCode: DEFAULT_CURRENCY_CODE });
      await queryClient.invalidateQueries({ queryKey: ['stores', company?.id ?? null] });
      await refreshProfile();
    },
    onError: (err: any) => {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || err.message || 'Gagal menyimpan data cabang.',
      });
    },
  });

  const saving = saveStoreMutation.isPending;

  const openCreateModal = () => {
    setEditingStore(null);
    setForm({ name: '', address: '', phone: '', taxRatePct: '0', taxMode: 'EXCLUSIVE', currencyCode: DEFAULT_CURRENCY_CODE });
    setModalOpen(true);
  };

  const openEditModal = (store: StoreItem) => {
    setEditingStore(store);
    const pct = Number(store.tax_rate_bps || 0) / 100;
    setForm({
      name: store.name,
      address: store.address || '',
      phone: store.phone || '',
      taxRatePct: Number.isInteger(pct) ? String(pct) : pct.toFixed(2).replace(/0+$/, '').replace(/\.$/, ''),
      taxMode: store.tax_mode || 'EXCLUSIVE',
      currencyCode: store.currency_code || DEFAULT_CURRENCY_CODE,
    });
    setModalOpen(true);
  };

  const doSubmit = () => {
    const parsedPct = Math.min(100, Math.max(0, Number(form.taxRatePct) || 0));
    saveStoreMutation.mutate({
      id: editingStore?.id,
      name: form.name.trim(),
      address: form.address.trim(),
      phone: form.phone.trim(),
      tax_rate_bps: Math.round(parsedPct * 100),
      tax_mode: form.taxMode,
      currency_code: form.currencyCode,
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || saving) return;
    if (editingStore && form.currencyCode !== (editingStore.currency_code || DEFAULT_CURRENCY_CODE)) {
      setConfirmCurrencyOpen(true);
      return;
    }
    doSubmit();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="space-y-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-[#71717A]">
            <span>Pengaturan</span>
            <ChevronRight className="w-3.5 h-3.5" />
            <span className="font-medium text-[#18181B]">Gerai &amp; Cabang</span>
          </nav>
          <h1 className="text-2xl font-bold text-[#18181B] tracking-tight">Gerai &amp; Cabang Toko</h1>
          <p className="text-sm text-[#71717A]">Kelola semua lokasi atau cabang toko milik Anda.</p>
        </div>

        <Button
          type="button"
          onClick={openCreateModal}
          className="bg-[#18181B] hover:bg-[#27272A] text-white font-semibold"
        >
          <Plus className="w-4 h-4" />
          Tambah Cabang
        </Button>
      </div>

      {message && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between text-sm ${
            message.type === 'success'
              ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
          }`}
        >
          <div className="flex items-center space-x-2">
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

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {loading ? (
          Array.from({ length: 3 }).map((_, idx) => <Skeleton key={idx} className="h-52 rounded-xl" />)
        ) : storesQuery.isError ? (
          <div className="col-span-full bg-white p-10 rounded-xl border border-[#FECACA] text-center space-y-2">
            <AlertCircle className="w-7 h-7 text-[#B91C1C] mx-auto" />
            <p className="text-sm font-semibold text-[#18181B]">Gagal memuat daftar gerai.</p>
            <p className="text-xs text-[#71717A]">
              {(storesQuery.error as Error)?.message || 'Terjadi kesalahan saat mengambil data cabang.'}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => storesQuery.refetch()}>
              Coba Lagi
            </Button>
          </div>
        ) : stores.length === 0 ? (
          <div className="col-span-full bg-white p-10 rounded-xl border border-[#E5E7EB] text-center space-y-2">
            <p className="text-sm font-medium text-[#18181B]">Belum ada cabang toko terdaftar.</p>
            <p className="text-xs text-[#71717A]">Klik tombol Tambah Cabang untuk membuat lokasi toko baru.</p>
          </div>
        ) : (
          stores.map((s) => (
            <div
              key={s.id}
              className="bg-white p-5 rounded-xl border border-[#E5E7EB] flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center space-x-2 text-[#18181B] font-bold text-base min-w-0">
                    <Store className="w-5 h-5 text-[#15803D] flex-shrink-0" />
                    <span className="truncate">{s.name}</span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {s.is_default && (
                      <span className="px-2.5 py-0.5 text-[10px] font-bold rounded-full bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]">
                        GERAI UTAMA
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditModal(s)}
                      title="Edit Cabang"
                      aria-label={`Edit ${s.name}`}
                      className="p-1.5 text-[#71717A] hover:text-[#18181B] hover:bg-[#F4F4F5] rounded-lg transition-colors"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 text-xs text-[#71717A]">
                  <div className="flex items-start gap-1.5">
                    <MapPin className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
                    <span className={s.address ? 'text-[#3F3F46]' : 'italic text-[#A1A1AA]'}>
                      {s.address || 'Alamat belum diatur'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 tabular-nums">
                    <Phone className="w-3.5 h-3.5 flex-shrink-0" />
                    <span className={s.phone ? 'text-[#3F3F46]' : 'italic text-[#A1A1AA]'}>
                      {s.phone || 'No. HP belum diatur'}
                    </span>
                  </div>
                  <div className="pt-1 flex flex-wrap gap-1.5">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#F4F4F5] text-[#3F3F46] border border-[#E5E7EB]">
                      {s.currency_code || DEFAULT_CURRENCY_CODE}
                    </span>
                    {Number(s.tax_rate_bps || 0) > 0 ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] tabular-nums">
                        PPN {(Number(s.tax_rate_bps) / 100).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')}% · {s.tax_mode === 'INCLUSIVE' ? 'Inklusif' : 'Eksklusif'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#F4F4F5] text-[#71717A] border border-[#E5E7EB]">
                        Tanpa PPN (0%)
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-[#E5E7EB] space-y-3">
                <div className="flex items-center justify-between text-xs text-[#71717A]">
                  <span className="tabular-nums">{s.staff_count} kasir bertugas</span>
                  <span className="text-[11px] tabular-nums">
                    Dibuat: {new Date(s.created_at).toLocaleDateString('id-ID')}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPairingStore({ id: s.id, name: s.name })}
                  className="w-full text-xs font-semibold"
                >
                  <QrCode className="w-3.5 h-3.5 mr-1.5" />
                  Pairing Link / Perangkat
                </Button>
              </div>
            </div>
          ))
        )}
      </div>

      <PairingCodeModal store={pairingStore} onClose={() => setPairingStore(null)} />

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingStore ? 'Edit Cabang Toko' : 'Tambah Cabang Toko'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase text-[#18181B]">Nama Toko *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Contoh: Cabang Dago, Cabang Sudirman"
                className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-[#18181B]">Alamat Fisik</label>
              <textarea
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Jl. Merdeka No. 10..."
                rows={2}
                className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-[#18181B]">No. HP / Telepon</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="08123456789"
                className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]"
              />
            </div>
            {isOwner && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#18181B]">Tarif PPN (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.01"
                    value={form.taxRatePct}
                    onChange={(e) => setForm({ ...form, taxRatePct: e.target.value })}
                    placeholder="0"
                    className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#18181B]">Mode Hitung PPN</label>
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
            )}
            {isOwner && (
              <div className="pt-1">
                <label className="block text-xs font-semibold uppercase text-[#18181B]">Mata Uang</label>
                <Select
                  value={form.currencyCode}
                  onValueChange={(val) => setForm({ ...form, currencyCode: val })}
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(SUPPORTED_CURRENCIES).map(([code, info]) => (
                      <SelectItem key={code} value={code}>
                        {info.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="mt-1 text-[11px] text-[#71717A]">
                  Harga &amp; nominal tersimpan tidak dikonversi saat mata uang diganti.
                </p>
              </div>
            )}
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
                Batal
              </Button>
              <LoadingButton
                type="submit"
                loading={saving}
                className="bg-[#18181B] hover:bg-[#27272A] text-white font-semibold"
              >
                {editingStore ? 'Simpan Perubahan' : 'Simpan Cabang'}
              </LoadingButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmCurrencyOpen} onOpenChange={setConfirmCurrencyOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Ganti Mata Uang Toko?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-[#3F3F46]">
            Harga dan nominal yang sudah tersimpan tidak dikonversi — hanya tampilannya yang berubah mengikuti mata uang baru.
            Tinjau ulang harga setelah mengganti.
          </p>
          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={() => setConfirmCurrencyOpen(false)} disabled={saving}>
              Batal
            </Button>
            <LoadingButton
              type="button"
              loading={saving}
              className="bg-[#18181B] hover:bg-[#27272A] text-white font-semibold"
              onClick={() => {
                setConfirmCurrencyOpen(false);
                doSubmit();
              }}
            >
              Ganti Mata Uang
            </LoadingButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
