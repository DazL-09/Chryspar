import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle, ShieldAlert, Trash2, UserCog, Building2, Save, Upload, Loader2 } from 'lucide-react';
import api from '../api/client';
import { resolveMediaUrl } from '../lib/media';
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
  const [companyLogoUrl, setCompanyLogoUrl] = useState(company?.logo_url || '');
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [previewAvatarOpen, setPreviewAvatarOpen] = useState(false);

  useEffect(() => {
    setName(user?.name || '');
    setAvatarUrl(user?.avatar_url || '');
    setCompanyName(company?.name || '');
    setCompanyLogoUrl(company?.logo_url || '');
  }, [user?.name, user?.avatar_url, company?.name, company?.logo_url]);

  const isOwner = user?.role === 'OWNER';
  const canConfirmDelete = confirmText.trim() === 'HAPUS';

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)) {
      setMessage({ type: 'error', text: 'Format avatar harus PNG, JPEG, atau WebP.' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setMessage({ type: 'error', text: 'Ukuran avatar maksimal 5 MB.' });
      return;
    }

    setUploadingAvatar(true);
    setMessage(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
        reader.readAsDataURL(file);
      });

      const uploadRes = await api.post('/media/upload', {
        folder: 'avatars',
        file_name: file.name,
        content_type: file.type || 'image/png',
        data_base64: dataUrl,
      });

      const uploadedUrl = uploadRes.data?.data?.image_url;
      if (uploadRes.data?.success && uploadedUrl) {
        setAvatarUrl(uploadedUrl);
        const patchRes = await api.patch('/auth/me', { avatar_url: uploadedUrl });
        if (patchRes.data?.success) {
          await refreshProfile();
          setMessage({ type: 'success', text: 'Foto avatar berhasil diunggah dan disimpan.' });
        }
      }
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Gagal mengunggah avatar.',
      });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)) {
      setMessage({ type: 'error', text: 'Format logo harus PNG, JPEG, atau WebP.' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setMessage({ type: 'error', text: 'Ukuran logo maksimal 5 MB.' });
      return;
    }

    setUploadingLogo(true);
    setMessage(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
        reader.readAsDataURL(file);
      });

      const uploadRes = await api.post('/media/upload', {
        folder: 'companies',
        file_name: file.name,
        content_type: file.type || 'image/png',
        data_base64: dataUrl,
      });

      const uploadedUrl = uploadRes.data?.data?.image_url;
      if (uploadRes.data?.success && uploadedUrl) {
        const patchRes = await api.patch('/auth/company/logo', { logo_url: uploadedUrl });
        if (patchRes.data?.success) {
          setCompanyLogoUrl(uploadedUrl);
          await refreshProfile();
          setMessage({ type: 'success', text: 'Logo perusahaan berhasil diperbarui.' });
        }
      }
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Gagal mengunggah logo.',
      });
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleRemoveLogo = async () => {
    if (uploadingLogo) return;
    setUploadingLogo(true);
    setMessage(null);
    try {
      const patchRes = await api.patch('/auth/company/logo', { logo_url: null });
      if (patchRes.data?.success) {
        setCompanyLogoUrl('');
        await refreshProfile();
        setMessage({ type: 'success', text: 'Logo perusahaan berhasil dihapus.' });
      }
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Gagal menghapus logo.',
      });
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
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
    if (!canConfirmDelete || deleting) return;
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
              <label className="block text-sm font-medium text-gray-700 mb-1">Foto Avatar (Opsional)</label>
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                {avatarUrl ? (
                  <button
                    type="button"
                    onClick={() => setPreviewAvatarOpen(true)}
                    title="Lihat Preview Avatar"
                    className="rounded-full overflow-hidden border border-[#E5E7EB] hover:border-[#18181B] transition-colors flex-shrink-0 focus:outline-none"
                  >
                    <img
                      src={resolveMediaUrl(avatarUrl)}
                      alt={name || 'Avatar'}
                      className="w-12 h-12 object-cover"
                    />
                  </button>
                ) : (
                  <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-semibold text-sm flex-shrink-0">
                    {(name || user?.email || 'U').slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md cursor-pointer hover:bg-gray-50 flex-shrink-0">
                    <Upload className="w-4 h-4" />
                    <span>
                      {uploadingAvatar ? 'Mengunggah...' : avatarUrl ? 'Ganti Foto' : 'Unggah Foto'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      disabled={uploadingAvatar}
                      onChange={handleAvatarUpload}
                    />
                  </label>
                  {avatarUrl && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setAvatarUrl('')}
                      disabled={uploadingAvatar || saving}
                      className="text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="w-4 h-4 mr-1.5" />
                      Hapus Foto
                    </Button>
                  )}
                </div>
              </div>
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

            {isOwner && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Logo Perusahaan (Opsional)</label>
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  {companyLogoUrl ? (
                    <img
                      src={resolveMediaUrl(companyLogoUrl)}
                      alt="Logo perusahaan"
                      className="w-12 h-12 rounded-full object-cover border border-[#E5E7EB] flex-shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-gray-100 text-gray-500 flex items-center justify-center flex-shrink-0">
                      <Building2 className="w-5 h-5" />
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md cursor-pointer hover:bg-gray-50 flex-shrink-0">
                      <Upload className="w-4 h-4" />
                      <span>{uploadingLogo ? 'Mengunggah...' : companyLogoUrl ? 'Ganti Logo' : 'Unggah Logo'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        disabled={uploadingLogo}
                        onChange={handleLogoUpload}
                      />
                    </label>
                    {companyLogoUrl && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleRemoveLogo}
                        disabled={uploadingLogo || saving}
                        className="text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="w-4 h-4 mr-1.5" />
                        Hapus Logo
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <Button type="submit" disabled={saving} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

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
              {deleting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {deleting ? 'Menghapus...' : 'Konfirmasi Hapus Akun'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={previewAvatarOpen} onOpenChange={setPreviewAvatarOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Preview Foto Profil</DialogTitle>
          </DialogHeader>
          {avatarUrl && (
            <div className="flex items-center justify-center bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl p-4">
              <img
                src={resolveMediaUrl(avatarUrl)}
                alt={name || 'Avatar'}
                className="max-h-[65vh] w-auto rounded-xl object-contain"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};
