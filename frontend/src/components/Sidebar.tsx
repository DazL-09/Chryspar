import React from 'react';
import { NavLink } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { SIDEBAR_NAV_GROUPS } from '../config/navigation';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export const Sidebar: React.FC = () => {
  return (
    <aside className="w-64 bg-[#18181B] text-[#F9FAFB] flex flex-col flex-shrink-0 min-h-screen border-r border-[#27272A]">
      {/* Brand Header */}
      <div className="h-16 px-6 flex items-center border-b border-[#27272A]">
        <div className="flex items-center space-x-2.5">
          <img
            src="/logo.png"
            alt="Chryspar"
            className="w-9 h-9 rounded-xl object-contain"
          />
          <div>
            <div className="text-lg font-bold tracking-tight text-white flex items-baseline gap-1">
              <span>Chryspar</span>
              <span className="text-xs font-mono font-semibold text-[#4ADE80]">_cms</span>
            </div>
          </div>
        </div>
      </div>

      {/* Categorized Navigation Groups */}
      <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
        {SIDEBAR_NAV_GROUPS.map((group) => (
          <div key={group.groupName} className="space-y-1">
            <div className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-[#A1A1AA] uppercase">
              {group.groupName}
            </div>
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.href}
                  to={item.href}
                  end={item.href === '/'}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center justify-between px-3 py-2 rounded-xl text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-[#27272A] text-white'
                        : 'text-[#A1A1AA] hover:text-white hover:bg-[#27272A]/60'
                    )
                  }
                >
                  <div className="flex items-center">
                    <Icon className="w-4 h-4 mr-3 flex-shrink-0" />
                    <span>{item.name}</span>
                  </div>
                  {item.badge && (
                    <Badge className="ml-2 px-2 py-0 text-[10px] font-bold rounded-full bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]">
                      {item.badge}
                    </Badge>
                  )}
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Footer Info */}
      <div className="p-4 border-t border-[#27272A] text-xs text-[#A1A1AA]">
        <div className="flex items-center space-x-1.5 text-[#F9FAFB] font-medium mb-1">
          <Sparkles className="w-3.5 h-3.5 text-[#4ADE80]" />
          <span>Chryspar v1.0.0</span>
        </div>
        <div>POS Offline-First</div>
      </div>
    </aside>
  );
};
