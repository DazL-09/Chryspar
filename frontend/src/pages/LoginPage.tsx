import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { sendPasswordResetEmail } from 'firebase/auth';
import { useAuth } from '../context/AuthContext';
import { auth, isFirebaseConfigured } from '../config/firebase';
import { TotpMfaPanel } from '../components/TotpMfaPanel';
import { Lock, Mail, ArrowRight, AlertCircle, CheckCircle2, ShieldCheck, Building2, Store } from 'lucide-react';

const FIREBASE_ERROR_MESSAGES: Record<string, string> = {
  'auth/invalid-credential':
    'Email atau password salah. Jika akun Anda terdaftar dengan Google, silakan klik "Masuk dengan Google" atau atur password melalui "Lupa password?".',
  'auth/wrong-password':
    'Password salah. Jika akun Anda terdaftar dengan Google, silakan klik "Masuk dengan Google" atau atur password melalui "Lupa password?".',
  'auth/user-not-found':
    'Akun dengan email tersebut tidak ditemukan. Jika akun Anda terdaftar dengan Google, silakan klik "Masuk dengan Google" atau atur password melalui "Lupa password?".',
  'auth/invalid-email': 'Format alamat email tidak valid. Periksa kembali email Anda.',
  'auth/user-disabled': 'Akun ini telah dinonaktifkan. Hubungi administrator atau tim dukungan.',
  'auth/too-many-requests': 'Terlalu banyak percobaan gagal. Silakan tunggu beberapa saat sebelum mencoba lagi.',
  'auth/network-request-failed': 'Gagal terhubung ke jaringan. Periksa koneksi internet Anda dan coba lagi.',
};

function getAuthErrorMessage(err: any, fallback: string): string {
  const apiMessage = err?.response?.data?.message;
  if (apiMessage) return apiMessage;

  const code = err?.code as string | undefined;
  if (code && FIREBASE_ERROR_MESSAGES[code]) {
    return FIREBASE_ERROR_MESSAGES[code];
  }

  return fallback;
}

