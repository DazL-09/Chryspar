import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { TotpMfaPanel } from '../components/TotpMfaPanel';
import { AuthShowcasePanel } from '@/components/AuthShowcasePanel';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LoadingButton } from '@/components/ui/loading-button';
import { AlertCircle } from 'lucide-react';

export const RegisterPage: React.FC = () => {
  const [formData, setFormData] = useState({
    company_name: '',
    store_name: '',
    name: '',
    email: '',
    password: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const { user, mfaRequired, registerOwnerWithEmail, loginWithGoogle } = useAuth();
  const navigate = useNavigate();

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (formData.password.length < 8) {
      setError('Password minimal 8 karakter.');
      return;
    }

    setLoading(true);
    try {
      const result = await registerOwnerWithEmail(formData);
      if (!result.mfaRequired) {
        navigate('/');
      }
    } catch (err: any) {
      console.error('Registration error:', err);
      const msg = err.response?.data?.message || err.message || 'Registrasi gagal. Silakan coba kembali.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignup = async () => {
    setError(null);
    setLoading(true);
    try {
      const result = await loginWithGoogle();
      if (result.needsOnboarding) {
        navigate('/login');
        return;
      }
      if (!result.mfaRequired) {
        navigate('/');
      }
    } catch (err: any) {
      console.error('Google Sign-Up error:', err);
      setError(err.response?.data?.message || err.message || 'Gagal mendaftar dengan Google.');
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
          <div className="w-full max-w-sm">
            <div className="flex flex-col gap-6">
              {!mfaRequired && (
                <div className="flex flex-col items-center gap-2 text-center">
                  <h1 className="text-2xl font-bold tracking-tight text-[#18181B]">
                    Buat akun usaha
                  </h1>
                  <p className="text-balance text-sm text-[#71717A]">
                    Isi data usaha dan akun Anda untuk mulai
                  </p>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] flex items-start gap-2.5 text-[#B91C1C] text-xs">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {mfaRequired ? (
                <TotpMfaPanel
                  mfaAlreadyEnabled={Boolean(user?.mfa_enabled)}
                  onVerified={() => navigate('/')}
                />
              ) : (
                <div className="grid gap-6">
                  <form className="grid gap-4" onSubmit={handleSubmit}>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="grid gap-1.5">
                        <label htmlFor="company_name" className="text-sm font-medium text-[#18181B]">
                          Nama Usaha *
                        </label>
                        <Input
                          id="company_name"
                          type="text"
                          name="company_name"
                          required
                          value={formData.company_name}
                          onChange={handleChange}
                          placeholder="Kopi Nusantara"
                        />
                      </div>
                      <div className="grid gap-1.5">
                        <label htmlFor="store_name" className="text-sm font-medium text-[#18181B]">
                          Gerai Utama
                        </label>
                        <Input
                          id="store_name"
                          type="text"
                          name="store_name"
                          value={formData.store_name}
                          onChange={handleChange}
                          placeholder="Toko Utama"
                        />
                      </div>
                    </div>

                    <div className="grid gap-1.5">
                      <label htmlFor="name" className="text-sm font-medium text-[#18181B]">
                        Nama Lengkap *
                      </label>
                      <Input
                        id="name"
                        type="text"
                        name="name"
                        required
                        value={formData.name}
                        onChange={handleChange}
                        placeholder="Budi Santoso"
                      />
                    </div>

                    <div className="grid gap-1.5">
                      <label htmlFor="email" className="text-sm font-medium text-[#18181B]">
                        Email *
                      </label>
                      <Input
                        id="email"
                        type="email"
                        name="email"
                        required
                        value={formData.email}
                        onChange={handleChange}
                        placeholder="owner@kopinusantara.com"
                      />
                    </div>

                    <div className="grid gap-1.5">
                      <label htmlFor="password" className="text-sm font-medium text-[#18181B]">
                        Password *
                      </label>
                      <Input
                        id="password"
                        type="password"
                        name="password"
                        required
                        minLength={8}
                        value={formData.password}
                        onChange={handleChange}
                        placeholder="Minimal 8 karakter"
                      />
                    </div>

                    <LoadingButton
                      type="submit"
                      loading={loading}
                      className="w-full h-10 px-4 py-2 rounded-xl text-sm font-medium bg-[#18181B] text-white hover:bg-[#27272A] transition-colors mt-1"
                    >
                      Daftar Sekarang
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
                    onClick={handleGoogleSignup}
                    disabled={loading}
                    className="w-full"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" className="w-4 h-4 mr-2">
                      <path
                        d="M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z"
                        fill="currentColor"
                      />
                    </svg>
                    Daftar dengan Google
                  </Button>
                </div>
              )}

              <div className="text-center text-sm text-[#71717A] space-y-3">
                <p>
                  Sudah punya akun?{' '}
                  <Link to="/login" className="text-[#18181B] underline underline-offset-4 font-medium">
                    Masuk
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

      <AuthShowcasePanel src="/register-showcase.webp" alt="Chryspar SaaS Showcase" />
    </div>
  );
};
