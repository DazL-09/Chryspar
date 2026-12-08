import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { LogOut, Building2, Store as StoreIcon, Settings, ChevronDown } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

function getInitials(name?: string): string {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const Navbar: React.FC = () => {
  const { user, company, store, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  return (
    <header className="h-16 bg-white border-b border-gray-200 px-6 flex items-center justify-between sticky top-0 z-20">
      <div className="flex items-center space-x-3">
        {/* Company & Store Tenant Badges */}
        <Badge variant="success" className="px-3 py-1.5 rounded-lg text-sm font-medium shadow-sm">
          <Building2 className="w-4 h-4 mr-1.5 text-emerald-600" />
          <span className="font-semibold">{company?.name || 'Chryspar Business'}</span>
        </Badge>

        <Badge variant="secondary" className="hidden sm:inline-flex px-3 py-1.5 rounded-lg text-sm font-medium text-gray-700">
          <StoreIcon className="w-4 h-4 mr-1.5 text-gray-500" />
          <span>{store?.name || 'Toko Utama'}</span>
        </Badge>
      </div>

      {/* User Profile Dropdown */}
      <div className="relative" ref={dropdownRef}>
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          className="flex items-center space-x-3 rounded-xl px-2.5 py-1.5 hover:bg-gray-100 transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
        >
          <div className="hidden md:block text-right">
            <div className="text-sm font-semibold text-gray-800">{user?.name}</div>
            <div className="text-xs text-emerald-600 font-medium tracking-wide uppercase">{user?.role}</div>
          </div>
          {user?.avatar_url ? (
            <img
              src={user.avatar_url}
              alt={user.name}
              className="w-9 h-9 rounded-full object-cover border border-gray-200"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-emerald-600 text-white flex items-center justify-center text-xs font-bold">
              {getInitials(user?.name)}
            </div>
          )}
          <ChevronDown className="w-4 h-4 text-gray-400" />
        </button>

        {menuOpen && (
          <div
            role="menu"
            className="absolute right-0 mt-2 w-56 rounded-xl bg-white border border-gray-200 shadow-lg py-1.5 z-30"
          >
            <div className="px-4 py-2 border-b border-gray-100 md:hidden">
              <div className="text-sm font-semibold text-gray-800 truncate">{user?.name}</div>
              <div className="text-xs text-emerald-600 font-medium uppercase">{user?.role}</div>
            </div>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                navigate('/account');
              }}
              className="w-full flex items-center px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
            >
              <Settings className="w-4 h-4 mr-2.5 text-gray-500" />
              Pengaturan Akun
            </button>
            <div className="my-1 border-t border-gray-100" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                logout();
              }}
              className="w-full flex items-center px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 transition-colors"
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