export const LoginPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [storeName, setStoreName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [resetSuccess, setResetSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [logoError, setLogoError] = useState(false);

  const { user, mfaRequired, needsOnboarding, loginWithEmail, loginWithGoogle, completeOnboarding } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResetSuccess(null);
    setLoading(true);

    try {
      const result = await loginWithEmail(email, password);
      if (!result.mfaRequired && !result.needsOnboarding) {
        navigate('/');
      }
    } catch (err: any) {
      console.error('Login error:', err);
      setError(getAuthErrorMessage(err, 'Kredensial tidak valid'));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setResetSuccess(null);
    setLoading(true);
    try {
      const result = await loginWithGoogle();
      if (!result.mfaRequired && !result.needsOnboarding) {
        navigate('/');
      }
    } catch (err: any) {
      console.error('Google Sign-In error:', err);
      setError(getAuthErrorMessage(err, err?.message || 'Gagal masuk dengan Google.'));
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!isFirebaseConfigured) return;
    setError(null);
    setResetSuccess(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Masukkan alamat email Anda terlebih dahulu untuk mengirim tautan reset password.');
      return;
    }

    setResetLoading(true);
    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
      setResetSuccess(
        `Tautan reset/atur password telah dikirim ke ${trimmedEmail}. Periksa kotak masuk atau folder spam Anda.`
      );
    } catch (err: any) {
      console.error('Password reset error:', err);
      setError(getAuthErrorMessage(err, 'Gagal mengirim email reset password.'));
    } finally {
      setResetLoading(false);
    }
  };

  const handleCompleteOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await completeOnboarding({ company_name: companyName, store_name: storeName });
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || 'Gagal menyelesaikan onboarding.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#18181B] flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex justify-center">
          {!logoError ? (
            <img
              src="/logo.png"
              alt="Chryspar"
              onError={() => setLogoError(true)}
              className="w-14 h-14 rounded-xl object-contain border border-[#27272A]"
            />
          ) : (
            <div className="w-14 h-14 rounded-xl bg-[#15803D] flex items-center justify-center text-white font-bold text-2xl">
              C
            </div>
          )}
        </div>
        <h2 className="mt-4 text-center text-3xl font-bold tracking-tight text-white">
          Chryspar Back-Office
        </h2>
        <p className="mt-2 text-center text-sm text-[#A1A1AA]">
          Masuk ke portal manajemen kasir dan inventaris toko Anda
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-6 rounded-xl sm:px-10 border border-[#E5E7EB]">
          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex items-start space-x-3 text-[#B91C1C] text-sm">
              <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {resetSuccess && (
            <div className="mb-5 p-3.5 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] flex items-start space-x-3 text-[#15803D] text-sm">
              <CheckCircle2 className="w-5 h-5 flex-shrink-0 mt-0.5" />
              <span>{resetSuccess}</span>
            </div>
          )}

          {needsOnboarding ? (
            <form className="space-y-4" onSubmit={handleCompleteOnboarding}>
              <div className="p-3 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-xs text-[#15803D]">
                Akun Google Anda terautentikasi. Lengkapi identitas bisnis untuk menyelesaikan onboarding.
              </div>
              <div>
                <label className="block text-sm font-medium text-[#18181B]">Nama Perusahaan *</label>
                <div className="mt-1 relative rounded-xl">
                  <Building2 className="h-4 w-4 absolute left-3 top-3 text-[#71717A]" />
                  <input
                    type="text"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Kopi Nusantara Group"
                    className="block w-full pl-9 pr-3 py-2 border border-[#E5E7EB] rounded-xl text-sm text-[#18181B] focus:outline-none focus:ring-2 focus:ring-[#18181B]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-[#18181B]">Nama Gerai Utama</label>
                <div className="mt-1 relative rounded-xl">
                  <Store className="h-4 w-4 absolute left-3 top-3 text-[#71717A]" />
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="Toko Utama"
                    className="block w-full pl-9 pr-3 py-2 border border-[#E5E7EB] rounded-xl text-sm text-[#18181B] focus:outline-none focus:ring-2 focus:ring-[#18181B]"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl text-sm font-semibold text-white bg-[#18181B] hover:bg-[#27272A] disabled:opacity-50 transition-colors"
              >
                {loading ? 'Menyimpan...' : 'Simpan & Lanjut ke MFA'}
              </button>
            </form>
          ) : mfaRequired ? (
            <TotpMfaPanel
              mfaAlreadyEnabled={Boolean(user?.mfa_enabled)}
              onVerified={() => navigate('/')}
            />
          ) : (
            <>
              <form className="space-y-5" onSubmit={handleSubmit}>
                <div>
                  <label className="block text-sm font-medium text-[#18181B]">Email Pemilik / Manager</label>
                  <div className="mt-1.5 relative rounded-xl">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#71717A]">
                      <Mail className="h-5 w-5" />
                    </div>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="owner@tokoanda.com"
                      className="block w-full pl-10 pr-3 py-2.5 border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] text-sm text-[#18181B]"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-sm font-medium text-[#18181B]">Password</label>
                    {isFirebaseConfigured && (
                      <button
                        type="button"
                        onClick={handleForgotPassword}
                        disabled={resetLoading || loading}
                        className="text-xs font-medium text-[#15803D] hover:underline disabled:opacity-50"
                      >
                        {resetLoading ? 'Mengirim...' : 'Lupa password?'}
                      </button>
                    )}
                  </div>
                  <div className="mt-1.5 relative rounded-xl">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#71717A]">
                      <Lock className="h-5 w-5" />
                    </div>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="block w-full pl-10 pr-3 py-2.5 border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] text-sm text-[#18181B]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full flex justify-center items-center py-2.5 px-4 border border-transparent rounded-xl text-sm font-semibold text-white bg-[#18181B] hover:bg-[#27272A] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-[#18181B] disabled:opacity-50 transition-colors"
                >
                  {loading ? (
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  ) : (
                    <>
                      <span>Masuk ke Dashboard</span>
                      <ArrowRight className="ml-2 w-4 h-4" />
                    </>
                  )}
                </button>
              </form>

              <div className="mt-4">
                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  disabled={loading}
                  className="w-full flex justify-center items-center py-2.5 px-4 border border-[#E5E7EB] rounded-xl text-sm font-semibold text-[#18181B] bg-white hover:bg-[#F9FAFB] disabled:opacity-50 transition-colors"
                >
                  <span>Masuk dengan Google</span>
                </button>
              </div>
            </>
          )}

          <div className="mt-6 pt-5 border-t border-[#E5E7EB] text-center space-y-3">
            <p className="text-xs text-[#71717A] leading-relaxed">
              Dengan melanjutkan, Anda menyetujui{' '}
              <Link to="/terms" className="font-medium text-[#15803D] hover:underline">
                Syarat &amp; Ketentuan
              </Link>{' '}
              dan{' '}
              <Link to="/privacy" className="font-medium text-[#15803D] hover:underline">
                Kebijakan Privasi
              </Link>{' '}
              Chryspar.
            </p>
            <p className="text-sm text-[#71717A]">
              Belum memiliki akun bisnis?{' '}
              <Link to="/register" className="font-semibold text-[#15803D] hover:underline">
                Daftar sekarang
              </Link>
            </p>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-center space-x-2 text-xs text-[#A1A1AA]">
          <ShieldCheck className="w-4 h-4 text-[#4ADE80]" />
          <span>Autentikasi terenkripsi &amp; verifikasi dua langkah</span>
        </div>
      </div>
    </div>
  );
};
