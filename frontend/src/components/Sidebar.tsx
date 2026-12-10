import React, { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { PanelLeftClose, PanelLeftOpen, X, LogOut } from 'lucide-react';
import api from '@/api/client';
import { useAuth } from '@/context/AuthContext';
import { SIDEBAR_NAV_GROUPS } from '../config/navigation';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

const SIDEBAR_COLLAPSED_KEY = 'chryspar_sidebar_collapsed';

function getInitials(name?: string): string {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

interface SidebarProps {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ mobileOpen = false, onCloseMobile }) => {
  const { user, company, store, logout } = useAuth();
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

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

  const getItemBadge = (href: string): number | null => {
    if (href === '/shifts' && (summary?.pendingShiftsCount ?? 0) > 0) {
      return summary!.pendingShiftsCount!;
    }
    if (href === '/needs-review' && (summary?.needsReviewCount ?? 0) > 0) {
      return summary!.needsReviewCount!;
    }
    return null;
  };

  const renderNavContent = (isCollapsed: boolean, isMobileDrawer: boolean) => (
    <>
      <div
        className={cn(
          'h-16 flex items-center border-b border-[#27272A]',
          isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
        )}
      >
        {!isCollapsed && (
          <img
            src="/chryspar-wordmark.webp"
            alt="Chryspar"
            className="h-7 w-auto object-contain pl-2"
          />
        )}
        {isMobileDrawer ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Tutup menu"
            className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-[#27272A] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={toggleCollapse}
            title={isCollapsed ? 'Perluas sidebar' : 'Kecilkan sidebar'}
            aria-label={isCollapsed ? 'Perluas sidebar' : 'Kecilkan sidebar'}
            className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-[#27272A] transition-colors"
          >
            {isCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        )}
      </div>

      <nav className={cn('flex-1 py-4 space-y-5 overflow-y-auto', isCollapsed ? 'px-2' : 'px-3')}>
        {SIDEBAR_NAV_GROUPS.map((group) => (
          <div key={group.groupName} className="space-y-1">
            {!isCollapsed && (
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
                  title={isCollapsed ? item.name : undefined}
                  onClick={() => {
                    if (isMobileDrawer) onCloseMobile?.();
                  }}
                  className={({ isActive }) =>
                    cn(
                      'relative flex items-center rounded-xl text-sm font-medium transition-colors',
                      isCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2',
                      isActive
                        ? 'bg-[#27272A] text-white'
                        : 'text-[#A1A1AA] hover:text-white hover:bg-[#27272A]/60'
                    )
                  }
                >
                  <div className={cn('flex items-center', isCollapsed && 'justify-center')}>
                    <Icon className={cn('w-4 h-4 flex-shrink-0', !isCollapsed && 'mr-3')} />
                    {!isCollapsed && <span>{item.name}</span>}
                  </div>

                  {liveBadge !== null && !isCollapsed && (
                    <Badge className="ml-2 px-2 py-0 text-[10px] font-bold rounded-full tabular-nums bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]">
                      {liveBadge}
                    </Badge>
                  )}

                  {liveBadge !== null && isCollapsed && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#EF4444]" />
                  )}
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      <div
        className={cn(
          'border-t border-[#27272A] p-3 flex items-center gap-2.5 flex-shrink-0',
          isCollapsed ? 'justify-center' : 'justify-between'
        )}
      >
        {!isCollapsed && (
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-[#27272A] text-white text-xs font-bold flex items-center justify-center flex-shrink-0">
              {getInitials(user?.name)}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">
                {user?.name || 'Pengguna'}
              </p>
              <p className="text-[11px] text-[#A1A1AA] truncate uppercase">
                {user?.role || 'USER'}
              </p>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={() => {
            if (isMobileDrawer) onCloseMobile?.();
            logout();
          }}
          title="Keluar"
          aria-label="Keluar"
          className="p-2 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-[#27272A] transition-colors flex-shrink-0"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </>
  );

  return (
    <>
      <aside
        className={cn(
          'hidden lg:flex lg:min-h-screen bg-[#18181B] text-[#F9FAFB] flex-col flex-shrink-0 border-r border-[#27272A] transition-all duration-200',
          collapsed ? 'w-16' : 'w-64'
        )}
      >
        <div className="lg:sticky lg:top-0 lg:h-screen flex flex-col">
          {renderNavContent(collapsed, false)}
        </div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[80vw] bg-[#18181B] text-[#F9FAFB] flex flex-col min-h-screen border-r border-[#27272A] shadow-xl">
            {renderNavContent(false, true)}
          </aside>
        </div>
      )}
    </>
  );
};
