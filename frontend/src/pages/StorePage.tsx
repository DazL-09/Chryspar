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
  QrCode,
  Pencil,
  ChevronRight,
} from 'lucide-react';
import { PairingCodeModal, PairingCodeData } from '../components/PairingCodeModal';

interface StoreItem {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  is_default: boolean;
  staff_count: string;
  created_at: string;
}

export const StorePage: React.FC = () => {
  const { company, refreshProfile } = useAuth();
  const queryClient = useQueryClient();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingStore, setEditingStore] = useState<StoreItem | null>(null);
  const [form, setForm] = useState({ name: '', address: '', phone: '' });
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [pairingModal, setPairingModal] = useState<PairingCodeData | null>(null);
  const [pairingLoadingId, setPairingLoadingId] = useState<string | null>(null);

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
    mutationFn: async (payload: { id?: string; name: string; address: string; phone: string }) => {
      if (payload.id) {
        const res = await api.patch(`/stores/${payload.id}`, {
          name: payload.name,
          address: payload.address,
          phone: payload.phone,
        });
        if (!res.data?.success) {
          throw new Error(res.data?.message || 'Gagal memperbarui cabang.');
        }
        return { mode: 'edit' as const };
      }

      const res = await api.post('/stores', {
        name: payload.name,
        address: payload.address,
        phone: payload.phone,
      });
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
      setForm({ name: '', address: '', phone: '' });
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
    setForm({ name: '', address: '', phone: '' });
    setModalOpen(true);
  };

  const openEditModal = (store: StoreItem) => {
    setEditingStore(store);
    setForm({
      name: store.name,
      address: store.address || '',
      phone: store.phone || '',
    });
    setModalOpen(true);
  };

  const handleGeneratePairingCode = async (store: StoreItem) => {
    try {
      setPairingLoadingId(store.id);
      const res = await api.post('/devices/pairing-codes', { store_id: store.id });
      if (res.data.success) {
        setPairingModal({
          storeName: store.name,
          code: res.data.data.code,
          expires_at: res.data.data.expires_at,
          qr_payload: res.data.data.qr_payload,
        });
      }
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Gagal membuat kode pairing kasir.',
      });
    } finally {
      setPairingLoadingId(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || saving) return;
    saveStoreMutation.mutate({
      id: editingStore?.id,
      name: form.name.trim(),
      address: form.address.trim(),
      phone: form.phone.trim(),
    });
  };

  return (
    <div className="space-y-6">
      {/* Breadcrumb + Header */}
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

      {/* Full-Width Store Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {loading ? (
          Array.from({ length: 3 }).map((_, idx) => <Skeleton key={idx} className="h-52 rounded-xl" />)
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
                </div>
              </div>

              <div className="space-y-3">
                <div className="pt-3 border-t border-[#E5E7EB] flex items-center justify-between text-xs text-[#71717A]">
                  <span className="tabular-nums">{s.staff_count} kasir bertugas</span>
                  <span className="text-[11px] tabular-nums">
                    Dibuat: {new Date(s.created_at).toLocaleDateString('id-ID')}
                  </span>
                </div>
                <LoadingButton
                  type="button"
                  onClick={() => handleGeneratePairingCode(s)}
                  loading={pairingLoadingId === s.id}
                  disabled={pairingLoadingId !== null}
                  className="w-full inline-flex items-center justify-center px-3 py-2 bg-[#F0FDF4] hover:bg-[#DCFCE7] text-[#15803D] border border-[#BBF7D0] rounded-xl text-xs font-semibold transition-colors"
                >
                  <QrCode className="w-4 h-4 mr-1.5" />
                  {pairingLoadingId === s.id ? 'Membuat Kode...' : 'Buat Kode Pairing Kasir'}
                </LoadingButton>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Add / Edit Store Modal */}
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

      <PairingCodeModal data={pairingModal} onClose={() => setPairingModal(null)} />
    </div>
  );
};
