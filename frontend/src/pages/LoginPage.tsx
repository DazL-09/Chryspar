import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { sendPasswordResetEmail } from 'firebase/auth';
import { useAuth } from '../context/AuthContext';
import { auth, isFirebaseConfigured } from '../config/firebase';
import { TotpMfaPanel } from '../components/TotpMfaPanel';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LoadingButton } from '@/components/ui/loading-button';
import { AlertCircle, CheckCircle2 } from 'lucide-react';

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
  const [zoomOrigin, setZoomOrigin] = useState('50% 50%');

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
    <div className="grid min-h-svh lg:grid-cols-2 bg-white text-[#18181B]">
      <div className="flex flex-col gap-4 p-6 md:p-10">
        <div className="flex justify-center gap-2 md:justify-start">
          <Link to="/" className="flex items-center gap-2 font-medium">
            <img
              src="/chryspar-wordmark.webp"
              alt="Chryspar"
              className="h-7 w-auto object-contain brightness-0"
            />
          </Link>
        </div>

        <div className="flex flex-1 items-center justify-center">
          <div className={`w-full ${mfaRequired ? 'max-w-sm' : 'max-w-xs'}`}>
            <div className="flex flex-col gap-6">
              {!needsOnboarding && !mfaRequired && (
                <div className="flex flex-col items-center gap-2 text-center">
                  <h1 className="text-2xl font-bold tracking-tight text-[#18181B]">
                    Masuk ke akun Anda
                  </h1>
                  <p className="text-balance text-sm text-[#71717A]">
                    Masukkan email dan password Anda untuk masuk
                  </p>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] flex items-start gap-2.5 text-[#B91C1C] text-xs">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {resetSuccess && (
                <div className="p-3 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] flex items-start gap-2.5 text-[#15803D] text-xs">
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{resetSuccess}</span>
                </div>
              )}

              {needsOnboarding ? (
                <form className="grid gap-5" onSubmit={handleCompleteOnboarding}>
                  <div className="flex flex-col items-center gap-1.5 text-center">
                    <h1 className="text-2xl font-bold tracking-tight text-[#18181B]">
                      Lengkapi profil usaha
                    </h1>
                    <p className="text-sm text-[#71717A]">
                      Akun Google Anda terautentikasi. Isi identitas bisnis Anda.
                    </p>
                  </div>
                  <div className="grid gap-2">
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
                  <div className="grid gap-2">
                    <label htmlFor="storeName" className="text-sm font-medium text-[#18181B]">
                      Nama Gerai Utama
                    </label>
                    <Input
                      id="storeName"
                      type="text"
                      value={storeName}
                      onChange={(e) => setStoreName(e.target.value)}
                      placeholder="Toko Utama"
                    />
                  </div>
                  <LoadingButton
                    type="submit"
                    loading={loading}
                    className="w-full h-10 px-4 py-2 rounded-xl text-sm font-medium bg-[#18181B] text-white hover:bg-[#27272A] transition-colors"
                  >
                    Simpan &amp; Lanjut ke MFA
                  </LoadingButton>
                </form>
              ) : mfaRequired ? (
                <TotpMfaPanel
                  mfaAlreadyEnabled={Boolean(user?.mfa_enabled)}
                  onVerified={() => navigate('/')}
                />
              ) : (
                <div className="grid gap-6">
                  <form className="grid gap-5" onSubmit={handleSubmit}>
                    <div className="grid gap-2">
                      <label htmlFor="email" className="text-sm font-medium text-[#18181B]">
                        Email
                      </label>
                      <Input
                        id="email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="owner@tokoanda.com"
                      />
                    </div>

                    <div className="grid gap-2">
                      <div className="flex items-center">
                        <label htmlFor="password" className="text-sm font-medium text-[#18181B]">
                          Password
                        </label>
                        {isFirebaseConfigured && (
                          <button
                            type="button"
                            onClick={handleForgotPassword}
                            disabled={resetLoading || loading}
                            className="ml-auto text-sm text-[#52525B] underline-offset-4 hover:text-[#18181B] hover:underline disabled:opacity-50"
                          >
                            {resetLoading ? 'Mengirim...' : 'Lupa password?'}
                          </button>
                        )}
                      </div>
                      <Input
                        id="password"
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                      />
                    </div>

                    <LoadingButton
                      type="submit"
                      loading={loading}
                      className="w-full h-10 px-4 py-2 rounded-xl text-sm font-medium bg-[#18181B] text-white hover:bg-[#27272A] transition-colors"
                    >
                      Masuk
                    </LoadingButton>
                  </form>

                  <div className="relative text-center text-sm after:absolute after:inset-0 after:top-1/2 after:z-0 after:flex after:items-center after:border-t after:border-[#E5E7EB]">
                    <span className="relative z-10 bg-white px-2 text-[#71717A]">
                      Atau lanjutkan dengan
                    </span>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleGoogleLogin}
                    disabled={loading}
                    className="w-full"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" className="w-4 h-4 mr-2">
                      <path
                        d="M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z"
                        fill="currentColor"
                      />
                    </svg>
                    Masuk dengan Google
                  </Button>
                </div>
              )}

              <div className="text-center text-sm text-[#71717A] space-y-3">
                <p>
                  Belum punya akun?{' '}
                  <Link to="/register" className="text-[#18181B] underline underline-offset-4 font-medium">
                    Daftar
                  </Link>
                </p>
                <p className="text-xs leading-relaxed">
                  Dengan melanjutkan, Anda menyetujui{' '}
                  <Link to="/terms" className="underline underline-offset-4 hover:text-[#18181B]">
                    Syarat &amp; Ketentuan
                  </Link>{' '}
                  dan{' '}
                  <Link to="/privacy" className="underline underline-offset-4 hover:text-[#18181B]">
                    Kebijakan Privasi
                  </Link>
                  .
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div
        className="relative hidden bg-[#F5F5F5] lg:flex lg:items-center lg:justify-center border-l border-[#E5E7EB] p-6 overflow-hidden group cursor-zoom-in"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const x = ((e.clientX - rect.left) / rect.width) * 100;
          const y = ((e.clientY - rect.top) / rect.height) * 100;
          setZoomOrigin(`${x.toFixed(1)}% ${y.toFixed(1)}%`);
        }}
        onMouseLeave={() => setZoomOrigin('50% 50%')}
      >
        <img
          src="/login-showcase.webp"
          alt="Chryspar POS"
          style={{ transformOrigin: zoomOrigin }}
          className="max-h-[92vh] max-w-full w-auto h-auto object-contain transition-transform duration-300 ease-out group-hover:scale-[1.85]"
        />
      </div>
    </div>
  );
};
