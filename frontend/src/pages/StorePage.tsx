import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingButton } from '@/components/ui/loading-button';
import { Store, Plus, CheckCircle, AlertCircle, X, MapPin, Phone, QrCode } from 'lucide-react';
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
  const { company } = useAuth();
  const queryClient = useQueryClient();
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

  const createStoreMutation = useMutation({
    mutationFn: async (payload: { name: string; address: string; phone: string }) => {
      const res = await api.post('/stores', payload);
      if (!res.data?.success) {
        throw new Error(res.data?.message || 'Gagal menambahkan toko.');
      }
      return res.data;
    },
    onSuccess: async () => {
      setMessage({ type: 'success', text: 'Gerai / Cabang baru berhasil ditambahkan.' });
      setForm({ name: '', address: '', phone: '' });
      await queryClient.invalidateQueries({ queryKey: ['stores', company?.id ?? null] });
    },
    onError: (err: any) => {
      setMessage({ type: 'error', text: err.response?.data?.message || err.message || 'Gagal menambahkan toko.' });
    },
  });

  const creating = createStoreMutation.isPending;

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

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || creating) return;
    createStoreMutation.mutate(form);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#18181B] tracking-tight">Gerai & Cabang Toko</h1>
        <p className="text-sm text-[#71717A]">Kelola gerai fisik usaha Anda di bawah satu tenant perusahaan.</p>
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
            {message.type === 'success' ? <CheckCircle className="w-5 h-5 text-[#15803D]" /> : <AlertCircle className="w-5 h-5 text-[#B91C1C]" />}
            <span>{message.text}</span>
          </div>
          <button onClick={() => setMessage(null)} className="text-[#71717A] hover:text-[#18181B]">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-5 rounded-xl border border-[#E5E7EB] h-fit">
          <h2 className="text-base font-bold text-[#18181B] mb-3 flex items-center">
            <Plus className="w-4 h-4 mr-1.5 text-[#15803D]" /> Tambah Cabang Toko
          </h2>
          <form onSubmit={handleCreate} className="space-y-3">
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
              <label className="block text-xs font-semibold uppercase text-[#18181B]">No. Telepon</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="08123456789"
                className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]"
              />
            </div>
            <LoadingButton
              type="submit"
              loading={creating}
              className="w-full py-2.5 px-4 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl text-sm font-semibold transition-colors"
            >
              Simpan Cabang
            </LoadingButton>
          </form>
        </div>

        <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {loading ? (
            Array.from({ length: 4 }).map((_, idx) => (
              <Skeleton key={idx} className="h-44 rounded-xl" />
            ))
          ) : (
            stores.map((s) => (
              <div key={s.id} className="bg-white p-5 rounded-xl border border-[#E5E7EB] relative">
                {s.is_default && (
                  <span className="absolute top-4 right-4 px-2.5 py-0.5 text-[10px] font-bold rounded-full bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]">
                    GERAI UTAMA
                  </span>
                )}
                <div className="flex items-center space-x-2 text-[#18181B] font-bold text-base mb-2">
                  <Store className="w-5 h-5 text-[#15803D]" />
                  <span>{s.name}</span>
                </div>
                {s.address && (
                  <div className="flex items-start text-xs text-[#71717A] mb-1">
                    <MapPin className="w-3.5 h-3.5 mr-1 mt-0.5 flex-shrink-0 text-[#71717A]" />
                    <span>{s.address}</span>
                  </div>
                )}
                {s.phone && (
                  <div className="flex items-center text-xs text-[#71717A] mb-2 tabular-nums">
                    <Phone className="w-3.5 h-3.5 mr-1 flex-shrink-0 text-[#71717A]" />
                    <span>{s.phone}</span>
                  </div>
                )}
                <div className="mt-4 pt-3 border-t border-[#E5E7EB] flex items-center justify-between text-xs text-[#71717A]">
                  <span className="tabular-nums">{s.staff_count} kasir bertugas</span>
                  <span className="text-[11px] text-[#71717A] tabular-nums">
                    Dibuat: {new Date(s.created_at).toLocaleDateString('id-ID')}
                  </span>
                </div>
                <LoadingButton
                  type="button"
                  onClick={() => handleGeneratePairingCode(s)}
                  loading={pairingLoadingId === s.id}
                  disabled={pairingLoadingId !== null}
                  className="mt-3 w-full inline-flex items-center justify-center px-3 py-2 bg-[#F0FDF4] hover:bg-[#DCFCE7] text-[#15803D] border border-[#BBF7D0] rounded-xl text-xs font-semibold transition-colors"
                >
                  <QrCode className="w-4 h-4 mr-1.5" />
                  {pairingLoadingId === s.id ? 'Membuat Kode...' : 'Buat Kode Pairing Kasir'}
                </LoadingButton>
              </div>
            ))
          )}
        </div>
      </div>

      <PairingCodeModal data={pairingModal} onClose={() => setPairingModal(null)} />
    </div>
  );
};
