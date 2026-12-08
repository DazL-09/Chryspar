import React, { useState, useEffect } from 'react';
import api from '../api/client';
import { cachedGet, invalidateCacheByPrefix } from '../api/cache';
import { useAuth } from '../context/AuthContext';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
  created_at: string;
}

interface StoreItem {
  id: string;
  name: string;
}

export const StaffPage: React.FC = () => {
  const { user: currentUser } = useAuth();
  const [staffList, setStaffList] = useState<StaffUser[]>([]);
  const [stores, setStores] = useState<StoreItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [targetStaff, setTargetStaff] = useState<StaffUser | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StaffUser | null>(null);
  const [deleteConfirmName, setDeleteConfirmName] = useState('');
  const [deletingStaff, setDeletingStaff] = useState(false);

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

  const fetchStaff = async () => {
    try {
      await cachedGet<StaffUser[]>('/users', (data) => {
        setStaffList(data);
        setLoading(false);
      });
    } catch (err: any) {
      console.error('Error fetching staff:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchStores = async () => {
    try {
      await cachedGet<StoreItem[]>('/stores', (data) => {
        setStores(data);
        if (data.length > 0 && !pairingStoreId) {
          setPairingStoreId(data[0].id);
        }
      });
    } catch (err) {
      console.error('Error fetching stores:', err);
    }
  };

  useEffect(() => {
    fetchStaff();
    fetchStores();
  }, []);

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

    try {
      const res = await api.post('/users', form);
      if (res.data.success) {
        setMessage({ type: 'success', text: res.data.message });
        setShowAddModal(false);
        invalidateCacheByPrefix('/users');
        fetchStaff();
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Gagal membuat staf kasir.' });
    }
  };

  const handleUpdateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetStaff) return;

    if (editForm.pin && !/^\d{6}$/.test(editForm.pin)) {
      setMessage({ type: 'error', text: 'PIN baru harus tepat 6 digit angka numerik.' });
      return;
    }

    try {
      const payload: any = {
        name: editForm.name,
        store_id: editForm.store_id || null,
        is_active: editForm.is_active,
      };
      if (editForm.pin) {
        payload.pin = editForm.pin;
      }

      const res = await api.put(`/users/${targetStaff.id}`, payload);
      if (res.data.success) {
        setMessage({ type: 'success', text: 'Data staf berhasil diperbarui.' });
        setShowEditModal(false);
        invalidateCacheByPrefix('/users');
        fetchStaff();
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Gagal memperbarui staf.' });
    }
  };

  const handleOpenDelete = (staff: StaffUser) => {
    setDeleteTarget(staff);
    setDeleteConfirmName('');
  };

  const handleDeleteStaff = async () => {
    if (!deleteTarget || deleteConfirmName.trim() !== deleteTarget.name) {
      return;
    }

    try {
      setDeletingStaff(true);
      const res = await api.delete(`/users/${deleteTarget.id}`);
      if (res.data.success) {
        setMessage({ type: 'success', text: res.data.message });
        setDeleteTarget(null);
        setDeleteConfirmName('');
        invalidateCacheByPrefix('/users');
        fetchStaff();
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Gagal menghapus akun staf.' });
    } finally {
      setDeletingStaff(false);
    }
  };

  const handleUnlock = async (staff: StaffUser) => {
    try {
      const res = await api.patch(`/users/${staff.id}`, { unlock: true });
      if (res.data.success) {
        setMessage({ type: 'success', text: `Kunci PIN staf "${staff.name}" berhasil dibuka.` });
        invalidateCacheByPrefix('/users');
        fetchStaff();
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Gagal membuka kunci staf.' });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Manajemen Staf & Kasir</h1>
          <p className="text-sm text-gray-500">
            Daftarkan staf kasir dengan PIN 6-digit untuk otentikasi login pada aplikasi kasir Android / POS terminal.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {stores.length > 1 && (
            <select
              value={pairingStoreId || stores[0]?.id || ''}
              onChange={(e) => setPairingStoreId(e.target.value)}
              className="px-3 py-2.5 border border-gray-300 rounded-lg text-sm bg-white text-gray-700"
            >
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={handleGeneratePairingCode}
            disabled={pairingLoading || stores.length === 0}
            className="inline-flex items-center justify-center px-4 py-2.5 bg-slate-800 hover:bg-slate-900 text-white font-semibold text-sm rounded-lg shadow-sm transition-colors disabled:opacity-50"
          >
            <QrCode className="w-4 h-4 mr-2" />
            {pairingLoading ? 'Membuat Kode...' : 'Kode Pairing & QR'}
          </button>
          <button
            onClick={handleOpenAdd}
            className="inline-flex items-center justify-center px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm rounded-lg shadow-sm transition-colors"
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
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-red-50 text-red-800 border border-red-200'
          }`}
        >
          <div className="flex items-center space-x-2">
            {message.type === 'success' ? (
              <CheckCircle className="w-5 h-5 text-emerald-600" />
            ) : (
              <AlertCircle className="w-5 h-5 text-red-600" />
            )}
            <span>{message.text}</span>
          </div>
          <button onClick={() => setMessage(null)} className="text-gray-400 hover:text-gray-600">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Staff Table */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 text-left text-sm">
            <thead className="bg-gray-50 text-gray-600 font-semibold uppercase text-xs tracking-wider">
              <tr>
                <th className="px-6 py-3.5">Nama Staf</th>
                <th className="px-6 py-3.5">Peran (Role)</th>
                <th className="px-6 py-3.5">Gerai Penugasan</th>
                <th className="px-6 py-3.5">Status</th>
                <th className="px-6 py-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {loading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-6 py-4">
                      <Skeleton className="h-4 w-36 mb-1.5" />
                      <Skeleton className="h-3 w-28" />
                    </td>
                    <td className="px-6 py-4"><Skeleton className="h-5 w-20 rounded-full" /></td>
                    <td className="px-6 py-4"><Skeleton className="h-4 w-28" /></td>
                    <td className="px-6 py-4"><Skeleton className="h-5 w-16 rounded" /></td>
                    <td className="px-6 py-4 text-right"><Skeleton className="h-4 w-16 ml-auto" /></td>
                  </tr>
                ))
              ) : staffList.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-12 text-gray-400">
                    Belum ada staf kasir yang terdaftar.
                  </td>
                </tr>
              ) : (
                staffList.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-6 py-4">
                      <div className="font-semibold text-gray-900">{st.name}</div>
                      {st.email && <div className="text-xs text-gray-500">{st.email}</div>}
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          st.role === 'OWNER'
                            ? 'bg-purple-100 text-purple-800'
                            : st.role === 'MANAGER'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {st.role === 'OWNER' ? (
                          <Shield className="w-3 h-3 mr-1" />
                        ) : (
                          <KeyRound className="w-3 h-3 mr-1" />
                        )}
                        {st.role}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-gray-700">
                      <div className="flex items-center space-x-1.5">
                        <Store className="w-4 h-4 text-gray-400" />
                        <span>{st.store_name || 'Semua Cabang'}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${
                            st.is_active ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                          }`}
                        >
                          {st.is_active ? 'Aktif' : 'Nonaktif'}
                        </span>
                        {st.is_banned ? (
                          <span className="inline-block px-2 py-0.5 rounded text-xs font-semibold bg-red-100 text-red-800">
                            Banned
                          </span>
                        ) : st.locked_until && new Date(st.locked_until) > new Date() ? (
                          <span className="inline-block px-2 py-0.5 rounded text-xs font-semibold bg-amber-100 text-amber-800">
                            Cooldown
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-right space-x-2">
                      {(st.is_banned ||
                        (st.locked_until && new Date(st.locked_until) > new Date()) ||
                        (st.cooldown_count ?? 0) > 0) && (
                        <button
                          onClick={() => handleUnlock(st)}
                          title="Unlock Akun PIN"
                          className="p-1.5 text-amber-600 hover:bg-amber-50 rounded-md transition-colors"
                        >
                          <Unlock className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        onClick={() => handleOpenEdit(st)}
                        title="Edit / Reset PIN"
                        className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-md transition-colors"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      {st.id !== currentUser?.id && (st.role !== 'OWNER' || currentUser?.role === 'OWNER') && (
                        <button
                          onClick={() => handleOpenDelete(st)}
                          title="Hapus Staf"
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-md transition-colors"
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
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
              <div>
                <h2 className="text-lg font-bold text-gray-900">Tambah Akun Kasir / Staf</h2>
                <p className="text-xs text-gray-500">Kredensial PIN Kasir 6-Digit (ADR-008)</p>
              </div>
              <button onClick={() => setShowAddModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateStaff} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-gray-700">Nama Lengkap Staf *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Contoh: Rian Kasir 1"
                  className="mt-1 block w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-gray-700">Peran (Role) *</label>
                  <select
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value as any })}
                    className="mt-1 block w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white"
                  >
                    <option value="CASHIER">CASHIER (Kasir)</option>
                    <option value="MANAGER">MANAGER (Supervisor)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-gray-700">Gerai Cabang</label>
                  <select
                    value={form.store_id}
                    onChange={(e) => setForm({ ...form, store_id: e.target.value })}
                    className="mt-1 block w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white"
                  >
                    {stores.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="bg-amber-50 p-4 rounded-xl border border-amber-200">
                <label className="block text-xs font-bold text-amber-900 uppercase">
                  PIN Akses Kasir (6 Digit Numerik — Opsional)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={form.pin}
                  onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, '') })}
                  placeholder="123456"
                  className="mt-1.5 block w-full px-3 py-2 text-base font-mono tracking-widest text-center border border-amber-300 rounded-lg focus:ring-amber-500 focus:border-amber-500 bg-white"
                />
                <p className="mt-1.5 text-[11px] text-amber-800">
                  Kosongkan jika kasir akan membuat PIN sendiri di aplikasi POS setelah pairing.
                </p>
              </div>

              {form.role === 'MANAGER' && (
                <div className="space-y-3 pt-2">
                  <div>
                    <label className="block text-xs font-semibold uppercase text-gray-700">Email Manager (Opsional)</label>
                    <input
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="manager@toko.com"
                      className="mt-1 block w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase text-gray-700">Password Manager</label>
                    <input
                      type="password"
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      placeholder="••••••••"
                      className="mt-1 block w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end space-x-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold shadow-sm"
                >
                  Daftarkan Staf
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Edit Staff */}
      {showEditModal && targetStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
              <h2 className="text-lg font-bold text-gray-900">Ubah Data / Reset PIN Staf</h2>
              <button onClick={() => setShowEditModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleUpdateStaff} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-gray-700">Nama Staf</label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="mt-1 block w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-gray-700">Gerai Cabang</label>
                <select
                  value={editForm.store_id}
                  onChange={(e) => setEditForm({ ...editForm, store_id: e.target.value })}
                  className="mt-1 block w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                >
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-gray-700">
                  Ganti PIN 6-Digit (Kosongkan jika tidak diubah)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={editForm.pin}
                  onChange={(e) => setEditForm({ ...editForm, pin: e.target.value.replace(/\D/g, '') })}
                  placeholder="Kosongkan jika tetap"
                  className="mt-1 block w-full px-3 py-2 text-base font-mono tracking-widest text-center border border-gray-300 rounded-lg"
                />
              </div>

              <div className="flex items-center space-x-2 pt-1">
                <input
                  type="checkbox"
                  id="is_active"
                  checked={editForm.is_active}
                  onChange={(e) => setEditForm({ ...editForm, is_active: e.target.checked })}
                  className="w-4 h-4 text-emerald-600 rounded border-gray-300"
                />
                <label htmlFor="is_active" className="text-sm text-gray-700">
                  Akun aktif dapat mengakses aplikasi
                </label>
              </div>

              <div className="flex justify-end space-x-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold shadow-sm"
                >
                  Simpan Perubahan
                </button>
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
              {deletingStaff ? 'Menghapus...' : 'Hapus Staf'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
