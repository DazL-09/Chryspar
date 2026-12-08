import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Clock, Copy, X, Check } from 'lucide-react';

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

  if (!data) return null;

  const handleCopy = () => {
    navigator.clipboard?.writeText(data.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
          <div>
            <h2 className="text-base font-bold text-gray-900">Kode Pairing Kasir</h2>
            <p className="text-xs text-gray-500">{data.storeName}</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-col items-center space-y-3 py-2">
          <div className="p-3 rounded-xl border border-gray-200 bg-white">
            <QRCodeSVG value={data.qr_payload} size={180} level="M" />
          </div>
          <div className="text-center">
            <p className="text-[11px] uppercase tracking-wider text-gray-400 font-semibold">Kode 6-Digit</p>
            <div className="flex items-center justify-center space-x-2 mt-1">
              <span className="text-3xl font-mono font-bold tracking-[0.25em] text-gray-900">
                {data.code}
              </span>
              <button
                type="button"
                onClick={handleCopy}
                title="Salin Kode"
                className="p-1.5 text-gray-500 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div className="inline-flex items-center px-3 py-1 rounded-full bg-amber-50 text-amber-800 text-xs font-semibold">
            <Clock className="w-3.5 h-3.5 mr-1.5" />
            {countdownSec > 0
              ? `Berlaku ${Math.floor(countdownSec / 60)}:${String(countdownSec % 60).padStart(2, '0')}`
              : 'Kode kedaluwarsa'}
          </div>
          <p className="text-xs text-center text-gray-500">
            Kode ini hanya berlaku satu kali. Scan QR atau masukkan 6 digit di aplikasi POS kasir.
          </p>
        </div>
      </div>
    </div>
  );
};
