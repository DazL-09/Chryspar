import React, { useEffect, useState, useCallback } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Clock, Copy, Check, Link2, MessageCircle, RefreshCw, AlertCircle, Loader2 } from 'lucide-react';
import api from '../api/client';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export interface PairingCodeResponse {
  code: string;
  store_id?: string;
  expires_at: string;
  qr_payload?: string;
  reused?: boolean;
}

export interface PairingStoreTarget {
  id: string;
  name: string;
}

interface PairingCodeModalProps {
  store: PairingStoreTarget | null;
  onClose: () => void;
}

export const PairingCodeModal: React.FC<PairingCodeModalProps> = ({ store, onClose }) => {
  const [data, setData] = useState<PairingCodeResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [countdownSec, setCountdownSec] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const fetchPairingCode = useCallback(async (storeId: string, forceNew = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.post<{ success: boolean; data: PairingCodeResponse; message?: string }>(
        '/devices/pairing-codes',
        forceNew ? { store_id: storeId, force_new: true } : { store_id: storeId }
      );
      if (!res.data?.success || !res.data?.data?.code) {
        throw new Error(res.data?.message || 'Gagal membuat kode pairing.');
      }
      setData(res.data.data);
    } catch (err: any) {
      setData(null);
      setError(err?.response?.data?.message || err?.message || 'Gagal membuat kode pairing.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!store) {
      setData(null);
      setError(null);
      setCountdownSec(0);
      setCopiedCode(false);
      setCopiedLink(false);
      return;
    }
    fetchPairingCode(store.id);
  }, [store, fetchPairingCode]);

  useEffect(() => {
    if (!data?.expires_at) {
      setCountdownSec(0);
      return;
    }
    const updateCountdown = () => {
      const diff = Math.max(0, Math.floor((new Date(data.expires_at).getTime() - Date.now()) / 1000));
      setCountdownSec(diff);
    };
    updateCountdown();
    const timer = setInterval(updateCountdown, 1000);
    return () => clearInterval(timer);
  }, [data]);

  const pairingLink = data ? `${window.location.origin}/pair?code=${encodeURIComponent(data.code)}` : '';
  const whatsappText = data
    ? `Halo, gunakan link berikut untuk menghubungkan perangkat kasir ${store?.name ?? ''} ke Chryspar:\n${pairingLink}\n\nAtau masukkan kode 6-digit: ${data.code}`
    : '';
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;

  const handleCopyCode = () => {
    if (!data) return;
    navigator.clipboard?.writeText(data.code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1500);
  };

  const handleCopyLink = () => {
    if (!pairingLink) return;
    navigator.clipboard?.writeText(pairingLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1500);
  };

  return (
    <Dialog open={Boolean(store)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="border-b border-[#E5E7EB] pb-3">
          <DialogTitle>Pairing Link &amp; Kode Kasir</DialogTitle>
          <DialogDescription>{store?.name}</DialogDescription>
        </DialogHeader>

        {loading && (
          <div className="flex flex-col items-center justify-center py-10 space-y-3 text-[#71717A]">
            <Loader2 className="w-7 h-7 animate-spin text-[#18181B]" />
            <p className="text-xs">Membuat kode pairing perangkat...</p>
          </div>
        )}

        {!loading && error && (
          <div className="py-6 space-y-4 text-center">
            <div className="p-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] text-xs flex items-center justify-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
            {store && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fetchPairingCode(store.id)}
              >
                <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                Coba Lagi
              </Button>
            )}
          </div>
        )}

        {!loading && !error && data && (
          <div className="flex flex-col items-center space-y-4 py-1">
            <div className="p-3 rounded-xl border border-[#E5E7EB] bg-white">
              <QRCodeSVG value={data.qr_payload || pairingLink} size={176} level="M" />
            </div>

            <div className="text-center">
              <p className="text-[11px] uppercase tracking-wider text-[#71717A] font-semibold">Kode 6-Digit</p>
              <div className="flex items-center justify-center space-x-2 mt-1">
                <span className="text-3xl font-bold tracking-[0.25em] text-[#18181B] tabular-nums">
                  {data.code}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={handleCopyCode}
                  title="Salin Kode"
                  className="text-[#71717A] hover:text-[#15803D] hover:bg-[#F0FDF4]"
                >
                  {copiedCode ? <Check className="w-4 h-4 text-[#15803D]" /> : <Copy className="w-4 h-4" />}
                </Button>
              </div>
            </div>

            <Badge variant="warning" className="px-3 py-1">
              <Clock className="w-3.5 h-3.5 mr-1.5" />
              {countdownSec > 0
                ? `Berlaku ${Math.floor(countdownSec / 60)}:${String(countdownSec % 60).padStart(2, '0')}`
                : 'Kode kedaluwarsa'}
            </Badge>

            <div className="w-full space-y-2 pt-1">
              <label className="block text-[11px] uppercase tracking-wider text-[#71717A] font-semibold">
                Pairing Link
              </label>
              <div className="flex items-center gap-2 p-2.5 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]">
                <Link2 className="w-4 h-4 text-[#71717A] flex-shrink-0" />
                <span className="text-xs text-[#18181B] truncate flex-1 font-mono select-all">
                  {pairingLink}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCopyLink}
                  className="w-full text-xs font-semibold"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 mr-1.5 text-[#15803D]" />
                      Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 mr-1.5" />
                      Salin Link
                    </>
                  )}
                </Button>

                <Button
                  asChild
                  className="w-full bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold"
                >
                  <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                    <MessageCircle className="w-3.5 h-3.5 mr-1.5" />
                    Kirim via WhatsApp
                  </a>
                </Button>
              </div>
            </div>

            {countdownSec === 0 && store && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fetchPairingCode(store.id, true)}
                className="w-full"
              >
                <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                Buat Kode Baru
              </Button>
            )}

            <p className="text-xs text-center text-[#71717A]">
              Berlaku satu kali. Pindai QR, buka link pairing, atau masukkan 6 digit di aplikasi kasir.
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
