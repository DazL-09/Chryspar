import React from 'react';
import { useAuth } from '../context/AuthContext';
import { LogOut, Building2, Store as StoreIcon, UserCircle } from 'lucide-react';

export const Navbar: React.FC = () => {
  const { user, company, store, logout } = useAuth();

  return (
    <header className="h-16 bg-white border-b border-gray-200 px-6 flex items-center justify-between sticky top-0 z-20">
      <div className="flex items-center space-x-4">
        {/* Company & Store Tenant Badges */}
        <div className="flex items-center bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-1.5 rounded-lg text-sm font-medium shadow-sm">
          <Building2 className="w-4 h-4 mr-1.5 text-emerald-600" />
          <span className="font-semibold">{company?.name || 'Chryspar Business'}</span>
        </div>

        <div className="hidden sm:flex items-center bg-gray-100 text-gray-700 px-3 py-1.5 rounded-lg text-sm font-medium">
          <StoreIcon className="w-4 h-4 mr-1.5 text-gray-500" />
          <span>{store?.name || 'Toko Utama'}</span>
        </div>
      </div>

      <div className="flex items-center space-x-4">
        {/* User Info */}
        <div className="flex items-center space-x-3 text-right">
          <div className="hidden md:block">
            <div className="text-sm font-semibold text-gray-800">{user?.name}</div>
            <div className="text-xs text-emerald-600 font-medium tracking-wide uppercase">{user?.role}</div>
          </div>
          <UserCircle className="w-8 h-8 text-gray-400" />
        </div>

        {/* Logout Button */}
        <button
          onClick={logout}
          title="Keluar"
          className="flex items-center text-sm font-medium text-gray-500 hover:text-red-600 hover:bg-red-50 px-3 py-2 rounded-lg transition-colors border border-transparent hover:border-red-100"
        >
          <LogOut className="w-4 h-4 md:mr-1.5" />
          <span className="hidden md:inline">Keluar</span>
        </button>
      </div>
    </header>
  );
};
