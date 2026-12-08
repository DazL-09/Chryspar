import React, { useState, useEffect } from 'react';
import api from '../api/client';
import { Store, Plus, CheckCircle, AlertCircle, X, MapPin, Phone, QrCode, Copy, Clock } from 'lucide-react';

interface StoreItem {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  is_default: boolean;
  staff_count: string;
  created_at: string;
}

export const StorePage: React.FC = () => {
  const [stores, setStores] = useState<StoreItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ name: '', address: '', phone: '' });
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [pairingModal, setPairingModal] = useState<{
    storeName: string;
    code: string;
    expires_at: string;
    qr_payload: string;
  } | null>(null);
  const [pairingLoadingId, setPairingLoadingId] = useState<string | null>(null);
  const [countdownSec, setCountdownSec] = useState<number>(0);

  useEffect(() => {
    if (!pairingModal) {
      setCountdownSec(0);
      return;
    }
    const updateCountdown = () => {
      const diff = Math.max(0, Math.floor((new Date(pairingModal.expires_at).getTime() - Date.now()) / 1000));
      setCountdownSec(diff);
    };
    updateCountdown();
    const timer = setInterval(updateCountdown, 1000);
    return () => clearInterval(timer);
  }, [pairingModal]);

  const handleGeneratePairingCode = async (store: StoreItem) => {
    try {
      setPairingLoadingId(store.id);
      const res = await api.post('/devices/pairing-codes', { store_id: store.id });
      if (res.data.success) {
        setPairingModal({
          storeName: store.name,
          code: res.data.data.code,
          expires_at: res.data.data.expires_at,
          qr_payload: res.data.data.qr_payload,
        });
      }
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Gagal membuat kode pairing kasir.',
      });
    } finally {
      setPairingLoadingId(null);
    }
  };

  const fetchStores = async () => {
    try {
      setLoading(true);
      const res = await api.get('/stores');
      if (res.data.success) {
        setStores(res.data.data);
      }
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStores();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;

    try {
      const res = await api.post('/stores', form);
      if (res.data.success) {
        setMessage({ type: 'success', text: 'Gerai / Cabang baru berhasil ditambahkan.' });
        setForm({ name: '', address: '', phone: '' });
        fetchStores();
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Gagal menambahkan toko.' });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Gerai & Cabang Toko</h1>
        <p className="text-sm text-gray-500">Kelola gerai fisik usaha Anda di bawah satu tenant perusahaan.</p>
      </div>

      {message && (
        <div
          className={`p-4 rounded-xl flex items-center justify-between text-sm ${
            message.type === 'success' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'
          }`}
        >
          <div className="flex items-center space-x-2">
            {message.type === 'success' ? <CheckCircle className="w-5 h-5 text-emerald-600" /> : <AlertCircle className="w-5 h-5 text-red-600" />}
            <span>{message.text}</span>
          </div>
          <button onClick={() => setMessage(null)} className="text-gray-400 hover:text-gray-600">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm h-fit">
          <h2 className="text-base font-bold text-gray-900 mb-3 flex items-center">
            <Plus className="w-4 h-4 mr-1.5 text-emerald-600" /> Tambah Cabang Toko
          </h2>
          <form onSubmit={handleCreate} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold uppercase text-gray-700">Nama Toko *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Contoh: Cabang Dago, Cabang Sudirman"
                className="mt-1 block w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-gray-700">Alamat Fisik</label>
              <textarea
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Jl. Merdeka No. 10..."
                rows={2}
                className="mt-1 block w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-gray-700">No. Telepon</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="08123456789"
                className="mt-1 block w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold shadow-sm transition-colors"
            >
              Simpan Cabang
            </button>
          </form>
        </div>

        <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {loading ? (
            <div className="col-span-2 text-center py-10 text-gray-500">Memuat data cabang...</div>
          ) : (
            stores.map((s) => (
              <div key={s.id} className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm relative">
                {s.is_default && (
                  <span className="absolute top-4 right-4 px-2 py-0.5 text-[10px] font-bold rounded-full bg-emerald-100 text-emerald-800">
                    GERAI UTAMA
                  </span>
                )}
                <div className="flex items-center space-x-2 text-emerald-700 font-bold text-base mb-2">
                  <Store className="w-5 h-5" />
                  <span>{s.name}</span>
                </div>
                {s.address && (
                  <div className="flex items-start text-xs text-gray-500 mb-1">
                    <MapPin className="w-3.5 h-3.5 mr-1 mt-0.5 flex-shrink-0 text-gray-400" />
                    <span>{s.address}</span>
                  </div>
                )}
                {s.phone && (
                  <div className="flex items-center text-xs text-gray-500 mb-2">
                    <Phone className="w-3.5 h-3.5 mr-1 flex-shrink-0 text-gray-400" />
                    <span>{s.phone}</span>
                  </div>
                )}
                <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
                  <span>{s.staff_count} kasir bertugas</span>
                  <span className="text-[11px] text-gray-400">
                    Dibuat: {new Date(s.created_at).toLocaleDateString('id-ID')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleGeneratePairingCode(s)}
                  disabled={pairingLoadingId === s.id}
                  className="mt-3 w-full inline-flex items-center justify-center px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  <QrCode className="w-4 h-4 mr-1.5" />
                  {pairingLoadingId === s.id ? 'Membuat Kode...' : 'Buat Kode Pairing Kasir'}
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {pairingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-gray-900">Kode Pairing Kasir</h2>
                <p className="text-xs text-gray-500">{pairingModal.storeName}</p>
              </div>
              <button onClick={() => setPairingModal(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col items-center space-y-3 py-2">
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(pairingModal.qr_payload)}`}
                alt="QR Pairing Kasir"
                className="w-44 h-44 rounded-xl border border-gray-200 p-2 bg-white"
              />
              <div className="text-center">
                <p className="text-[11px] uppercase tracking-wider text-gray-400 font-semibold">Kode 6-Digit</p>
                <div className="flex items-center justify-center space-x-2 mt-1">
                  <span className="text-3xl font-mono font-bold tracking-[0.25em] text-gray-900">
                    {pairingModal.code}
                  </span>
                  <button
                    type="button"
                    onClick={() => navigator.clipboard?.writeText(pairingModal.code)}
                    title="Salin Kode"
                    className="p-1.5 text-gray-500 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg"
                  >
                    <Copy className="w-4 h-4" />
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
      )}
    </div>
  );
};
