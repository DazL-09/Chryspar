import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import api from '@/api/client';
import { formatRupiah } from '@/lib/utils';
import { LoadingButton } from '@/components/ui/loading-button';
import type { Product } from './ProductFormModal';

interface ProductStockModalProps {
  open: boolean;
  product: Product | null;
  storeId?: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export const ProductStockModal: React.FC<ProductStockModalProps> = ({
  open,
  product,
  storeId,
  onClose,
  onSuccess,
  onError,
}) => {
  const [restockForm, setRestockForm] = useState({
    quantity: '10',
    unit_cost: '0',
    notes: 'Restock manual via Web CMS',
  });
  const [restocking, setRestocking] = useState(false);

  useEffect(() => {
    if (!open || !product) return;
    setRestockForm({
      quantity: '10',
      unit_cost: product.average_cost > 0 ? product.average_cost.toString() : '0',
      notes: 'Restock manual via Web CMS',
    });
  }, [open, product]);

  if (!open || !product) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (restocking) return;
    setRestocking(true);

    try {
      const res = await api.post('/inventory/restock', {
        product_id: product.id,
        quantity: Number(restockForm.quantity),
        unit_cost: Number(restockForm.unit_cost),
        notes: restockForm.notes,
        store_id: storeId,
      });

      if (res.data.success) {
        onSuccess('Restock berhasil. HPP Moving Average telah diperbarui.');
      }
    } catch (err: any) {
      onError(err.response?.data?.message || 'Gagal melakukan restock.');
    } finally {
      setRestocking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-xl border border-[#E5E7EB] max-w-md w-full p-6">
        <div className="flex items-center justify-between pb-4 border-b border-[#E5E7EB] mb-4">
          <div>
            <h2 className="text-lg font-bold text-[#18181B]">Restock Barang Masuk</h2>
            <p className="text-xs text-[#71717A]">Perhitungan HPP Moving Average (ADR-005)</p>
          </div>
          <button onClick={onClose} className="text-[#71717A] hover:text-[#18181B]">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="bg-[#F9FAFB] border border-[#E5E7EB] p-3 rounded-xl text-xs space-y-1">
            <div>
              <span className="text-[#71717A]">Produk:</span>{' '}
              <strong className="text-[#18181B]">{product.name}</strong>
            </div>
            <div>
              <span className="text-[#71717A]">Stok Saat Ini:</span>{' '}
              <span className="font-semibold text-[#15803D] tabular-nums">{product.current_stock} pcs</span>
            </div>
            <div>
              <span className="text-[#71717A]">HPP Rata-Rata Berjalan:</span>{' '}
              <span className="font-semibold text-[#18181B] tabular-nums">{formatRupiah(product.average_cost)}</span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#18181B]">
              Jumlah Tambahan Stok (pcs) *
            </label>
            <input
              type="number"
              required
              min={1}
              value={restockForm.quantity}
              onChange={(e) => setRestockForm({ ...restockForm, quantity: e.target.value })}
              className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#18181B]">
              Harga Beli Satuan Baru (Rp) *
            </label>
            <input
              type="number"
              required
              min={0}
              value={restockForm.unit_cost}
              onChange={(e) => setRestockForm({ ...restockForm, unit_cost: e.target.value })}
              className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-[#18181B]">Catatan / Supplier</label>
            <input
              type="text"
              value={restockForm.notes}
              onChange={(e) => setRestockForm({ ...restockForm, notes: e.target.value })}
              placeholder="Contoh: Faktur No. 129 Supplier XYZ"
              className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]"
            />
          </div>

          <div className="flex justify-end space-x-3 pt-3">
            <button
              type="button"
              onClick={onClose}
              disabled={restocking}
              className="px-4 py-2 border border-[#E5E7EB] rounded-xl text-sm font-medium text-[#18181B] hover:bg-[#F9FAFB] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Batal
            </button>
            <LoadingButton
              type="submit"
              loading={restocking}
              className="px-4 py-2 bg-[#15803D] hover:bg-[#166534] text-white rounded-xl text-sm font-semibold"
            >
              Konfirmasi Restock
            </LoadingButton>
          </div>
        </form>
      </div>
    </div>
  );
};
