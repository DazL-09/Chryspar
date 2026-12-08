import React from 'react';
import { NavLink } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { SIDEBAR_NAV_GROUPS } from '../config/navigation';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export const Sidebar: React.FC = () => {
  return (
    <aside className="w-64 bg-slate-900 text-slate-100 flex flex-col flex-shrink-0 min-h-screen">
      {/* Brand Header */}
      <div className="h-16 px-6 flex items-center border-b border-slate-800">
        <div className="flex items-center space-x-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center shadow-lg shadow-emerald-500/20 text-white font-bold text-xl">
            C
          </div>
          <div>
            <div className="text-lg font-bold tracking-tight text-white flex items-center gap-1.5">
              <span>Chryspar</span>
              <Badge className="px-1.5 py-0 text-[10px] uppercase rounded bg-emerald-500/20 text-emerald-300 border-emerald-500/30">
                POS
              </Badge>
            </div>
            <div className="text-[11px] text-slate-400">Multi-Tenant CMS</div>
          </div>
        </div>
      </div>

      {/* Categorized Navigation Groups */}
      <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
        {SIDEBAR_NAV_GROUPS.map((group) => (
          <div key={group.groupName} className="space-y-1">
            <div className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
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
                      'flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800'
                    )
                  }
                >
                  <div className="flex items-center">
                    <Icon className="w-4 h-4 mr-3 flex-shrink-0" />
                    <span>{item.name}</span>
                  </div>
                  {item.badge && (
                    <Badge className="ml-2 px-1.5 py-0 text-[10px] font-bold rounded bg-amber-500/20 text-amber-300 border-amber-500/30">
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
      <div className="p-4 border-t border-slate-800 text-xs text-slate-400">
        <div className="flex items-center space-x-1.5 text-slate-300 font-medium mb-1">
          <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
          <span>Chryspar v1.0.0</span>
        </div>
        <div>POS Offline-First</div>
      </div>
    </aside>
  );
};
