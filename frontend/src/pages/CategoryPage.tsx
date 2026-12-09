import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadingButton } from '@/components/ui/loading-button';
import { SortableHeader } from '@/components/ui/sortable-header';
import { useTableSort } from '@/hooks/useTableSort';
import { Tags, Plus, Trash2, Edit, CheckCircle, AlertCircle, X, Check } from 'lucide-react';

interface Category {
  id: string;
  name: string;
  product_count: string;
  created_at: string;
}

export const CategoryPage: React.FC = () => {
  const { company } = useAuth();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const categoriesQuery = useQuery({
    queryKey: ['categories', company?.id ?? null],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: Category[] }>('/categories');
      if (!res.data?.success) {
        throw new Error('Gagal memuat kategori');
      }
      return res.data.data;
    },
  });

  const categories = categoriesQuery.data ?? [];
  const loading = categoriesQuery.isLoading;

  const invalidateCategoryQueries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['categories', company?.id ?? null] }),
      queryClient.invalidateQueries({ queryKey: ['products'] }),
    ]);
  };

  const createMutation = useMutation({
    mutationFn: async (categoryName: string) => {
      const res = await api.post('/categories', { name: categoryName });
      if (!res.data?.success) {
        throw new Error(res.data?.message || 'Gagal membuat kategori.');
      }
      return res.data;
    },
    onSuccess: async () => {
      setMessage({ type: 'success', text: 'Kategori berhasil ditambahkan.' });
      setName('');
      await invalidateCategoryQueries();
    },
    onError: (err: any) => {
      setMessage({ type: 'error', text: err.response?.data?.message || err.message || 'Gagal membuat kategori.' });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, categoryName }: { id: string; categoryName: string }) => {
      const res = await api.patch(`/categories/${id}`, { name: categoryName });
      if (!res.data?.success) {
        throw new Error(res.data?.message || 'Gagal memperbarui kategori.');
      }
      return res.data;
    },
    onSuccess: async () => {
      setMessage({ type: 'success', text: 'Kategori berhasil diperbarui.' });
      setEditingId(null);
      setEditingName('');
      await invalidateCategoryQueries();
    },
    onError: (err: any) => {
      setMessage({ type: 'error', text: err.response?.data?.message || err.message || 'Gagal memperbarui kategori.' });
    },
    onSettled: () => {
      setUpdatingId(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.delete(`/categories/${id}`);
      if (!res.data?.success) {
        throw new Error(res.data?.message || 'Gagal menghapus kategori.');
      }
      return res.data;
    },
    onSuccess: async () => {
      setMessage({ type: 'success', text: 'Kategori berhasil dihapus.' });
      await invalidateCategoryQueries();
    },
    onError: (err: any) => {
      setMessage({ type: 'error', text: err.response?.data?.message || err.message || 'Gagal menghapus kategori.' });
    },
    onSettled: () => {
      setDeletingId(null);
    },
  });

  const creating = createMutation.isPending;

  const {
    sortedItems: sortedCategories,
    toggleSort: toggleCategorySort,
    getDirection: getCategorySortDir,
  } = useTableSort(categories, {
    name: (c) => c.name,
    product_count: (c) => Number(c.product_count ?? 0),
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || creating) return;
    createMutation.mutate(name);
  };

  const handleUpdate = async (id: string) => {
    if (!editingName.trim() || updatingId) return;
    setUpdatingId(id);
    updateMutation.mutate({ id, categoryName: editingName.trim() });
  };

  const handleDelete = async (cat: Category) => {
    if (deletingId) return;
    if (!window.confirm(`Yakin ingin menghapus kategori "${cat.name}"?`)) return;
    setDeletingId(cat.id);
    deleteMutation.mutate(cat.id);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#18181B] tracking-tight">Kategori Produk</h1>
        <p className="text-sm text-[#71717A]">Kelompokkan produk ke dalam kategori untuk mempermudah pencarian kasir.</p>
      </div>

      {message && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between text-sm ${
            message.type === 'success'
              ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
          }`}
        >
          <div className="flex items-center space-x-2">
            {message.type === 'success' ? <CheckCircle className="w-5 h-5 text-[#15803D]" /> : <AlertCircle className="w-5 h-5 text-[#B91C1C]" />}
            <span>{message.text}</span>
          </div>
          <button onClick={() => setMessage(null)} className="text-[#71717A] hover:text-[#18181B]">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
        <div className="bg-white p-5 rounded-xl border border-[#E5E7EB] flex flex-col justify-between">
          <div>
            <h2 className="text-base font-bold text-[#18181B] mb-3 flex items-center">
              <Plus className="w-4 h-4 mr-1.5 text-[#15803D]" /> Tambah Kategori
            </h2>
            <form id="create-category-form" onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-[#18181B]">Nama Kategori *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Makanan, Minuman, Snack"
                  className="mt-1 block w-full px-3 py-2 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]"
                />
              </div>
            </form>
          </div>
          <LoadingButton
            type="submit"
            form="create-category-form"
            loading={creating}
            className="mt-4 w-full py-2.5 px-4 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl text-sm font-semibold transition-colors"
          >
            Simpan Kategori
          </LoadingButton>
        </div>

        <div className="md:col-span-2 bg-white rounded-xl border border-[#E5E7EB] overflow-hidden flex flex-col">
          {/* Mobile Card List */}
          <div className="md:hidden divide-y divide-[#E5E7EB]">
            {loading ? (
              Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} className="p-4 flex items-center justify-between">
                  <div className="space-y-1.5">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                  <Skeleton className="h-8 w-20 rounded-lg" />
                </div>
              ))
            ) : sortedCategories.length === 0 ? (
              <div className="text-center py-8 px-4 text-sm text-[#71717A]">
                Belum ada kategori yang dibuat.
              </div>
            ) : (
              sortedCategories.map((c) => (
                <div key={c.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    {editingId === c.id ? (
                      <input
                        type="text"
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleUpdate(c.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        autoFocus
                        className="w-full px-2.5 py-1.5 text-sm border border-[#18181B] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]"
                      />
                    ) : (
                      <div className="font-semibold text-sm text-[#18181B] truncate">{c.name}</div>
                    )}
                    <div className="text-xs text-[#71717A] mt-0.5 tabular-nums">
                      {c.product_count} produk terdaftar
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {editingId === c.id ? (
                      <>
                        <LoadingButton
                          onClick={() => handleUpdate(c.id)}
                          title="Simpan"
                          loading={updatingId === c.id}
                          disabled={updatingId !== null || deletingId !== null}
                          className="p-2 text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg"
                        >
                          {updatingId === c.id ? null : <Check className="w-4 h-4" />}
                        </LoadingButton>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          title="Batal"
                          disabled={updatingId !== null}
                          className="p-2 text-[#71717A] bg-[#F4F4F5] rounded-lg"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(c.id);
                          setEditingName(c.name);
                        }}
                        title="Edit Kategori"
                        disabled={updatingId !== null || deletingId !== null}
                        className="p-2 text-[#18181B] hover:bg-[#F4F4F5] border border-[#E5E7EB] rounded-lg"
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                    )}
                    <LoadingButton
                      onClick={() => handleDelete(c)}
                      title="Hapus Kategori"
                      loading={deletingId === c.id}
                      disabled={deletingId !== null || updatingId !== null}
                      className="p-2 text-[#B91C1C] hover:bg-[#FEF2F2] border border-[#FECACA] rounded-lg"
                    >
                      {deletingId === c.id ? null : <Trash2 className="w-4 h-4" />}
                    </LoadingButton>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
          <table className="min-w-full divide-y divide-[#E5E7EB] text-left text-sm">
            <thead className="bg-[#F9FAFB] text-[#71717A] font-semibold uppercase text-xs">
              <tr>
                <th className="px-6 py-3.5">
                  <SortableHeader
                    label="Nama Kategori"
                    direction={getCategorySortDir('name')}
                    onClick={() => toggleCategorySort('name')}
                  />
                </th>
                <th className="px-6 py-3.5">
                  <SortableHeader
                    label="Jumlah Produk"
                    direction={getCategorySortDir('product_count')}
                    onClick={() => toggleCategorySort('product_count')}
                  />
                </th>
                <th className="px-6 py-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {loading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-6 py-4"><Skeleton className="h-4 w-40" /></td>
                    <td className="px-6 py-4"><Skeleton className="h-4 w-28" /></td>
                    <td className="px-6 py-4 text-right"><Skeleton className="h-4 w-16 ml-auto" /></td>
                  </tr>
                ))
              ) : categories.length === 0 ? (
                <tr>
                  <td colSpan={3} className="text-center py-8 text-[#71717A]">Belum ada kategori yang dibuat.</td>
                </tr>
              ) : (
                sortedCategories.map((c) => (
                  <tr key={c.id} className="hover:bg-[#F9FAFB] transition-colors">
                    <td className="px-6 py-4 font-semibold text-[#18181B]">
                      {editingId === c.id ? (
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleUpdate(c.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          autoFocus
                          className="px-2.5 py-1 text-sm border border-[#18181B] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]"
                        />
                      ) : (
                        c.name
                      )}
                    </td>
                    <td className="px-6 py-4 text-[#71717A] tabular-nums">{c.product_count} produk terdaftar</td>
                    <td className="px-6 py-4 text-right space-x-1">
                      {editingId === c.id ? (
                        <>
                          <LoadingButton
                            onClick={() => handleUpdate(c.id)}
                            title="Simpan"
                            loading={updatingId === c.id}
                            disabled={updatingId !== null || deletingId !== null}
                            className="p-1.5 text-[#15803D] hover:bg-[#F0FDF4] rounded-xl transition-colors"
                          >
                            {updatingId === c.id ? null : <Check className="w-4 h-4" />}
                          </LoadingButton>
                          <button
                            onClick={() => setEditingId(null)}
                            title="Batal"
                            disabled={updatingId !== null}
                            className="p-1.5 text-[#71717A] hover:bg-[#F4F4F5] rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={() => {
                            setEditingId(c.id);
                            setEditingName(c.name);
                          }}
                          title="Edit Kategori"
                          disabled={updatingId !== null || deletingId !== null}
                          className="p-1.5 text-[#18181B] hover:bg-[#F4F4F5] rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                      )}
                      <LoadingButton
                        onClick={() => handleDelete(c)}
                        title="Hapus Kategori"
                        loading={deletingId === c.id}
                        disabled={deletingId !== null || updatingId !== null}
                        className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] rounded-xl transition-colors"
                      >
                        {deletingId === c.id ? null : <Trash2 className="w-4 h-4" />}
                      </LoadingButton>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          </div>
        </div>
      </div>
    </div>
  );
};
