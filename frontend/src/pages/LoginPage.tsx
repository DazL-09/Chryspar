import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { TotpMfaPanel } from '../components/TotpMfaPanel';
import { Lock, Mail, ArrowRight, AlertCircle, ShieldCheck, Building2, Store } from 'lucide-react';

export const LoginPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [storeName, setStoreName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [logoError, setLogoError] = useState(false);

  const { user, mfaRequired, needsOnboarding, loginWithEmail, loginWithGoogle, completeOnboarding } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const result = await loginWithEmail(email, password);
      if (!result.mfaRequired && !result.needsOnboarding) {
        navigate('/');
      }
    } catch (err: any) {
      console.error('Login error:', err);
      const msg = err.response?.data?.message || 'Kredensial tidak valid';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setLoading(true);
    try {
      const result = await loginWithGoogle();
      if (!result.mfaRequired && !result.needsOnboarding) {
        navigate('/');
      }
    } catch (err: any) {
      console.error('Google Sign-In error:', err);
      setError(err.response?.data?.message || err.message || 'Gagal masuk dengan Google.');
    } finally {
      setLoading(false);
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
    <div className="min-h-screen bg-slate-900 flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex justify-center">
          {!logoError ? (
            <img
              src="/logo.png"
              alt="Chryspar"
              onError={() => setLogoError(true)}
              className="w-14 h-14 rounded-2xl object-contain shadow-xl shadow-emerald-500/25"
            />
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center shadow-xl shadow-emerald-500/25 text-white font-extrabold text-2xl">
              C
            </div>
          )}
        </div>
        <h2 className="mt-4 text-center text-3xl font-extrabold tracking-tight text-white">
          Chryspar Back-Office
        </h2>
        <p className="mt-2 text-center text-sm text-slate-400">
          Masuk ke portal manajemen kasir dan inventaris toko Anda
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-6 shadow-2xl rounded-2xl sm:px-10 border border-slate-100">
          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start space-x-3 text-red-700 text-sm">
              <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {needsOnboarding ? (
            <form className="space-y-4" onSubmit={handleCompleteOnboarding}>
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                Akun Google Anda terautentikasi. Lengkapi identitas bisnis untuk menyelesaikan onboarding.
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Nama Perusahaan *</label>
                <div className="mt-1 relative rounded-lg shadow-sm">
                  <Building2 className="h-4 w-4 absolute left-3 top-3 text-gray-400" />
                  <input
                    type="text"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Kopi Nusantara Group"
                    className="block w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Nama Gerai Utama</label>
                <div className="mt-1 relative rounded-lg shadow-sm">
                  <Store className="h-4 w-4 absolute left-3 top-3 text-gray-400" />
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="Toko Utama"
                    className="block w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50"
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
                  <label className="block text-sm font-medium text-gray-700">Email Pemilik / Manager</label>
                  <div className="mt-1.5 relative rounded-lg shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                      <Mail className="h-5 w-5" />
                    </div>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="owner@tokoanda.com"
                      className="block w-full pl-10 pr-3 py-2.5 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">Password</label>
                  <div className="mt-1.5 relative rounded-lg shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                      <Lock className="h-5 w-5" />
                    </div>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="block w-full pl-10 pr-3 py-2.5 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 text-sm"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full flex justify-center items-center py-2.5 px-4 border border-transparent rounded-lg shadow-md text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-emerald-500 disabled:opacity-50 transition-colors"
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
                  className="w-full flex justify-center items-center py-2.5 px-4 border border-gray-300 rounded-lg shadow-sm text-sm font-semibold text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50 transition-colors"
                >
                  <span>Masuk dengan Google</span>
                </button>
              </div>
            </>
          )}

          <div className="mt-6 pt-5 border-t border-gray-100 text-center space-y-3">
            <p className="text-xs text-gray-500 leading-relaxed">
              Dengan melanjutkan, Anda menyetujui{' '}
              <Link to="/terms" className="font-medium text-emerald-600 hover:underline">
                Syarat &amp; Ketentuan
              </Link>{' '}
              dan{' '}
              <Link to="/privacy" className="font-medium text-emerald-600 hover:underline">
                Kebijakan Privasi
              </Link>{' '}
              Chryspar.
            </p>
            <p className="text-sm text-gray-600">
              Belum memiliki akun bisnis?{' '}
              <Link to="/register" className="font-semibold text-emerald-600 hover:text-emerald-500">
                Daftar sekarang
              </Link>
            </p>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-center space-x-2 text-xs text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Firebase Auth + TOTP MFA + Multi-Tenant Isolation</span>
        </div>
      </div>
    </div>
  );
};
