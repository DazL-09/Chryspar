import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { LogOut, Building2, Store as StoreIcon, Settings, ChevronDown, Check, Plus, Menu } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { resolveMediaUrl } from '@/lib/media';

function getInitials(name?: string): string {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

interface NavbarProps {
  onOpenMobileMenu?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ onOpenMobileMenu }) => {
  const { user, company, store, stores, selectStore, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <header className="h-16 bg-white border-b border-[#E5E7EB] px-4 sm:px-6 flex items-center justify-between gap-2 sticky top-0 z-20">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        {onOpenMobileMenu && (
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Buka menu navigasi"
            className="lg:hidden p-2 -ml-1 rounded-xl text-[#18181B] hover:bg-[#F4F4F5] transition-colors flex-shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}

        {/* Company & Store Tenant Badges */}
        <Badge variant="success" className="hidden sm:inline-flex px-3 py-1.5 rounded-full text-sm font-medium max-w-[200px]">
          <Building2 className="w-4 h-4 mr-1.5 text-[#15803D] flex-shrink-0" />
          <span className="font-semibold truncate">{company?.name || 'Chryspar Business'}</span>
        </Badge>

        <div className="min-w-0">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="group inline-flex items-center px-3 py-1.5 rounded-full text-xs sm:text-sm font-medium text-[#18181B] bg-[#F4F4F5] border border-[#E5E7EB] hover:bg-[#E5E7EB] transition-colors focus:outline-none focus:ring-2 focus:ring-[#18181B]/20 max-w-[160px] sm:max-w-[220px]"
              >
                <StoreIcon className="w-4 h-4 mr-1.5 text-[#71717A] flex-shrink-0" />
                <span className="truncate">{store?.name || 'Toko Utama'}</span>
                <ChevronDown className="w-3.5 h-3.5 ml-1.5 text-[#71717A] flex-shrink-0 transition-transform group-data-[state=open]:rotate-180" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-60">
              <DropdownMenuLabel>Pilih Toko</DropdownMenuLabel>
              {stores.length === 0 ? (
                <div className="px-2.5 py-2 text-sm text-[#71717A]">Tidak ada toko tersedia.</div>
              ) : (
                stores.map((s) => (
                  <DropdownMenuItem
                    key={s.id}
                    onSelect={() => selectStore(s.id)}
                    className={`justify-between ${
                      s.id === store?.id ? 'text-[#15803D] font-semibold focus:text-[#15803D]' : ''
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <StoreIcon className="w-4 h-4 text-[#71717A]" />
                      <span className="truncate">{s.name}</span>
                    </span>
                    {s.id === store?.id && <Check className="w-4 h-4 flex-shrink-0 text-[#15803D]" />}
                  </DropdownMenuItem>
                ))
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => navigate('/stores')} className="text-[#18181B] font-medium">
                <Plus className="w-4 h-4 text-[#71717A]" />
                <span>Tambah / Kelola Toko</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* User Profile Dropdown */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="flex items-center space-x-3 rounded-xl px-2.5 py-1.5 hover:bg-[#F4F4F5] transition-colors focus:outline-none focus:ring-2 focus:ring-[#18181B]/20"
          >
            <div className="hidden md:block text-right">
              <div className="text-sm font-semibold text-[#18181B]">{user?.name}</div>
              <div className="text-xs text-[#15803D] font-medium tracking-wide uppercase">{user?.role}</div>
            </div>
            {user?.avatar_url ? (
              <img
                src={resolveMediaUrl(user.avatar_url)}
                alt={user.name}
                className="w-9 h-9 rounded-full object-cover border border-[#E5E7EB]"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-[#18181B] text-white flex items-center justify-center text-xs font-bold">
                {getInitials(user?.name)}
              </div>
            )}
            <ChevronDown className="w-4 h-4 text-[#71717A]" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <div className="px-2.5 py-2 border-b border-[#E5E7EB] mb-1 md:hidden">
            <div className="text-sm font-semibold text-[#18181B] truncate">{user?.name}</div>
            <div className="text-xs text-[#15803D] font-medium uppercase">{user?.role}</div>
          </div>
          <DropdownMenuItem onSelect={() => navigate('/account')} className="py-2">
            <Settings className="text-[#71717A]" />
            <span>Pengaturan Akun</span>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => logout()}
            className="py-2 text-[#B91C1C] focus:bg-[#FEF2F2] focus:text-[#B91C1C]"
          >
            <LogOut />
            <span>Keluar</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
};
