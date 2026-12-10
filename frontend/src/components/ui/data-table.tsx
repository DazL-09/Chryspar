import * as React from 'react';
import {
  ColumnDef,
  SortingState,
  VisibilityState,
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';

export interface DataTablePaginationProps {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  itemLabel?: string;
}

interface DataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[];
  data: TData[];
  loading?: boolean;
  skeletonRows?: number;
  emptyState?: React.ReactNode;
  renderMobileCard?: (item: TData, index: number) => React.ReactNode;
  getRowId?: (row: TData, index: number) => string;
  showColumnToggle?: boolean;
  toolbar?: React.ReactNode;
  sorting?: SortingState;
  onSortingChange?: (sorting: SortingState) => void;
  manualSorting?: boolean;
  pagination?: DataTablePaginationProps;
  clientPagination?: boolean;
  initialPageSize?: number;
  className?: string;
}

export function DataTable<TData, TValue>({
  columns,
  data,
  loading = false,
  skeletonRows = 5,
  emptyState,
  renderMobileCard,
  getRowId,
  showColumnToggle = false,
  toolbar,
  sorting: controlledSorting,
  onSortingChange,
  manualSorting = false,
  pagination,
  clientPagination = false,
  initialPageSize = 20,
  className,
}: DataTableProps<TData, TValue>) {
  const [internalSorting, setInternalSorting] = React.useState<SortingState>([]);
  const [columnVisibility, setColumnVisibility] = React.useState<VisibilityState>({});

  const activeSorting = controlledSorting ?? internalSorting;

  const table = useReactTable({
    data,
    columns,
    getRowId: getRowId ? (row, idx) => getRowId(row, idx) : undefined,
    state: {
      sorting: activeSorting,
      columnVisibility,
    },
    onSortingChange: (updater) => {
      const next = typeof updater === 'function' ? updater(activeSorting) : updater;
      if (onSortingChange) {
        onSortingChange(next);
      } else {
        setInternalSorting(next);
      }
    },
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    ...(manualSorting ? { manualSorting: true } : { getSortedRowModel: getSortedRowModel() }),
    ...(clientPagination ? { getPaginationRowModel: getPaginationRowModel() } : {}),
    initialState: {
      pagination: {
        pageSize: initialPageSize,
      },
    },
  });

  const hideableColumns = table.getAllColumns().filter((col) => col.getCanHide());
  const hasToolbar = Boolean(toolbar) || (showColumnToggle && hideableColumns.length > 0);

  const clientPageIndex = table.getState().pagination.pageIndex;
  const clientPageCount = table.getPageCount();
  const showClientPagination = clientPagination && !loading && data.length > initialPageSize;
  const showServerPagination = Boolean(pagination && !loading && pagination.total > 0);

  return (
    <div className={cn('space-y-3', className)}>
      {hasToolbar && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">{toolbar}</div>
          {showColumnToggle && hideableColumns.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="hidden md:inline-flex h-9 text-xs font-medium">
                  <SlidersHorizontal className="w-3.5 h-3.5 mr-1.5" />
                  Kolom
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                {hideableColumns.map((column) => {
                  const label =
                    (column.columnDef.meta as { label?: string } | undefined)?.label ||
                    (typeof column.columnDef.header === 'string' ? column.columnDef.header : column.id);
                  return (
                    <DropdownMenuCheckboxItem
                      key={column.id}
                      checked={column.getIsVisible()}
                      onCheckedChange={(value) => column.toggleVisibility(Boolean(value))}
                    >
                      {label}
                    </DropdownMenuCheckboxItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      )}

      {renderMobileCard && (
        <div className="md:hidden space-y-3">
          {loading ? (
            Array.from({ length: Math.min(skeletonRows, 4) }).map((_, i) => (
              <div key={i} className="bg-white rounded-xl border border-[#E5E7EB] p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-5 w-16 rounded-full" />
                </div>
                <Skeleton className="h-3.5 w-28" />
                <div className="flex items-center justify-between pt-2 border-t border-[#F4F4F5]">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-8 w-20 rounded-lg" />
                </div>
              </div>
            ))
          ) : data.length === 0 ? (
            <div className="bg-white rounded-xl border border-[#E5E7EB] p-10 text-center">
              {emptyState ?? <p className="text-sm text-[#71717A]">Belum ada data.</p>}
            </div>
          ) : (
            data.map((item, idx) => (
              <React.Fragment key={getRowId ? getRowId(item, idx) : idx}>
                {renderMobileCard(item, idx)}
              </React.Fragment>
            ))
          )}
        </div>
      )}

      <div
        className={cn(
          'bg-white rounded-xl border border-[#E5E7EB] overflow-hidden',
          renderMobileCard && 'hidden md:block'
        )}
      >
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id} className="hover:bg-transparent">
                {headerGroup.headers.map((header) => {
                  const meta = header.column.columnDef.meta as { headerClassName?: string } | undefined;
                  return (
                    <TableHead key={header.id} className={meta?.headerClassName}>
                      {header.isPlaceholder
                        ? null
                        : flexRender(header.column.columnDef.header, header.getContext())}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {loading ? (
              Array.from({ length: skeletonRows }).map((_, rIdx) => (
                <TableRow key={rIdx} className="hover:bg-transparent">
                  {table.getVisibleLeafColumns().map((col) => {
                    const meta = col.columnDef.meta as { cellClassName?: string } | undefined;
                    return (
                      <TableCell key={col.id} className={meta?.cellClassName}>
                        <Skeleton className="h-4 w-full max-w-[140px]" />
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))
            ) : table.getRowModel().rows.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={table.getVisibleLeafColumns().length} className="h-40 text-center">
                  {emptyState ?? <p className="text-sm text-[#71717A]">Belum ada data.</p>}
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id} data-state={row.getIsSelected() && 'selected'}>
                  {row.getVisibleCells().map((cell) => {
                    const meta = cell.column.columnDef.meta as { cellClassName?: string } | undefined;
                    return (
                      <TableCell key={cell.id} className={meta?.cellClassName}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>

        {showServerPagination && pagination && (
          <div className="px-4 py-3 border-t border-[#E5E7EB] bg-[#FAFAFA] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#71717A]">
            <span className="tabular-nums">
              Menampilkan {(pagination.page - 1) * pagination.pageSize + 1}–
              {Math.min(pagination.page * pagination.pageSize, pagination.total)} dari {pagination.total}{' '}
              {pagination.itemLabel ?? 'data'}
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => pagination.onPageChange(pagination.page - 1)}
                disabled={pagination.page <= 1}
                className="h-8 px-2.5 text-xs"
              >
                <ChevronLeft className="w-3.5 h-3.5 mr-1" />
                Sebelumnya
              </Button>
              <span className="px-2 font-semibold text-[#18181B] tabular-nums">
                {pagination.page} / {Math.max(1, pagination.totalPages)}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => pagination.onPageChange(pagination.page + 1)}
                disabled={pagination.page >= pagination.totalPages}
                className="h-8 px-2.5 text-xs"
              >
                Berikutnya
                <ChevronRight className="w-3.5 h-3.5 ml-1" />
              </Button>
            </div>
          </div>
        )}

        {showClientPagination && (
          <div className="px-4 py-3 border-t border-[#E5E7EB] bg-[#FAFAFA] flex items-center justify-between gap-2 text-xs text-[#71717A]">
            <span className="tabular-nums">
              Halaman {clientPageIndex + 1} dari {clientPageCount} ({data.length} total)
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => table.previousPage()}
                disabled={!table.getCanPreviousPage()}
                className="h-8 px-2.5 text-xs"
              >
                <ChevronLeft className="w-3.5 h-3.5 mr-1" />
                Sebelumnya
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => table.nextPage()}
                disabled={!table.getCanNextPage()}
                className="h-8 px-2.5 text-xs"
              >
                Berikutnya
                <ChevronRight className="w-3.5 h-3.5 ml-1" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
