import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import api from '@/api/client';
import { useAuth } from '@/context/AuthContext';
import { SIDEBAR_NAV_GROUPS } from '../config/navigation';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

const SIDEBAR_COLLAPSED_KEY = 'chryspar_sidebar_collapsed';

export const Sidebar: React.FC = () => {
  const { company, store } = useAuth();
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const { data: summary } = useQuery({
    queryKey: ['dashboard', 'summary', company?.id ?? null, store?.id ?? null],
    queryFn: async () => {
      const res = await api.get<{
        success: boolean;
        data: { pendingShiftsCount?: number; needsReviewCount?: number };
      }>('/dashboard/summary', store?.id ? { params: { store_id: store.id } } : undefined);
      return res.data?.data ?? null;
    },
    staleTime: 30_000,
  });

  const toggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  };

  const getItemBadge = (href: string): { count: number; tone: 'amber' | 'red' } | null => {
    if (href === '/shifts' && (summary?.pendingShiftsCount ?? 0) > 0) {
      return { count: summary!.pendingShiftsCount!, tone: 'amber' };
    }
    if (href === '/needs-review' && (summary?.needsReviewCount ?? 0) > 0) {
      return { count: summary!.needsReviewCount!, tone: 'red' };
    }
    return null;
  };

  return (
    <aside
      className={cn(
        'bg-[#18181B] text-[#F9FAFB] flex flex-col flex-shrink-0 min-h-screen border-r border-[#27272A] transition-all duration-200',
        collapsed ? 'w-16' : 'w-64'
      )}
    >
      {/* Brand Header + Collapse Toggle */}
      <div
        className={cn(
          'h-16 flex items-center border-b border-[#27272A]',
          collapsed ? 'justify-center px-2' : 'justify-between px-4'
        )}
      >
        {!collapsed && (
          <img
            src="/chryspar-wordmark.png"
            alt="Chryspar"
            className="h-7 w-auto object-contain pl-2"
          />
        )}
        <button
          type="button"
          onClick={toggleCollapse}
          title={collapsed ? 'Perluas sidebar' : 'Kecilkan sidebar'}
          aria-label={collapsed ? 'Perluas sidebar' : 'Kecilkan sidebar'}
          className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-[#27272A] transition-colors"
        >
          {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
      </div>

      {/* Categorized Navigation Groups */}
      <nav className={cn('flex-1 py-4 space-y-5 overflow-y-auto', collapsed ? 'px-2' : 'px-3')}>
        {SIDEBAR_NAV_GROUPS.map((group) => (
          <div key={group.groupName} className="space-y-1">
            {!collapsed && (
              <div className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-[#A1A1AA] uppercase">
                {group.groupName}
              </div>
            )}
            {group.items.map((item) => {
              const Icon = item.icon;
              const liveBadge = getItemBadge(item.href);

              return (
                <NavLink
                  key={item.href}
                  to={item.href}
                  end={item.href === '/'}
                  title={collapsed ? item.name : undefined}
                  className={({ isActive }) =>
                    cn(
                      'relative flex items-center rounded-xl text-sm font-medium transition-colors',
                      collapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2',
                      isActive
                        ? 'bg-[#27272A] text-white'
                        : 'text-[#A1A1AA] hover:text-white hover:bg-[#27272A]/60'
                    )
                  }
                >
                  <div className={cn('flex items-center', collapsed && 'justify-center')}>
                    <Icon className={cn('w-4 h-4 flex-shrink-0', !collapsed && 'mr-3')} />
                    {!collapsed && <span>{item.name}</span>}
                  </div>

                  {liveBadge && !collapsed && (
                    <Badge
                      className={cn(
                        'ml-2 px-2 py-0 text-[10px] font-bold rounded-full tabular-nums',
                        liveBadge.tone === 'red'
                          ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                          : 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                      )}
                    >
                      {liveBadge.count}
                    </Badge>
                  )}

                  {liveBadge && collapsed && (
                    <span
                      className={cn(
                        'absolute top-1.5 right-1.5 w-2 h-2 rounded-full',
                        liveBadge.tone === 'red' ? 'bg-[#EF4444]' : 'bg-[#F59E0B]'
                      )}
                    />
                  )}
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>
    </aside>
  );
};
