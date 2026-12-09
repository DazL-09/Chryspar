import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { LogOut, Building2, Store as StoreIcon, Settings, ChevronDown, Check } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { resolveMediaUrl } from '@/lib/media';

function getInitials(name?: string): string {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const Navbar: React.FC = () => {
  const { user, company, store, stores, selectStore, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [storeMenuOpen, setStoreMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const storeMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
      if (storeMenuRef.current && !storeMenuRef.current.contains(event.target as Node)) {
        setStoreMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        setStoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  return (
    <header className="h-16 bg-white border-b border-[#E5E7EB] px-6 flex items-center justify-between sticky top-0 z-20">
      <div className="flex items-center space-x-3">
        {/* Company & Store Tenant Badges */}
        <Badge variant="success" className="px-3 py-1.5 rounded-full text-sm font-medium">
          <Building2 className="w-4 h-4 mr-1.5 text-[#15803D]" />
          <span className="font-semibold">{company?.name || 'Chryspar Business'}</span>
        </Badge>

        <div className="relative hidden sm:block" ref={storeMenuRef}>
          <button
            type="button"
            onClick={() => setStoreMenuOpen((prev) => !prev)}
            aria-expanded={storeMenuOpen}
            aria-haspopup="menu"
            className="inline-flex items-center px-3 py-1.5 rounded-full text-sm font-medium text-[#18181B] bg-[#F4F4F5] border border-[#E5E7EB] hover:bg-[#E5E7EB] transition-colors focus:outline-none focus:ring-2 focus:ring-[#18181B]/20"
          >
            <StoreIcon className="w-4 h-4 mr-1.5 text-[#71717A]" />
            <span>{store?.name || 'Toko Utama'}</span>
            <ChevronDown className={`w-3.5 h-3.5 ml-1.5 text-[#71717A] transition-transform ${storeMenuOpen ? 'rotate-180' : ''}`} />
          </button>

          {storeMenuOpen && (
            <div
              role="menu"
              className="absolute left-0 mt-2 w-60 rounded-xl bg-white border border-[#E5E7EB] py-1.5 z-30"
            >
              <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
                Pilih Toko
              </div>
              {stores.length === 0 ? (
                <div className="px-3 py-2 text-sm text-[#71717A]">Tidak ada toko tersedia.</div>
              ) : (
                stores.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      selectStore(s.id);
                      setStoreMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 text-sm transition-colors hover:bg-[#F9FAFB] ${
                      s.id === store?.id ? 'text-[#15803D] font-semibold' : 'text-[#18181B]'
                    }`}
                  >
                    <span className="flex items-center truncate">
                      <StoreIcon className="w-4 h-4 mr-2 text-[#71717A]" />
                      <span className="truncate">{s.name}</span>
                    </span>
                    {s.id === store?.id && <Check className="w-4 h-4 flex-shrink-0" />}
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* User Profile Dropdown */}
      <div className="relative" ref={dropdownRef}>
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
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

        {menuOpen && (
          <div
            role="menu"
            className="absolute right-0 mt-2 w-56 rounded-xl bg-white border border-[#E5E7EB] py-1.5 z-30"
          >
            <div className="px-4 py-2 border-b border-[#E5E7EB] md:hidden">
              <div className="text-sm font-semibold text-[#18181B] truncate">{user?.name}</div>
              <div className="text-xs text-[#15803D] font-medium uppercase">{user?.role}</div>
            </div>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                navigate('/account');
              }}
              className="w-full flex items-center px-4 py-2.5 text-sm text-[#18181B] hover:bg-[#F9FAFB] transition-colors"
            >
              <Settings className="w-4 h-4 mr-2.5 text-[#71717A]" />
              Pengaturan Akun
            </button>
            <div className="my-1 border-t border-[#E5E7EB]" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                logout();
              }}
              className="w-full flex items-center px-4 py-2.5 text-sm text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors"
            >
              <LogOut className="w-4 h-4 mr-2.5" />
              Keluar
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
