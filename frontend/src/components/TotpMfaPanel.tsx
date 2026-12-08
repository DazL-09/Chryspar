import React, { useEffect, useState } from 'react';
import { ShieldCheck, KeyRound, AlertCircle } from 'lucide-react';
import { MfaSetupData, useAuth } from '../context/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';

interface TotpMfaPanelProps {
  mfaAlreadyEnabled?: boolean;
  onVerified: () => void;
}

export const TotpMfaPanel: React.FC<TotpMfaPanelProps> = ({ mfaAlreadyEnabled = false, onVerified }) => {
  const { setupTotpMfa, verifyTotpMfa } = useAuth();
  const [setupData, setSetupData] = useState<MfaSetupData | null>(null);
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!mfaAlreadyEnabled) {
      setupTotpMfa()
        .then(setSetupData)
        .catch(() => setError('Gagal menyiapkan TOTP MFA. Coba lagi.'));
    }
  }, [mfaAlreadyEnabled]);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await verifyTotpMfa(code.trim());
      onVerified();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Kode TOTP tidak valid. Periksa sinkronisasi waktu perangkat.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="bg-emerald-50 border-emerald-200 shadow-none">
        <CardContent className="p-4 flex items-start space-x-3">
          <ShieldCheck className="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-emerald-900">
            <p className="font-semibold">Verifikasi TOTP MFA (Owner / Manager)</p>
            <p className="text-xs text-emerald-700 mt-0.5">
              {mfaAlreadyEnabled
                ? 'Masukkan kode 6 digit dari aplikasi Authenticator.'
                : 'Tambahkan secret ke Google Authenticator atau Authy, lalu masukkan kode 6 digit.'}
            </p>
          </div>
        </CardContent>
      </Card>

      {setupData && (
        <Card className="bg-slate-50 border-slate-200 shadow-none">
          <CardContent className="p-3.5 space-y-2">
            <div className="text-xs font-semibold text-slate-600 uppercase">TOTP Secret Key</div>
            <code className="block text-sm font-mono bg-white p-2 rounded border border-slate-200 select-all break-all text-slate-800">
              {setupData.secret}
            </code>
            <div className="text-[11px] text-slate-500 break-all">
              URI: <span className="font-mono">{setupData.otpauth_url}</span>
            </div>
          </CardContent>
        </Card>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-start space-x-2 text-red-700 text-sm">
          <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleVerify} className="space-y-3">
        <div>
          <label className="block text-sm font-medium text-gray-700">Kode TOTP (6 Digit)</label>
          <div className="mt-1 relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
              <KeyRound className="h-4 w-4" />
            </div>
            <Input
              type="text"
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              placeholder="123456"
              className="pl-9 py-2.5 h-10 tracking-widest font-mono"
            />
          </div>
        </div>

        <Button type="submit" disabled={loading || code.length !== 6} className="w-full h-10 font-semibold">
          {loading ? 'Memverifikasi...' : 'Verifikasi & Masuk'}
        </Button>
      </form>
    </div>
  );
};
