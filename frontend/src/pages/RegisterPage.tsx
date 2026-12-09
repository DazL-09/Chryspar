import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { TotpMfaPanel } from '../components/TotpMfaPanel';
import { Building2, Store, User, Mail, Lock, ArrowRight, AlertCircle, CheckCircle2 } from 'lucide-react';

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
  const [logoError, setLogoError] = useState(false);

  const { user, mfaRequired, registerOwnerWithEmail } = useAuth();
  const navigate = useNavigate();

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (formData.password.length < 8) {
      setError('Password minimal 8 karakter (disarankan minimal 12 karakter sesuai OWASP ASVS V2.1).');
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

  return (
    <div className="min-h-screen bg-[#18181B] flex flex-col justify-center py-10 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-lg">
        <div className="flex justify-center">
          {!logoError ? (
            <img
              src="/logo.webp"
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
          Registrasi Bisnis Baru
        </h2>
        <p className="mt-2 text-center text-sm text-[#A1A1AA]">
          Buat akun Owner, perusahaan, dan gerai utama Anda secara serentak
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-lg">
        <div className="bg-white py-8 px-6 rounded-xl sm:px-10 border border-[#E5E7EB]">
          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex items-start space-x-3 text-[#B91C1C] text-sm">
              <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {mfaRequired ? (
            <TotpMfaPanel
              mfaAlreadyEnabled={Boolean(user?.mfa_enabled)}
              onVerified={() => navigate('/')}
            />
          ) : (
            <form className="space-y-4" onSubmit={handleSubmit}>
              <div className="bg-[#F0FDF4] p-4 rounded-xl border border-[#BBF7D0] mb-4">
                <div className="flex items-center space-x-2 text-[#15803D] font-semibold text-sm mb-3">
                  <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                  <span>Identitas Badan Usaha & Gerai</span>
                </div>
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#18181B] uppercase tracking-wide">
                      Nama Perusahaan / Bisnis (Company) *
                    </label>
                    <div className="mt-1 relative rounded-xl">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#71717A]">
                        <Building2 className="h-4 w-4" />
                      </div>
                      <input
                        type="text"
                        name="company_name"
                        required
                        value={formData.company_name}
                        onChange={handleChange}
                        placeholder="Contoh: Kopi Nusantara Group"
                        className="block w-full pl-9 pr-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#18181B] uppercase tracking-wide">
                      Nama Toko Pertama (Store)
                    </label>
                    <div className="mt-1 relative rounded-xl">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#71717A]">
                        <Store className="h-4 w-4" />
                      </div>
                      <input
                        type="text"
                        name="store_name"
                        value={formData.store_name}
                        onChange={handleChange}
                        placeholder="Toko Utama (default)"
                        className="block w-full pl-9 pr-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]"
                      />
                    </div>
                    <p className="mt-1 text-[11px] text-[#71717A]">Kosongkan bila ingin menggunakan nama default "Toko Utama".</p>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#18181B]">Nama Lengkap Pemilik (Owner) *</label>
                <div className="mt-1 relative rounded-xl">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#71717A]">
                    <User className="h-4 w-4" />
                  </div>
                  <input
                    type="text"
                    name="name"
                    required
                    value={formData.name}
                    onChange={handleChange}
                    placeholder="Budi Santoso"
                    className="block w-full pl-9 pr-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#18181B]">Email Login *</label>
                <div className="mt-1 relative rounded-xl">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#71717A]">
                    <Mail className="h-4 w-4" />
                  </div>
                  <input
                    type="email"
                    name="email"
                    required
                    value={formData.email}
                    onChange={handleChange}
                    placeholder="owner@kopinusantara.com"
                    className="block w-full pl-9 pr-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#18181B]">Password *</label>
                <div className="mt-1 relative rounded-xl">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#71717A]">
                    <Lock className="h-4 w-4" />
                  </div>
                  <input
                    type="password"
                    name="password"
                    required
                    minLength={8}
                    value={formData.password}
                    onChange={handleChange}
                    placeholder="Minimal 12 karakter (atau >= 8 karakter kuat)"
                    className="block w-full pl-9 pr-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 flex justify-center items-center py-2.5 px-4 border border-transparent rounded-xl text-sm font-semibold text-white bg-[#18181B] hover:bg-[#27272A] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-[#18181B] disabled:opacity-50 transition-colors"
              >
                {loading ? (
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                ) : (
                  <>
                    <span>Buat Akun Bisnis & Setup MFA</span>
                    <ArrowRight className="ml-2 w-4 h-4" />
                  </>
                )}
              </button>
            </form>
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
              Sudah terdaftar?{' '}
              <Link to="/login" className="font-semibold text-[#15803D] hover:underline">
                Masuk di sini
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
