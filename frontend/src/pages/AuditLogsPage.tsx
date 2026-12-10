import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ColumnDef } from '@tanstack/react-table';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { SortableHeader } from '@/components/ui/sortable-header';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  ShieldCheck,
  Search,
  RefreshCw,
  Clock,
  User,
  Tag,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
} from 'lucide-react';

interface AuditLog {
  id: string;
  action: string;
  entity: string;
  entity_id: string;
  details: any;
  created_at: string;
  actor_email: string | null;
  actor_name: string | null;
  actor_role: string | null;
}

export const AuditLogsPage: React.FC = () => {
  const { company } = useAuth();
  const [search, setSearch] = useState<string>('');
  const [actionFilter, setActionFilter] = useState<string>('');
  const [expandedRow, setExpandedRow] = useState<string | null>(null);
  const [detailLog, setDetailLog] = useState<AuditLog | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const logsQuery = useQuery({
    queryKey: ['audit-logs', company?.id ?? null],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; data: AuditLog[]; message?: string }>('/audit-logs');
      if (!res.data?.success) {
        throw new Error(res.data?.message || 'Gagal memuat log audit sistem');
      }
      return res.data.data;
    },
  });

  const logs = logsQuery.data ?? [];
  const loading = logsQuery.isLoading;
  const refreshing = logsQuery.isFetching;
  const error = logsQuery.isError
    ? (logsQuery.error as any)?.response?.data?.message ||
      (logsQuery.error as Error)?.message ||
      'Gagal memuat log audit sistem'
    : null;

const ACTION_LABELS: Record<string, string> = {
  REGISTER_OWNER: 'Daftar Pemilik',
  CREATE_USER: 'Tambah Staf',
  UPDATE_USER: 'Ubah Staf',
  DELETE_USER: 'Hapus Staf',
  CREATE_PRODUCT: 'Tambah Produk',
  UPDATE_PRODUCT: 'Ubah Produk',
  DELETE_PRODUCT: 'Hapus Produk',
  RESTOCK: 'Tambah Stok',
  STOCK_ADJUSTMENT: 'Penyesuaian Stok',
  VOID_ORDER: 'Batalkan Pesanan',
  RECONCILE_SHIFT: 'Rekonsiliasi Shift',
  CREATE_STORE: 'Tambah Cabang',
  UPDATE_STORE: 'Ubah Cabang',
  CREATE_CATEGORY: 'Tambah Kategori',
  UPDATE_CATEGORY: 'Ubah Kategori',
  DELETE_CATEGORY: 'Hapus Kategori',
  PAIR_DEVICE: 'Hubungkan Perangkat',
  REVOKE_DEVICE: 'Cabut Akses Perangkat',
  RESOLVE_NEEDS_REVIEW: 'Selesaikan Stok Minus',
};

