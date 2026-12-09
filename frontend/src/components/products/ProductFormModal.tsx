import React, { useState, useEffect } from 'react';
import { Trash2, Upload, X } from 'lucide-react';
import api from '@/api/client';
import { resolveMediaUrl } from '@/lib/media';
import { formatRupiahInput, parseRupiahInput } from '@/lib/utils';
import { LoadingButton } from '@/components/ui/loading-button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export interface Product {
  id: string;
  company_id: string;
  category_id: string | null;
  category_name: string | null;
  barcode: string | null;
  name: string;
  description: string | null;
  selling_price: number;
  average_cost: number;
  min_stock: number;
  image_url: string | null;
  current_stock: number;
  is_active: boolean;
}

export interface Category {
  id: string;
  name: string;
}

interface RupiahInputProps {
  value: string;
  onChange: (formatted: string) => void;
  placeholder?: string;
  required?: boolean;
  className?: string;
}

const RupiahInput: React.FC<RupiahInputProps> = ({
  value,
  onChange,
  placeholder,
  required,
  className = 'py-2',
}) => (
  <div className="relative mt-1">
    <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-medium text-[#71717A]">
      Rp
    </span>
    <input
      type="text"
      inputMode="numeric"
      required={required}
      value={value}
      onChange={(e) => onChange(formatRupiahInput(e.target.value))}
      placeholder={placeholder}
      className={`block w-full pl-9 pr-3 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] tabular-nums ${className}`}
    />
  </div>
);

interface ProductFormModalProps {
  open: boolean;
  mode: 'add' | 'edit';
  product: Product | null;
  categories: Category[];
  storeId?: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export const ProductFormModal: React.FC<ProductFormModalProps> = ({
  open,
  mode,
  product,
  categories,
  storeId,
  onClose,
  onSuccess,
  onError,
}) => {
  const [form, setForm] = useState({
    name: '',
    barcode: '',
    category_id: '',
    selling_price: '',
    min_stock: '5',
    initial_stock: '0',
    initial_cost: '0',
    description: '',
    image_url: '',
  });
  const [uploadingImage, setUploadingImage] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && product) {
      setForm({
        name: product.name,
        barcode: product.barcode || '',
        category_id: product.category_id || '',
        selling_price: formatRupiahInput(product.selling_price),
        min_stock: product.min_stock.toString(),
        initial_stock: '0',
        initial_cost: '0',
        description: product.description || '',
        image_url: product.image_url || '',
      });
    } else {
      setForm({
        name: '',
        barcode: '',
        category_id: categories[0]?.id || '',
        selling_price: '',
        min_stock: '5',
        initial_stock: '0',
        initial_cost: '0',
        description: '',
        image_url: '',
      });
    }
  }, [open, mode, product, categories]);

  if (!open || (mode === 'edit' && !product)) return null;

  const isEdit = mode === 'edit';

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingImage(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
        reader.readAsDataURL(file);
      });

      const res = await api.post('/products/upload-image', {
        file_name: file.name,
        content_type: file.type || 'image/png',
        data_base64: dataUrl,
      });
      if (res.data?.success && res.data?.data?.image_url) {
        setForm((prev) => ({ ...prev, image_url: res.data.data.image_url }));
      }
    } catch (err: any) {
      onError(err.response?.data?.message || 'Gagal mengunggah gambar produk.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);

    try {
      if (isEdit && product) {
        const res = await api.patch(`/products/${product.id}`, {
          name: form.name,
          barcode: form.barcode,
          category_id: form.category_id || null,
          selling_price: parseRupiahInput(form.selling_price),
          min_stock: Number(form.min_stock),
          description: form.description,
          image_url: form.image_url || null,
        });
        if (res.data.success) {
          onSuccess('Produk berhasil diperbarui.');
        }
      } else {
        const res = await api.post('/products', {
          name: form.name,
          barcode: form.barcode,
          category_id: form.category_id || null,
          selling_price: parseRupiahInput(form.selling_price),
          min_stock: Number(form.min_stock),
          initial_stock: Number(form.initial_stock),
          initial_cost: parseRupiahInput(form.initial_cost),
          description: form.description,
          image_url: form.image_url || null,
          store_id: storeId,
        });
        if (res.data.success) {
          onSuccess('Produk SKU berhasil ditambahkan.');
        }
      }
    } catch (err: any) {
      onError(
        err.response?.data?.message ||
          (isEdit ? 'Gagal memperbarui produk.' : 'Gagal menambahkan produk.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-xl border border-[#E5E7EB] max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-4 border-b border-[#E5E7EB] mb-4">
          <h2 className="text-lg font-bold text-[#18181B]">
            {isEdit ? 'Edit Data Produk' : 'Tambah Produk SKU Baru'}
          </h2>
          <button onClick={onClose} className="text-[#71717A] hover:text-[#18181B]">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase text-[#18181B]">Nama Produk *</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder={isEdit ? undefined : 'Contoh: Kopi Susu Aren 250ml'}
              className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase text-[#18181B]">Barcode / SKU</label>
              <input
                type="text"
                value={form.barcode}
                onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                placeholder={isEdit ? undefined : 'Contoh: 89912345678'}
                className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-[#18181B]">Kategori</label>
              <Select
                value={form.category_id || 'NONE'}
                onValueChange={(val) => setForm({ ...form, category_id: val === 'NONE' ? '' : val })}
              >
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Pilih Kategori..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">Pilih Kategori...</SelectItem>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase text-[#18181B]">
                Harga Jual (Rp) *
              </label>
              <RupiahInput
                required
                value={form.selling_price}
                onChange={(selling_price) => setForm({ ...form, selling_price })}
                placeholder={isEdit ? undefined : '25.000'}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-[#18181B]">
                Batas Minimum Stok
              </label>
              <input
                type="number"
                min={0}
                value={form.min_stock}
                onChange={(e) => setForm({ ...form, min_stock: e.target.value })}
                placeholder={isEdit ? undefined : '5'}
                className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] tabular-nums"
              />
            </div>
          </div>

          {!isEdit && (
            <div className="bg-[#F9FAFB] p-3.5 rounded-xl border border-[#E5E7EB]">
              <span className="block text-xs font-bold text-[#18181B] uppercase mb-2">
                Saldo Awal Persediaan (Opsional)
              </span>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[#71717A]">Stok Awal (pcs)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.initial_stock}
                    onChange={(e) => setForm({ ...form, initial_stock: e.target.value })}
                    placeholder="0"
                    className="mt-1 block w-full px-3 py-1.5 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#71717A]">Harga Pokok / Modal (Rp)</label>
                  <RupiahInput
                    value={form.initial_cost}
                    onChange={(initial_cost) => setForm({ ...form, initial_cost })}
                    placeholder="0"
                    className="py-1.5"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase text-[#18181B]">
              Foto Produk (product-images)
            </label>
            <div className="flex flex-wrap items-center gap-3">
              {form.image_url && (
                <img
                  src={resolveMediaUrl(form.image_url)}
                  alt="Preview"
                  className="w-12 h-12 rounded-xl object-cover border border-[#E5E7EB] flex-shrink-0"
                />
              )}
              <label className="inline-flex items-center px-3 py-2 bg-[#F4F4F5] hover:bg-[#E5E7EB] text-[#18181B] rounded-xl text-xs font-semibold cursor-pointer">
                <Upload className="w-4 h-4 mr-1.5" />
                {uploadingImage ? 'Mengunggah...' : form.image_url ? 'Ganti Foto' : 'Upload Foto'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleImageUpload}
                  disabled={uploadingImage}
                  className="hidden"
                />
              </label>
              {form.image_url && (
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, image_url: '' }))}
                  disabled={uploadingImage || submitting}
                  className="inline-flex items-center px-3 py-2 border border-red-200 text-red-600 hover:bg-red-50 rounded-xl text-xs font-semibold disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                  Hapus
                </button>
              )}
            </div>
          </div>

          <div className="flex justify-end space-x-3 pt-3">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 border border-[#E5E7EB] rounded-xl text-sm font-medium text-[#18181B] hover:bg-[#F9FAFB] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Batal
            </button>
            <LoadingButton
              type="submit"
              loading={submitting}
              className="px-4 py-2 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl text-sm font-semibold"
            >
              {isEdit ? 'Perbarui Produk' : 'Simpan Produk'}
            </LoadingButton>
          </div>
        </form>
      </div>
    </div>
  );
};
