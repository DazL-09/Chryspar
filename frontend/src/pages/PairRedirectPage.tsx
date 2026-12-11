import React, { useState } from 'react';
import { useSearchParams, useParams, Navigate, Link } from 'react-router-dom';
import { Smartphone, Copy, Check, ExternalLink, AlertCircle, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';

export const PairRedirectPage: React.FC = () => {
  const { token: paramToken } = useParams<{ token?: string }>();
  const [searchParams] = useSearchParams();
  const isRootTokenRoute = paramToken !== undefined;
  const code = (paramToken || searchParams.get('code') || '').trim();
  const [copiedLink, setCopiedLink] = useState(false);

  if (isRootTokenRoute && !/^[A-Za-z0-9_-]{24,128}$/.test(code)) {
    return <Navigate to="/" replace />;
  }

  const deepLink = code ? `chryspar://pair?code=${encodeURIComponent(code)}` : '';
  const currentLink = window.location.href;
  const appDownloadUrl = (import.meta.env.VITE_APP_DOWNLOAD_URL || '').trim();

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(currentLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1500);
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md bg-white rounded-2xl border border-[#E5E7EB] p-6 sm:p-8 space-y-6 shadow-sm">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#F0FDF4] border border-[#BBF7D0] flex items-center justify-center text-[#15803D]">
            <Smartphone className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-bold text-[#18181B] tracking-tight">Hubungkan Perangkat Kasir</h1>
            <p className="text-xs text-[#71717A]">
              Buka link ini di perangkat kasir yang sudah terpasang aplikasi Chryspar POS.
            </p>
          </div>
        </div>

        {!code ? (
          <div className="p-4 rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] text-xs flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>
              Kode pairing tidak ditemukan pada tautan ini. Minta admin toko untuk mengirim ulang Pairing Link.
            </span>
          </div>
        ) : (
          <div className="space-y-4">
            <Button
              asChild
              className="w-full h-11 bg-[#18181B] hover:bg-[#27272A] text-white font-semibold text-sm"
            >
              <a href={deepLink}>
                <ExternalLink className="w-4 h-4 mr-2" />
                Buka di Aplikasi Chryspar
              </a>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={handleCopyLink}
              className="w-full h-10 text-xs font-semibold"
            >
              {copiedLink ? (
                <>
                  <Check className="w-4 h-4 mr-1.5 text-[#15803D]" />
                  Link Pairing Tersalin
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 mr-1.5" />
                  Salin Link Pairing
                </>
              )}
            </Button>
          </div>
        )}

        {appDownloadUrl && (
          <div className="pt-4 border-t border-[#E5E7EB] space-y-2.5 text-center">
            <p className="text-xs text-[#71717A]">Belum punya aplikasi Chryspar POS di perangkat ini?</p>
            <Button
              asChild
              variant="outline"
              className="w-full h-10 text-xs font-semibold border-[#E5E7EB]"
            >
              <a href={appDownloadUrl} target="_blank" rel="noopener noreferrer">
                <Download className="w-4 h-4 mr-1.5" />
                Unduh Aplikasi Chryspar POS
              </a>
            </Button>
          </div>
        )}

        <div className="pt-2 text-center">
          <Link to="/login" className="text-xs text-[#71717A] hover:text-[#18181B] underline underline-offset-4">
            Masuk ke Dashboard Admin
          </Link>
        </div>
      </div>
    </div>
  );
};