function formatActionLabel(action: string): string {
  const key = action.toUpperCase();
  if (ACTION_LABELS[key]) return ACTION_LABELS[key];
  return action
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

  const getActionBadge = (action: string) => {
    const act = action.toUpperCase();
    const label = formatActionLabel(action);
    if (act.includes('VOID') || act.includes('DELETE')) {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]">
          {label}
        </span>
      );
    }
    if (act.includes('PRICE') || act.includes('EDIT') || act.includes('UPDATE')) {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#F4F4F5] text-[#18181B] border border-[#E5E7EB]">
          {label}
        </span>
      );
    }
    if (act.includes('STOCK') || act.includes('ADJUST') || act.includes('WARNING')) {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]">
          {label}
        </span>
      );
    }
    if (act.includes('CREATE') || act.includes('INSERT') || act.includes('RESTOCK')) {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]">
          {label}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#F4F4F5] text-[#71717A] border border-[#E5E7EB]">
        {label}
      </span>
    );
  };

  const filteredLogs = logs.filter((log) => {
    const matchesSearch =
      search === '' ||
      log.action.toLowerCase().includes(search.toLowerCase()) ||
      log.entity.toLowerCase().includes(search.toLowerCase()) ||
      (log.actor_name && log.actor_name.toLowerCase().includes(search.toLowerCase())) ||
      (log.actor_email && log.actor_email.toLowerCase().includes(search.toLowerCase())) ||
      log.entity_id?.toLowerCase().includes(search.toLowerCase());

    const matchesAction = actionFilter === '' || log.action === actionFilter;

    return matchesSearch && matchesAction;
  });

  const uniqueActions = Array.from(new Set(logs.map((l) => l.action))).filter(Boolean);

  const auditColumns = useMemo<ColumnDef<AuditLog>[]>(
    () => [
      {
        id: 'created_at',
        accessorFn: (row) => new Date(row.created_at).getTime(),
        meta: { label: 'Waktu', cellClassName: 'whitespace-nowrap text-[#71717A] font-medium text-xs tabular-nums' },
        header: ({ column }) => (
          <SortableHeader
            label="Waktu"
            direction={column.getIsSorted() || null}
            onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
          />
        ),
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#71717A]" />
            {formatDateTime(row.original.created_at)}
          </div>
        ),
      },
      {
        id: 'action',
        accessorFn: (row) => formatActionLabel(row.action),
        meta: { label: 'Aksi', cellClassName: 'whitespace-nowrap' },
        header: ({ column }) => (
          <SortableHeader
            label="Aksi"
            direction={column.getIsSorted() || null}
            onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
          />
        ),
        cell: ({ row }) => getActionBadge(row.original.action),
      },
      {
        id: 'actor',
        accessorFn: (row) => row.actor_name || row.actor_email || 'Sistem',
        meta: { label: 'Aktor', cellClassName: 'whitespace-nowrap' },
        header: ({ column }) => (
          <SortableHeader
            label="Aktor"
            direction={column.getIsSorted() || null}
            onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
          />
        ),
        cell: ({ row }) => {
          const log = row.original;
          return (
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-full bg-[#F4F4F5] flex items-center justify-center text-[#18181B]">
                <User className="w-3.5 h-3.5" />
              </div>
              <div>
                <p className="text-xs font-bold text-[#18181B]">
                  {log.actor_name || log.actor_email || 'Sistem'}
                </p>
                <p className="text-[10px] text-[#71717A] uppercase font-semibold">
                  {log.actor_role || '-'}
                </p>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'entity',
        meta: { label: 'Entitas & Target', cellClassName: 'whitespace-nowrap' },
        header: ({ column }) => (
          <SortableHeader
            label="Entitas & Target"
            direction={column.getIsSorted() || null}
            onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
          />
        ),
        cell: ({ row }) => {
          const log = row.original;
          return (
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-semibold px-2 py-0.5 bg-[#F4F4F5] text-[#18181B] rounded-xl">
                {log.entity}
              </span>
              {log.entity_id && (
                <span className="text-xs text-[#71717A] font-mono tabular-nums">
                  #{log.entity_id.length > 8 ? `${log.entity_id.substring(0, 8)}...` : log.entity_id}
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: 'actions',
        enableHiding: false,
        meta: { headerClassName: 'text-right', cellClassName: 'text-right whitespace-nowrap' },
        header: () => 'Rincian',
        cell: ({ row }) => (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setDetailLog(row.original)}
            className="h-8 px-2.5 text-xs text-[#15803D] font-medium"
          >
            Detail
          </Button>
        ),
      },
    ],
    []
  );

  const formatDateTime = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    } catch {
      return dateStr;
    }
  };

  const renderDetails = (details: any) => {
    if (!details) return <span className="text-slate-400 italic">Tidak ada detail</span>;
    if (typeof details === 'string') {
      try {
        const parsed = JSON.parse(details);
        return (
          <pre className="text-xs bg-slate-900 text-slate-100 p-3 rounded-lg overflow-x-auto font-mono">
            {JSON.stringify(parsed, null, 2)}
          </pre>
        );
      } catch {
        return <span className="text-slate-700 text-xs font-mono">{details}</span>;
      }
    }
    return (
      <pre className="text-xs bg-slate-900 text-slate-100 p-3 rounded-lg overflow-x-auto font-mono">
        {JSON.stringify(details, null, 2)}
      </pre>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#18181B] flex items-center gap-2">
            <ShieldCheck className="w-7 h-7 text-[#15803D]" />
            Log Audit Sistem
          </h1>
          <p className="text-sm text-[#71717A] mt-1">
            Rekam jejak aktivitas mutasi penting (perubahan harga, pembatalan pesanan, dan penyesuaian stok)
          </p>
        </div>
        <button
          onClick={() => logsQuery.refetch()}
          disabled={refreshing}
          className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-[#E5E7EB] text-[#18181B] rounded-xl hover:bg-[#F9FAFB] transition font-medium"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          Muat Ulang
        </button>
      </div>

      {error && (
        <div className="p-4 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-[#B91C1C] text-sm flex items-center gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="bg-white p-3 sm:p-4 rounded-xl border border-[#E5E7EB] flex items-center justify-between gap-2 sm:gap-4">
        <div className="relative flex-1 min-w-0 sm:max-w-sm">
          <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cari aksi, entitas, aktor..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 h-10 md:h-9 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B]"
          />
        </div>

        <button
          type="button"
          onClick={() => setMobileFiltersOpen(true)}
          className="md:hidden inline-flex items-center justify-center gap-1.5 h-10 px-3 border border-[#E5E7EB] rounded-xl text-xs font-semibold text-[#18181B] bg-white hover:bg-[#F9FAFB] flex-shrink-0"
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>Filter</span>
          {actionFilter && <span className="w-2 h-2 rounded-full bg-[#15803D]" />}
        </button>

        <div className="hidden md:flex items-center gap-3">
          <span className="text-xs font-semibold text-[#71717A] uppercase tracking-wider">
            Filter Aksi:
          </span>
          <Select
            value={actionFilter || 'ALL'}
            onValueChange={(val) => setActionFilter(val === 'ALL' ? '' : val)}
          >
            <SelectTrigger aria-label="Filter aksi" className="w-48">
              <SelectValue placeholder="Semua Aksi" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Semua Aksi</SelectItem>
              {uniqueActions.map((act) => (
                <SelectItem key={act} value={act}>
                  {formatActionLabel(act)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <DataTable
        columns={auditColumns}
        data={filteredLogs}
        loading={loading}
        skeletonRows={6}
        getRowId={(log) => log.id}
        clientPagination
        initialPageSize={20}
        emptyState={<p className="text-sm text-[#71717A]">Tidak ada catatan audit yang cocok dengan filter.</p>}
        renderMobileCard={(log) => {
          const isExpanded = expandedRow === log.id;
          return (
            <div className="bg-white rounded-xl border border-[#E5E7EB] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                {getActionBadge(log.action)}
                <span className="text-[11px] text-[#71717A] tabular-nums">
                  {formatDateTime(log.created_at)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#18181B] truncate">
                    {log.actor_name || log.actor_email || 'Sistem'}
                  </p>
                  <p className="text-[11px] text-[#71717A] font-mono truncate">
                    {log.entity}
                    {log.entity_id ? ` #${log.entity_id.substring(0, 8)}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setExpandedRow(isExpanded ? null : log.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg flex-shrink-0"
                >
                  {isExpanded ? 'Tutup' : 'Detail'}
                </button>
              </div>
              {isExpanded && <div className="pt-2">{renderDetails(log.details)}</div>}
            </div>
          );
        }}
      />

      <Dialog open={Boolean(detailLog)} onOpenChange={(open) => !open && setDetailLog(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Rincian Log Audit</DialogTitle>
          </DialogHeader>
          {detailLog && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-[#71717A] tabular-nums">
                <span className="font-semibold">Log ID: {detailLog.id}</span>
                <span>Target: {detailLog.entity_id || '-'}</span>
              </div>
              {renderDetails(detailLog.details)}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDetailLog(null)}>
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Filter Log Audit</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <label className="text-xs font-semibold uppercase text-[#71717A]">Pilih Aksi</label>
            <Select
              value={actionFilter || 'ALL'}
              onValueChange={(val) => setActionFilter(val === 'ALL' ? '' : val)}
            >
              <SelectTrigger aria-label="Filter aksi">
                <SelectValue placeholder="Semua Aksi" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Semua Aksi</SelectItem>
                {uniqueActions.map((act) => (
                  <SelectItem key={act} value={act}>
                    {formatActionLabel(act)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setActionFilter('');
                setMobileFiltersOpen(false);
              }}
            >
              Reset
            </Button>
            <Button
              type="button"
              onClick={() => setMobileFiltersOpen(false)}
              className="bg-[#18181B] text-white hover:bg-[#27272A]"
            >
              Terapkan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AuditLogsPage;
