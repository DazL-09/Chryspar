import React, { useState, useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { LoadingButton } from '@/components/ui/loading-button';
import { SortableHeader } from '@/components/ui/sortable-header';
import { useTableSort } from '@/hooks/useTableSort';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Users,
  UserPlus,
  KeyRound,
  Shield,
  Store,
  CheckCircle,
  AlertCircle,
  X,
  Edit2,
  Trash2,
  Unlock,
  QrCode,
  Loader2,
} from 'lucide-react';
import { PairingCodeModal, PairingCodeData } from '../components/PairingCodeModal';

interface StaffUser {
  id: string;
  name: string;
  email: string | null;
  role: 'OWNER' | 'MANAGER' | 'CASHIER';
  is_active: boolean;
  store_id: string | null;
  store_name: string | null;
  failed_attempts?: number;
  cooldown_count?: number;
  locked_until?: string | null;
  is_banned?: boolean;
  pin_updated_at?: string | null;
  created_at: string;
}

interface StoreItem {
  id: string;
  name: string;
}

export const StaffPage: React.FC = () => {
  const { user: currentUser, company } = useAuth();
  const queryClient = useQueryClient();

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [targetStaff, setTargetStaff] = useState<StaffUser | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StaffUser | null>(null);
  const [deleteConfirmName, setDeleteConfirmName] = useState('');
  const [unlockingId, setUnlockingId] = useState<string | null>(null);

  // Add Form
  const [form, setForm] = useState({
    name: '',
    role: 'CASHIER' as 'CASHIER' | 'MANAGER',
    pin: '',
    store_id: '',
    email: '',
    password: '',
  });

  // Edit Form
  const [editForm, setEditForm] = useState({
    name: '',
    store_id: '',
    pin: '',
    is_active: true,
  });

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [pairingStoreId, setPairingStoreId] = useState<string>('');
  const [pairingModal, setPairingModal] = useState<PairingCodeData | null>(null);
  const [pairingLoading, setPairingLoading] = useState(false);

  const staffQuery = useQuery({
    queryKey: ['staff', company?.id ?? null],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: StaffUser[] }>('/users');
      if (!res.data?.success) {
        throw new Error('Gagal memuat daftar staf');
      }
      return res.data.data;
    },
  });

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

  const staffList = staffQuery.data ?? [];
  const stores = storesQuery.data ?? [];
  const loading = staffQuery.isLoading;

  const {
    sortedItems: sortedStaff,
    toggleSort: toggleStaffSort,
    getDirection: getStaffSortDir,
  } = useTableSort(staffList, {
    name: (s) => s.name,
    role: (s) => s.role,
    store: (s) => s.store_name || '',
    status: (s) => (s.is_active ? 1 : 0),
  });

  useEffect(() => {
    if (stores.length > 0 && !pairingStoreId) {
      setPairingStoreId(stores[0].id);
    }
  }, [stores, pairingStoreId]);

  const invalidateStaff = () =>
    queryClient.invalidateQueries({ queryKey: ['staff', company?.id ?? null] });

  const createStaffMutation = useMutation({
    mutationFn: async (payload: {
      name: string;
      role: 'CASHIER' | 'MANAGER';
      store_id?: string;
      pin?: string;
      email?: string;
      password?: string;
    }) => {
      const res = await api.post('/users', payload);
      if (!res.data?.success) {
        throw new Error(res.data?.message || 'Gagal membuat staf kasir.');
      }
      return res.data;
    },
    onSuccess: async (data) => {
      setMessage({ type: 'success', text: data.message });
      setShowAddModal(false);
      await invalidateStaff();
    },
    onError: (err: any) => {
      setMessage({ type: 'error', text: err.response?.data?.message || err.message || 'Gagal membuat staf kasir.' });
    },
  });

  const updateStaffMutation = useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: any }) => {
      const res = await api.put(`/users/${id}`, payload);
      if (!res.data?.success) {
        throw new Error(res.data?.message || 'Gagal memperbarui staf.');
      }
      return res.data;
    },
    onSuccess: async () => {
      setMessage({ type: 'success', text: 'Data staf berhasil diperbarui.' });
      setShowEditModal(false);
      await invalidateStaff();
    },
    onError: (err: any) => {
      setMessage({ type: 'error', text: err.response?.data?.message || err.message || 'Gagal memperbarui staf.' });
    },
  });

  const deleteStaffMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.delete(`/users/${id}`);
      if (!res.data?.success) {
        throw new Error(res.data?.message || 'Gagal menghapus akun staf.');
      }
      return res.data;
    },
    onSuccess: async (data) => {
      setMessage({ type: 'success', text: data.message });
      setDeleteTarget(null);
      setDeleteConfirmName('');
      await invalidateStaff();
    },
    onError: (err: any) => {
      setMessage({ type: 'error', text: err.response?.data?.message || err.message || 'Gagal menghapus akun staf.' });
    },
  });

  const unlockStaffMutation = useMutation({
    mutationFn: async (staff: StaffUser) => {
      const res = await api.patch(`/users/${staff.id}`, { unlock: true });
      if (!res.data?.success) {
        throw new Error(res.data?.message || 'Gagal membuka kunci staf.');
      }
      return staff;
    },
    onSuccess: async (staff) => {
      setMessage({ type: 'success', text: `Kunci PIN staf "${staff.name}" berhasil dibuka.` });
      await invalidateStaff();
    },
    onError: (err: any) => {
      setMessage({ type: 'error', text: err.response?.data?.message || err.message || 'Gagal membuka kunci staf.' });
    },
    onSettled: () => {
      setUnlockingId(null);
    },
  });

  const creatingStaff = createStaffMutation.isPending;
  const updatingStaff = updateStaffMutation.isPending;
  const deletingStaff = deleteStaffMutation.isPending;

  const handleGeneratePairingCode = async () => {
    const targetStoreId = pairingStoreId || stores[0]?.id;
    if (!targetStoreId) {
      setMessage({ type: 'error', text: 'Belum ada Store aktif untuk pairing perangkat.' });
      return;
    }
    try {
      setPairingLoading(true);
      const res = await api.post('/devices/pairing-codes', { store_id: targetStoreId });
      if (res.data.success) {
        const storeName = stores.find((s) => s.id === targetStoreId)?.name || 'Store';
        setPairingModal({
          storeName,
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
      setPairingLoading(false);
    }
  };

  const handleOpenAdd = () => {
    setForm({
      name: '',
      role: 'CASHIER',
      pin: '',
      store_id: stores[0]?.id || '',
      email: '',
      password: '',
    });
    setShowAddModal(true);
  };

  const handleOpenEdit = (staff: StaffUser) => {
    setTargetStaff(staff);
    setEditForm({
      name: staff.name,
      store_id: staff.store_id || '',
      pin: '',
      is_active: staff.is_active,
    });
    setShowEditModal(true);
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();

    if (form.pin && !/^\d{6}$/.test(form.pin)) {
      setMessage({ type: 'error', text: 'PIN Kasir harus terdiri dari tepat 6 angka numerik.' });
      return;
    }
    if (creatingStaff) return;

    createStaffMutation.mutate({
      name: form.name.trim(),
      role: form.role,
      store_id: form.store_id || undefined,
      pin: form.pin.trim() || undefined,
      email: form.email.trim() || undefined,
      password: form.password || undefined,
    });
  };

  const handleUpdateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetStaff) return;

    if (editForm.pin && !/^\d{6}$/.test(editForm.pin)) {
      setMessage({ type: 'error', text: 'PIN baru harus tepat 6 digit angka numerik.' });
      return;
    }
    if (updatingStaff) return;

    const payload: any = {
      name: editForm.name,
      store_id: editForm.store_id || null,
      is_active: editForm.is_active,
    };
    if (editForm.pin) {
      payload.pin = editForm.pin;
    }
    updateStaffMutation.mutate({ id: targetStaff.id, payload });
  };

  const handleOpenDelete = (staff: StaffUser) => {
    setDeleteTarget(staff);
    setDeleteConfirmName('');
  };

  const handleDeleteStaff = async () => {
    if (!deleteTarget || deleteConfirmName.trim() !== deleteTarget.name) {
      return;
    }
    deleteStaffMutation.mutate(deleteTarget.id);
  };

  const handleUnlock = async (staff: StaffUser) => {
    if (unlockingId) return;
    setUnlockingId(staff.id);
    unlockStaffMutation.mutate(staff);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#18181B] tracking-tight">Manajemen Staf & Kasir</h1>
          <p className="text-sm text-[#71717A]">
            Buat PIN 6-digit untuk kasir masuk ke aplikasi HP.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {stores.length > 1 && (
            <Select
              value={pairingStoreId || stores[0]?.id || undefined}
              onValueChange={(val) => setPairingStoreId(val)}
            >
              <SelectTrigger aria-label="Pilih gerai untuk pairing" className="h-10 w-full sm:w-48">
                <SelectValue placeholder="Pilih Gerai..." />
              </SelectTrigger>
              <SelectContent>
                {stores.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <button
            type="button"
            onClick={handleGeneratePairingCode}
            disabled={pairingLoading || stores.length === 0}
            className="inline-flex items-center justify-center px-4 py-2.5 bg-white hover:bg-[#F9FAFB] text-[#18181B] border border-[#E5E7EB] font-semibold text-sm rounded-xl transition-colors disabled:opacity-50"
          >
            <QrCode className="w-4 h-4 mr-2" />
            {pairingLoading ? 'Membuat Kode...' : 'Kode Pairing & QR'}
          </button>
          <button
            onClick={handleOpenAdd}
            className="inline-flex items-center justify-center px-4 py-2.5 bg-[#18181B] hover:bg-[#27272A] text-white font-semibold text-sm rounded-xl transition-colors"
          >
            <UserPlus className="w-4 h-4 mr-2" />
            Tambah Kasir / Staf Baru
          </button>
        </div>
      </div>

      {/* Alert Notification */}
      {message && (
        <div
          className={`p-4 rounded-xl flex items-center justify-between text-sm ${
            message.type === 'success'
              ? 'bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]'
              : 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]'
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

      {/* Staff Mobile Cards & Desktop Table */}
      <div className="bg-white rounded-xl border border-[#E5E7EB] overflow-hidden">
        {/* Mobile Card List */}
        <div className="md:hidden divide-y divide-[#E5E7EB]">
          {loading ? (
            Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="p-4 space-y-2.5">
                <div className="flex justify-between">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-5 w-16 rounded-full" />
                </div>
                <Skeleton className="h-3 w-28" />
                <div className="flex justify-between pt-1">
                  <Skeleton className="h-5 w-28 rounded-full" />
                  <Skeleton className="h-8 w-20 rounded-lg" />
                </div>
              </div>
            ))
          ) : sortedStaff.length === 0 ? (
            <div className="text-center py-10 px-4 text-sm text-[#71717A]">
              Belum ada staf kasir yang terdaftar.
            </div>
          ) : (
            sortedStaff.map((st) => (
              <div key={st.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-[#18181B] truncate">{st.name}</div>
                    {st.email && <div className="text-xs text-[#71717A] truncate">{st.email}</div>}
                    <div className="text-xs text-[#71717A] flex items-center gap-1 mt-1">
                      <Store className="w-3.5 h-3.5 flex-shrink-0" />
                      <span className="truncate">{st.store_name || 'Semua Cabang'}</span>
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap flex-shrink-0 ${
                      st.role === 'OWNER'
                        ? 'bg-[#18181B] text-white border-[#18181B]'
                        : st.role === 'MANAGER'
                        ? 'bg-[#F4F4F5] text-[#18181B] border-[#E5E7EB]'
                        : 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                    }`}
                  >
                    {st.role === 'OWNER' ? 'Pemilik' : st.role === 'MANAGER' ? 'Manajer' : 'Kasir'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${
                        st.is_active
                          ? 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                          : 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                      }`}
                    >
                      {st.is_active ? 'Aktif' : 'Nonaktif'}
                    </span>
                    {st.role === 'CASHIER' && (
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${
                          st.pin_updated_at
                            ? 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                            : 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                        }`}
                      >
                        {st.pin_updated_at ? 'PIN Aktif' : 'PIN Belum Diatur'}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {(st.is_banned ||
                      (st.locked_until && new Date(st.locked_until) > new Date()) ||
                      (st.cooldown_count ?? 0) > 0) && (
                      <LoadingButton
                        onClick={() => handleUnlock(st)}
                        title="Unlock Akun PIN"
                        loading={unlockingId === st.id}
                        disabled={unlockingId !== null || deletingStaff}
                        className="p-2 text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg"
                      >
                        {unlockingId === st.id ? null : <Unlock className="w-4 h-4" />}
                      </LoadingButton>
                    )}
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(st)}
                      title="Edit / Reset PIN"
                      disabled={unlockingId !== null || deletingStaff}
                      className="p-2 text-[#18181B] hover:bg-[#F4F4F5] border border-[#E5E7EB] rounded-lg"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    {st.id !== currentUser?.id && (st.role !== 'OWNER' || currentUser?.role === 'OWNER') && (
                      <button
                        type="button"
                        onClick={() => handleOpenDelete(st)}
                        title="Hapus Staf"
                        disabled={unlockingId !== null || deletingStaff}
                        className="p-2 text-[#B91C1C] hover:bg-[#FEF2F2] border border-[#FECACA] rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="min-w-full divide-y divide-[#E5E7EB] text-left text-sm">
            <thead className="bg-[#F9FAFB] text-[#71717A] font-semibold uppercase text-xs tracking-wider">
              <tr>
                <th className="px-6 py-3.5">
                  <SortableHeader label="Nama Staf" direction={getStaffSortDir('name')} onClick={() => toggleStaffSort('name')} />
                </th>
                <th className="px-6 py-3.5">
                  <SortableHeader label="Peran (Role)" direction={getStaffSortDir('role')} onClick={() => toggleStaffSort('role')} />
                </th>
                <th className="px-6 py-3.5">
                  <SortableHeader label="Gerai Penugasan" direction={getStaffSortDir('store')} onClick={() => toggleStaffSort('store')} />
                </th>
                <th className="px-6 py-3.5">
                  <SortableHeader label="Status" direction={getStaffSortDir('status')} onClick={() => toggleStaffSort('status')} />
                </th>
                <th className="px-6 py-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {loading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-6 py-4">
                      <Skeleton className="h-4 w-36 mb-1.5" />
                      <Skeleton className="h-3 w-28" />
                    </td>
                    <td className="px-6 py-4"><Skeleton className="h-5 w-20 rounded-full" /></td>
                    <td className="px-6 py-4"><Skeleton className="h-4 w-28" /></td>
                    <td className="px-6 py-4"><Skeleton className="h-5 w-16 rounded-full" /></td>
                    <td className="px-6 py-4 text-right"><Skeleton className="h-4 w-16 ml-auto" /></td>
                  </tr>
                ))
              ) : staffList.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-12 text-[#71717A]">
                    Belum ada staf kasir yang terdaftar.
                  </td>
                </tr>
              ) : (
                sortedStaff.map((st) => (
                  <tr key={st.id} className="hover:bg-[#F9FAFB] transition-colors">
                    <td className="px-6 py-4">
                      <div className="font-semibold text-[#18181B]">{st.name}</div>
                      {st.email && <div className="text-xs text-[#71717A]">{st.email}</div>}
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                          st.role === 'OWNER'
                            ? 'bg-[#18181B] text-white border-[#18181B]'
                            : st.role === 'MANAGER'
                            ? 'bg-[#F4F4F5] text-[#18181B] border-[#E5E7EB]'
                            : 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                        }`}
                      >
                        {st.role === 'OWNER' ? (
                          <Shield className="w-3 h-3 mr-1" />
                        ) : (
                          <KeyRound className="w-3 h-3 mr-1" />
                        )}
                        {st.role === 'OWNER'
                          ? 'Pemilik'
                          : st.role === 'MANAGER'
                          ? 'Manajer'
                          : 'Kasir'}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-[#18181B]">
                      <div className="flex items-center space-x-1.5">
                        <Store className="w-4 h-4 text-[#71717A]" />
                        <span>{st.store_name || 'Semua Cabang'}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                            st.is_active
                              ? 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                              : 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                          }`}
                        >
                          {st.is_active ? 'Aktif' : 'Nonaktif'}
                        </span>
                        {st.role === 'CASHIER' && (
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                              st.pin_updated_at
                                ? 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                                : 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                            }`}
                          >
                            {st.pin_updated_at ? 'PIN Aktif' : 'PIN Belum Diatur'}
                          </span>
                        )}
                        {st.is_banned ? (
                          <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]">
                            Banned
                          </span>
                        ) : st.locked_until && new Date(st.locked_until) > new Date() ? (
                          <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]">
                            Cooldown
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-right space-x-2">
                      {(st.is_banned ||
                        (st.locked_until && new Date(st.locked_until) > new Date()) ||
                        (st.cooldown_count ?? 0) > 0) && (
                        <LoadingButton
                          onClick={() => handleUnlock(st)}
                          title="Unlock Akun PIN"
                          loading={unlockingId === st.id}
                          disabled={unlockingId !== null || deletingStaff}
                          className="p-1.5 text-[#B45309] hover:bg-[#FFFBEB] rounded-xl transition-colors"
                        >
                          {unlockingId === st.id ? null : <Unlock className="w-4 h-4" />}
                        </LoadingButton>
                      )}
                      <button
                        onClick={() => handleOpenEdit(st)}
                        title="Edit / Reset PIN"
                        disabled={unlockingId !== null || deletingStaff}
                        className="p-1.5 text-[#18181B] hover:bg-[#F4F4F5] rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      {st.id !== currentUser?.id && (st.role !== 'OWNER' || currentUser?.role === 'OWNER') && (
                        <button
                          onClick={() => handleOpenDelete(st)}
                          title="Hapus Staf"
                          disabled={unlockingId !== null || deletingStaff}
                          className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Add Staff */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl border border-[#E5E7EB] max-w-md w-full p-6">
            <div className="flex items-center justify-between pb-4 border-b border-[#E5E7EB] mb-4">
              <div>
                <h2 className="text-lg font-bold text-[#18181B]">Tambah Akun Kasir / Staf</h2>
                <p className="text-xs text-[#71717A]">PIN Kasir 6-Digit</p>
              </div>
              <button onClick={() => setShowAddModal(false)} className="text-[#71717A] hover:text-[#18181B]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateStaff} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-[#18181B]">Nama Lengkap Staf *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Contoh: Rian Kasir 1"
                  className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#18181B]">Peran (Role) *</label>
                  <Select
                    value={form.role}
                    onValueChange={(val) => setForm({ ...form, role: val as any })}
                  >
                    <SelectTrigger className="mt-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="CASHIER">Kasir</SelectItem>
                      <SelectItem value="MANAGER">Manajer Toko</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-[#18181B]">Gerai Cabang</label>
                  <Select
                    value={form.store_id || undefined}
                    onValueChange={(val) => setForm({ ...form, store_id: val })}
                  >
                    <SelectTrigger className="mt-1">
                      <SelectValue placeholder="Pilih Gerai..." />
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
              </div>

              <div className="bg-[#FFFBEB] p-4 rounded-xl border border-[#FDE68A]">
                <label className="block text-xs font-bold text-[#B45309] uppercase">
                  PIN Akses Kasir (6 Digit Numerik — Opsional)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={form.pin}
                  onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, '') })}
                  placeholder="123456"
                  className="mt-1.5 block w-full px-3 py-2 text-base font-mono tracking-widest text-center text-[#18181B] border border-[#FDE68A] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#B45309] bg-white tabular-nums"
                />
                <p className="mt-1.5 text-[11px] text-[#B45309]">
                  Kosongkan jika kasir akan membuat PIN sendiri di aplikasi POS setelah pairing.
                </p>
              </div>

              {form.role === 'MANAGER' && (
                <div className="space-y-3 pt-2">
                  <div>
                    <label className="block text-xs font-semibold uppercase text-[#18181B]">Email Manager (Opsional)</label>
                    <input
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="manager@toko.com"
                      className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase text-[#18181B]">Password Manager</label>
                    <input
                      type="password"
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      placeholder="••••••••"
                      className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end space-x-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  disabled={creatingStaff}
                  className="px-4 py-2 border border-[#E5E7EB] rounded-xl text-sm font-medium text-[#18181B] hover:bg-[#F9FAFB] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Batal
                </button>
                <LoadingButton
                  type="submit"
                  loading={creatingStaff}
                  className="px-4 py-2 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl text-sm font-semibold"
                >
                  Daftarkan Staf
                </LoadingButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Edit Staff */}
      {showEditModal && targetStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl border border-[#E5E7EB] max-w-md w-full p-6">
            <div className="flex items-center justify-between pb-4 border-b border-[#E5E7EB] mb-4">
              <h2 className="text-lg font-bold text-[#18181B]">Ubah Data / Reset PIN Staf</h2>
              <button onClick={() => setShowEditModal(false)} className="text-[#71717A] hover:text-[#18181B]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleUpdateStaff} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-[#18181B]">Nama Staf</label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-[#18181B]">Gerai Cabang</label>
                <Select
                  value={editForm.store_id || undefined}
                  onValueChange={(val) => setEditForm({ ...editForm, store_id: val })}
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Pilih Gerai..." />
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

              <div>
                <label className="block text-xs font-semibold uppercase text-[#18181B]">
                  Ganti PIN 6-Digit (Kosongkan jika tidak diubah)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={editForm.pin}
                  onChange={(e) => setEditForm({ ...editForm, pin: e.target.value.replace(/\D/g, '') })}
                  placeholder="Kosongkan jika tetap"
                  className="mt-1 block w-full px-3 py-2 text-base font-mono tracking-widest text-center text-[#18181B] border border-[#E5E7EB] rounded-xl tabular-nums"
                />
              </div>

              <div className="flex items-center space-x-2 pt-1">
                <input
                  type="checkbox"
                  id="is_active"
                  checked={editForm.is_active}
                  onChange={(e) => setEditForm({ ...editForm, is_active: e.target.checked })}
                  className="w-4 h-4 text-[#18181B] rounded border-[#E5E7EB]"
                />
                <label htmlFor="is_active" className="text-sm text-[#18181B]">
                  Akun aktif dapat mengakses aplikasi
                </label>
              </div>

              <div className="flex justify-end space-x-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  disabled={updatingStaff}
                  className="px-4 py-2 border border-[#E5E7EB] rounded-xl text-sm font-medium text-[#18181B] hover:bg-[#F9FAFB] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Batal
                </button>
                <LoadingButton
                  type="submit"
                  loading={updatingStaff}
                  className="px-4 py-2 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl text-sm font-semibold"
                >
                  Simpan Perubahan
                </LoadingButton>
              </div>
            </form>
          </div>
        </div>
      )}

      <PairingCodeModal data={pairingModal} onClose={() => setPairingModal(null)} />

      {/* Modal Delete Staff Confirmation */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-red-700">Hapus Staf</DialogTitle>
            <DialogDescription>
              Akun staf yang memiliki riwayat transaksi akan dinonaktifkan; staf tanpa riwayat transaksi akan dihapus permanen.
              Ketik nama staf <span className="font-bold text-gray-900">{deleteTarget?.name}</span> untuk konfirmasi.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2">
            <Input
              type="text"
              value={deleteConfirmName}
              onChange={(e) => setDeleteConfirmName(e.target.value)}
              placeholder={deleteTarget?.name || 'Ketik nama staf'}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={deletingStaff}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleDeleteStaff}
              disabled={!deleteTarget || deleteConfirmName.trim() !== deleteTarget.name || deletingStaff}
            >
              {deletingStaff && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {deletingStaff ? 'Menghapus...' : 'Hapus Staf'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
