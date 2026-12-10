import { useMemo, useRef, useState } from 'react';
import type { SortDirection } from '@/components/ui/sortable-header';

export type SortValueGetter<T> = (row: T) => string | number | null | undefined;

export function useTableSort<T, K extends string>(
  items: T[],
  getters: Record<K, SortValueGetter<T>>,
  initialKey: K | null = null,
  initialDir: 'asc' | 'desc' = 'asc'
) {
  const [sortKey, setSortKey] = useState<K | null>(initialKey);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(initialDir);
  const gettersRef = useRef(getters);
  gettersRef.current = getters;

  const toggleSort = (key: K) => {
    if (sortKey !== key) {
      setSortKey(key);
      setSortDir('asc');
      return;
    }
    setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
  };

  const getDirection = (key: K): SortDirection => (sortKey === key ? sortDir : null);

  const sortedItems = useMemo(() => {
    if (!sortKey) return items;
    const getter = gettersRef.current[sortKey];
    if (!getter) return items;

    return [...items].sort((a, b) => {
      const va = getter(a);
      const vb = getter(b);

      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;

      if (typeof va === 'number' && typeof vb === 'number') {
        return sortDir === 'asc' ? va - vb : vb - va;
      }

      const cmp = String(va).localeCompare(String(vb), 'id-ID', { numeric: true, sensitivity: 'base' });
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [items, sortKey, sortDir]);

  return { sortedItems, toggleSort, getDirection };
}
