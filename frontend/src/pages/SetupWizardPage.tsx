import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, Building2, Upload } from 'lucide-react';
import api from '../api/client';
import { auth } from '../config/firebase';
import { useAuth } from '../context/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LoadingButton } from '@/components/ui/loading-button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { DEFAULT_CURRENCY_CODE, SUPPORTED_CURRENCIES } from '@/lib/utils';

export const SetupWizardPage: React.FC = () => {
  const { user, token, needsOnboarding, isLoading, completeOnboarding } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState(0);
  const [companyName, setCompanyName] = useState('');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [logoWarning, setLogoWarning] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [storeName, setStoreName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [taxRatePct, setTaxRatePct] = useState('0');
  const [taxMode, setTaxMode] = useState<'EXCLUSIVE' | 'INCLUSIVE'>('EXCLUSIVE');
  const [currencyCode, setCurrencyCode] = useState(DEFAULT_CURRENCY_CODE);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const hasPasswordProvider = (auth.currentUser?.providerData ?? []).some(
    (p) => p.providerId === 'password',
  );

  if (isLoading) {
    return (
      <div className="min-h-svh flex items-center justify-center bg-[#F9FAFB]">
        <p className="text-sm text-[#71717A]">Memuat...</p>
      </div>
    );
  }

  if (!user || !token) {
    return <Navigate to="/login" replace />;
  }

  if (!needsOnboarding) {
    return <Navigate to="/" replace />;
  }

  const handleLogoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)) {
      setError('Logo harus berformat PNG, JPEG, atau WebP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Ukuran logo maksimal 5 MB.');
      return;
    }
    setLogoFile(file);
    setLogoWarning(null);
    setLogoPreview(URL.createObjectURL(file));
  };

  const uploadLogo = async (): Promise<string | null> => {
    if (!logoFile) return null;
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
        reader.readAsDataURL(logoFile);
      });
      const uploadRes = await api.post('/media/upload', {
        folder: 'companies',
        file_name: logoFile.name,
        content_type: logoFile.type || 'image/png',
        data_base64: dataUrl,
      });
      const uploadedUrl = uploadRes.data?.data?.image_url;
      return uploadRes.data?.success && uploadedUrl ? uploadedUrl : null;
    } catch {
      setLogoWarning('Logo gagal diunggah, setup tetap dilanjutkan tanpa logo.');
      return null;
    }
  };

  const handleFinish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!companyName.trim()) {
      setStep(0);
      setError('Nama perusahaan wajib diisi.');
      return;
    }
    if (!hasPasswordProvider && password.trim() && password.trim().length < 6) {
      setStep(0);
      setError('Password minimal 6 karakter.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const logoUrl = await uploadLogo();
      const parsedPct = Math.min(100, Math.max(0, Number(taxRatePct) || 0));
      await completeOnboarding({
        company_name: companyName.trim(),
        store_name: storeName.trim() || undefined,
        logo_url: logoUrl,
        address: address.trim() || undefined,
        phone: phone.trim() || undefined,
        currency_code: currencyCode,
        tax_rate_bps: Math.round(parsedPct * 100),
        tax_mode: taxMode,
        password: !hasPasswordProvider && password.trim() ? password.trim() : undefined,
      });
      navigate('/');
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || 'Gagal menyelesaikan setup.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-svh flex items-center justify-center bg-[#F9FAFB] p-6">
      <div className="w-full max-w-md bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-5">
        <div className="flex flex-col items-center gap-2 text-center">
          <img
            src="/chryspar-wordmark.webp"
            alt="Chryspar"
            className="h-7 w-auto object-contain brightness-0"
          />
          <h1 className="text-2xl font-bold tracking-tight text-[#18181B]">
            {step === 0 ? 'Setup Perusahaan' : 'Setup Gerai Utama'}
          </h1>
          <p className="text-sm text-[#71717A]">
            Langkah {step + 1} dari 2 — {step === 0 ? 'Company' : 'Store'}
          </p>
          <div className="w-full h-1.5 rounded-full bg-[#E5E7EB] overflow-hidden">
            <div
              className="h-full bg-[#18181B] transition-all"
              style={{ width: step === 0 ? '50%' : '100%' }}
            />
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] flex items-start gap-2.5 text-[#B91C1C] text-xs">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {logoWarning && (
          <div className="p-3 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] flex items-start gap-2.5 text-[#B45309] text-xs">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{logoWarning}</span>
          </div>
        )}

        {step === 0 ? (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!companyName.trim()) {
                setError('Nama perusahaan wajib diisi.');
                return;
              }
              setError(null);
              setStep(1);
            }}
          >
            <div className="grid gap-1.5">
              <label htmlFor="companyName" className="text-sm font-medium text-[#18181B]">
                Nama Perusahaan *
              </label>
              <Input
                id="companyName"
                type="text"
                required
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Kopi Nusantara Group"
              />
            </div>

            <div className="grid gap-1.5">
              <label className="text-sm font-medium text-[#18181B]">Logo Perusahaan (Opsional)</label>
              <div className="flex items-center gap-3">
                {logoPreview ? (
                  <img
                    src={logoPreview}
                    alt="Logo perusahaan"
                    className="w-16 h-16 rounded-full object-cover border border-[#E5E7EB] flex-shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-full bg-[#F4F4F5] text-[#71717A] flex items-center justify-center flex-shrink-0">
                    <Building2 className="w-6 h-6" />
                  </div>
                )}
                <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md cursor-pointer hover:bg-gray-50">
                  <Upload className="w-4 h-4" />
                  <span>{logoFile ? 'Ganti Logo' : 'Unggah Logo'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={handleLogoSelect}
                  />
                </label>
              </div>
              {logoFile && <p className="text-xs text-[#71717A]">{logoFile.name}</p>}
            </div>

            {!hasPasswordProvider && (
              <div className="grid gap-1.5">
                <label htmlFor="wizardPassword" className="text-sm font-medium text-[#18181B]">
                  Password Login Email (Opsional)
                </label>
                <Input
                  id="wizardPassword"
                  type="password"
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min. 6 karakter agar bisa login via email"
                />
              </div>
            )}

            <LoadingButton
              type="submit"
              loading={false}
              className="w-full h-10 px-4 py-2 rounded-xl text-sm font-medium bg-[#18181B] text-white hover:bg-[#27272A] transition-colors"
            >
              Lanjutkan ke Gerai
            </LoadingButton>
          </form>
        ) : (
          <form className="grid gap-4" onSubmit={handleFinish}>
            <div className="grid gap-1.5">
              <label htmlFor="storeName" className="text-sm font-medium text-[#18181B]">
                Nama Gerai Utama *
              </label>
              <Input
                id="storeName"
                type="text"
                required
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder="Toko Utama"
              />
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="storeAddress" className="text-sm font-medium text-[#18181B]">
                Alamat Fisik
              </label>
              <Input
                id="storeAddress"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Jl. Merdeka No. 10..."
              />
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="storePhone" className="text-sm font-medium text-[#18181B]">
                No. HP / Telepon
              </label>
              <Input
                id="storePhone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="08123456789"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <label htmlFor="taxRatePct" className="text-sm font-medium text-[#18181B]">
                  Tarif PPN (%)
                </label>
                <Input
                  id="taxRatePct"
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={taxRatePct}
                  onChange={(e) => setTaxRatePct(e.target.value)}
                  placeholder="0"
                />
              </div>
              <div className="grid gap-1.5">
                <label className="text-sm font-medium text-[#18181B]">Mode Hitung PPN</label>
                <Select
                  value={taxMode}
                  onValueChange={(val) => setTaxMode(val as 'EXCLUSIVE' | 'INCLUSIVE')}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="EXCLUSIVE">Eksklusif (+ Harga)</SelectItem>
                    <SelectItem value="INCLUSIVE">Inklusif (Termasuk)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-1.5">
              <label className="text-sm font-medium text-[#18181B]">Mata Uang</label>
              <Select value={currencyCode} onValueChange={setCurrencyCode}>
                <SelectTrigger>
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
              <p className="text-[11px] text-[#71717A]">
                Mata uang dikunci untuk gerai ini dan tidak bisa diganti setelah setup.
              </p>
            </div>

            <div className="flex gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setStep(0)} disabled={submitting}>
                Kembali
              </Button>
              <LoadingButton
                type="submit"
                loading={submitting}
                className="flex-1 h-10 px-4 py-2 rounded-xl text-sm font-medium bg-[#18181B] text-white hover:bg-[#27272A] transition-colors"
              >
                Selesaikan Setup
              </LoadingButton>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
