import React, { useEffect, useState, useCallback } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Clock, Copy, Check, MessageCircle, RefreshCw, AlertCircle, Loader2 } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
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
  id?: string;
  code: string;
  store_id?: string;
  target_user_id?: string | null;
  expires_at: string;
  qr_payload?: string;
  reused?: boolean;
}

export interface PairingStoreTarget {
  id: string;
  name: string;
}

export interface PairingTargetUser {
  id: string;
  name: string;
}

interface PairingCodeModalProps {
  store: PairingStoreTarget | null;
  targetUser?: PairingTargetUser | null;
  onClose: () => void;
}

const pairingCache = new Map<string, PairingCodeResponse>();

export const PairingCodeModal: React.FC<PairingCodeModalProps> = ({ store, targetUser, onClose }) => {
  const { user } = useAuth();
  const targetUserId = targetUser?.id ?? null;
  const cacheKey = `${user?.id || 'current'}:${targetUserId || 'generic'}`;
  const [data, setData] = useState<PairingCodeResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [countdownSec, setCountdownSec] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);

  const fetchPairingCode = useCallback(async (storeId: string, forceNew = false) => {
    if (!forceNew) {
      const cached = pairingCache.get(cacheKey);
      if (cached && cached.store_id === storeId && new Date(cached.expires_at).getTime() > Date.now() + 5000) {
        setData(cached);
        setError(null);
        return;
      }
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.post<{ success: boolean; data: PairingCodeResponse; message?: string }>(
        '/devices/pairing-codes',
        targetUserId ? { store_id: storeId, target_user_id: targetUserId } : { store_id: storeId }
      );
      if (!res.data?.success || !res.data?.data?.code) {
        throw new Error(res.data?.message || 'Gagal membuat pairing link.');
      }
      pairingCache.set(cacheKey, res.data.data);
      setData(res.data.data);
    } catch (err: any) {
      setData(null);
      setError(err?.response?.data?.message || err?.message || 'Gagal membuat pairing link.');
    } finally {
      setLoading(false);
    }
  }, [cacheKey, targetUserId]);

  useEffect(() => {
    if (!store) {
      setData(null);
      setError(null);
      setCountdownSec(0);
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

  useEffect(() => {
    if (!store || !data?.id) return;
    if (new Date(data.expires_at).getTime() <= Date.now()) return;

    let cancelled = false;
    const checkStatus = async () => {
      try {
        const res = await api.get<{ success: boolean; data?: { used_at: string | null; pin_setup_at?: string | null } }>(
          `/devices/pairing-codes/${data.id}`
        );
        const done = targetUserId ? Boolean(res.data?.data?.pin_setup_at) : Boolean(res.data?.data?.used_at);
        if (!cancelled && res.data?.success && done) {
          pairingCache.delete(cacheKey);
          onClose();
        }
      } catch {
      }
    };

    checkStatus();
    const timer = setInterval(checkStatus, 2500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [store, data?.id, data?.expires_at, cacheKey, targetUserId, onClose]);

  const pairingLink = data ? `${window.location.origin}/p/${encodeURIComponent(data.code)}` : '';
  const whatsappText = data
    ? targetUser
      ? `Halo ${targetUser.name}, buka link berikut di perangkat kasir ${store?.name ?? ''} untuk membuat PIN 6-digit Anda sendiri (berlaku 5 menit, satu kali pakai):\n${pairingLink}`
      : `Halo, buka link berikut di perangkat kasir ${store?.name ?? ''} untuk menghubungkan ke Chryspar:\n${pairingLink}`
    : '';
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;

  const handleCopyLink = () => {
    if (!pairingLink) return;
    navigator.clipboard?.writeText(pairingLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1500);
  };

  return (
    <Dialog open={Boolean(store)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md overflow-hidden">
        <DialogHeader className="border-b border-[#E5E7EB] pb-3">
          <DialogTitle>{targetUser ? 'Link Aktivasi PIN Kasir' : 'Pairing Link Kasir'}</DialogTitle>
          <DialogDescription>{targetUser ? `${targetUser.name} — ${store?.name ?? ''}` : store?.name}</DialogDescription>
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
                onClick={() => fetchPairingCode(store.id, true)}
              >
                <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                Coba Lagi
              </Button>
            )}
          </div>
        )}

        {!loading && !error && data && (
          <div className="flex flex-col items-center space-y-4 py-1 min-w-0 w-full">
            <div className="p-3 rounded-xl border border-[#E5E7EB] bg-white">
              <QRCodeSVG value={data.qr_payload || pairingLink} size={176} level="M" />
            </div>

            <Badge variant="warning" className="px-3 py-1">
              <Clock className="w-3.5 h-3.5 mr-1.5" />
              {countdownSec > 0
                ? `Berlaku ${Math.floor(countdownSec / 60)}:${String(countdownSec % 60).padStart(2, '0')}`
                : 'Link kedaluwarsa'}
            </Badge>

            <div className="w-full min-w-0 space-y-2 pt-1">
              <div className="grid grid-cols-2 gap-2">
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
                Buat Link Baru
              </Button>
            )}

            <p className="text-xs text-center text-[#71717A]">
              {targetUser
                ? 'Berlaku 5 menit, satu kali pakai, khusus staf ini. Staf akan langsung diminta membuat PIN 6-digit miliknya sendiri setelah membuka link.'
                : 'Berlaku satu kali. Pindai QR atau buka Pairing Link di perangkat kasir.'}
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
