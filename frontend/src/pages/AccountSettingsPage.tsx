import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle, ShieldAlert, Trash2, UserCog, Building2, Save } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export const AccountSettingsPage: React.FC = () => {
  const { user, company, refreshProfile, logout } = useAuth();

  const [name, setName] = useState(user?.name || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatar_url || '');
  const [companyName, setCompanyName] = useState(company?.name || '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setName(user?.name || '');
    setAvatarUrl(user?.avatar_url || '');
    setCompanyName(company?.name || '');
  }, [user?.name, user?.avatar_url, company?.name]);

  const isOwner = user?.role === 'OWNER';
  const canConfirmDelete = confirmText.trim() === 'HAPUS';

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setMessage({ type: 'error', text: 'Nama lengkap tidak boleh kosong.' });
      return;
    }
    if (isOwner && !companyName.trim()) {
      setMessage({ type: 'error', text: 'Nama bisnis tidak boleh kosong.' });
      return;
    }

    try {
      setSaving(true);
      setMessage(null);
      const payload: Record<string, string | null> = {
        name: name.trim(),
        avatar_url: avatarUrl.trim() || null,
      };
      if (isOwner) {
        payload.company_name = companyName.trim();
      }

      const res = await api.patch('/auth/me', payload);
      if (res.data?.success) {
        await refreshProfile();
        setMessage({ type: 'success', text: 'Profil akun berhasil diperbarui.' });
      }
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Gagal memperbarui profil akun.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!canConfirmDelete) return;
    try {
      setDeleting(true);
      await api.delete('/auth/me');
      setDeleteDialogOpen(false);
      await logout();
    } catch (err: any) {
      setDeleting(false);
      setDeleteDialogOpen(false);
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Gagal menghapus akun.',
      });
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Pengaturan Akun</h1>
        <p className="text-sm text-gray-500">
          Kelola informasi profil Anda{isOwner ? ', nama bisnis,' : ''} dan keamanan akun.
        </p>
      </div>

      {message && (
        <div
          className={`p-4 rounded-xl flex items-center space-x-2 text-sm ${
            message.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-red-50 text-red-800 border border-red-200'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle className="w-5 h-5 text-emerald-600 flex-shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <UserCog className="w-5 h-5 text-emerald-600" />
            Profil Pengguna
          </CardTitle>
          <CardDescription>
            Perubahan akan langsung diperbarui pada sesi CMS Anda.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Nama Lengkap</label>
                <Input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nama Anda"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                <Input type="email" value={user?.email || '-'} disabled className="bg-gray-50 text-gray-500" />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">URL Avatar (Opsional)</label>
              <Input
                type="url"
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder="https://example.com/avatar.png"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1 flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-gray-400" />
                <span>Nama Bisnis (Company)</span>
              </label>
              <Input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                disabled={!isOwner}
                className={!isOwner ? 'bg-gray-50 text-gray-500' : ''}
                placeholder="Nama Bisnis Anda"
              />
              {!isOwner && (
                <p className="text-xs text-gray-400 mt-1">Hanya OWNER yang dapat mengubah nama bisnis.</p>
              )}
            </div>

            <div className="pt-2 flex justify-end">
              <Button type="submit" disabled={saving} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                <Save className="w-4 h-4 mr-2" />
                {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Danger Zone */}
      <Card className="border-red-200">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg text-red-700">
            <ShieldAlert className="w-5 h-5" />
            Zona Berbahaya — Hapus Akun
          </CardTitle>
          <CardDescription>
            Menonaktifkan akun Anda akan mencabut seluruh sesi aktif dan menghentikan akses login ke CMS.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            type="button"
            variant="destructive"
            onClick={() => {
              setConfirmText('');
              setDeleteDialogOpen(true);
            }}
          >
            <Trash2 className="w-4 h-4 mr-2" />
            Hapus Akun
          </Button>
        </CardContent>
      </Card>

      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-red-700">Konfirmasi Hapus Akun</DialogTitle>
            <DialogDescription>
              Tindakan ini akan menonaktifkan akun Anda secara permanen dan mengeluarkan Anda dari seluruh sesi.
              Ketik <span className="font-bold text-gray-900">HAPUS</span> untuk melanjutkan.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2">
            <Input
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder='Ketik "HAPUS"'
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleteDialogOpen(false)} disabled={deleting}>
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleDeleteAccount}
              disabled={!canConfirmDelete || deleting}
            >
              {deleting ? 'Menghapus...' : 'Konfirmasi Hapus Akun'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
