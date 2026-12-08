import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Clock, Copy, Check } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export interface PairingCodeData {
  storeName: string;
  code: string;
  expires_at: string;
  qr_payload: string;
}

interface PairingCodeModalProps {
  data: PairingCodeData | null;
  onClose: () => void;
}

export const PairingCodeModal: React.FC<PairingCodeModalProps> = ({ data, onClose }) => {
  const [countdownSec, setCountdownSec] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!data) {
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

  const handleCopy = () => {
    if (!data) return;
    navigator.clipboard?.writeText(data.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Dialog open={Boolean(data)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader className="border-b border-[#E5E7EB] pb-3">
          <DialogTitle>Kode Pairing Kasir</DialogTitle>
          <DialogDescription>{data?.storeName}</DialogDescription>
        </DialogHeader>

        {data && (
          <div className="flex flex-col items-center space-y-3 py-2">
            <div className="p-3 rounded-xl border border-[#E5E7EB] bg-white">
              <QRCodeSVG value={data.qr_payload} size={180} level="M" />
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
                  onClick={handleCopy}
                  title="Salin Kode"
                  className="text-[#71717A] hover:text-[#15803D] hover:bg-[#F0FDF4]"
                >
                  {copied ? <Check className="w-4 h-4 text-[#15803D]" /> : <Copy className="w-4 h-4" />}
                </Button>
              </div>
            </div>
            <Badge variant="warning" className="px-3 py-1">
              <Clock className="w-3.5 h-3.5 mr-1.5" />
              {countdownSec > 0
                ? `Berlaku ${Math.floor(countdownSec / 60)}:${String(countdownSec % 60).padStart(2, '0')}`
                : 'Kode kedaluwarsa'}
            </Badge>
            <p className="text-xs text-center text-muted-foreground">
              Berlaku satu kali. Pindai QR atau masukkan 6 digit di aplikasi kasir.
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
