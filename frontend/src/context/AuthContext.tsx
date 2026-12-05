import React, { createContext, useContext, useState, useEffect } from 'react';
import api from '../api/client';

export interface User {
  id: string;
  name: string;
  email?: string;
  role: 'OWNER' | 'MANAGER' | 'CASHIER';
}

export interface Company {
  id: string;
  name: string;
}

export interface Store {
  id: string;
  name: string;
}

interface AuthContextType {
  user: User | null;
  company: Company | null;
  store: Store | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (token: string, user: User, company: Company, store: Store, refreshToken?: string) => void;
  logout: () => void;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [store, setStore] = useState<Store | null>(null);
  const [token, setToken] = useState<string | null>(localStorage.getItem('chryspar_token'));
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const refreshProfile = async () => {
    const savedToken = localStorage.getItem('chryspar_token');
    if (!savedToken) {
      setIsLoading(false);
      return;
    }

    try {
      const response = await api.get('/auth/me');
      if (response.data.success) {
        const { user, company, stores, storeId } = response.data.data;
        setUser(user);
        setCompany(company);
        const currentStore = stores.find((s: Store) => s.id === storeId) || stores[0] || null;
        setStore(currentStore);
      }
    } catch (err) {
      console.error('Failed to verify token:', err);
      localStorage.removeItem('chryspar_token');
      localStorage.removeItem('chryspar_user');
      setToken(null);
      setUser(null);
      setCompany(null);
      setStore(null);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshProfile();
  }, []);

  const login = (
    newToken: string,
    newUser: User,
    newCompany: Company,
    newStore: Store,
    newRefreshToken?: string
  ) => {
    localStorage.setItem('chryspar_token', newToken);
    if (newRefreshToken) {
      localStorage.setItem('chryspar_refresh_token', newRefreshToken);
    }
    setToken(newToken);
    setUser(newUser);
    setCompany(newCompany);
    setStore(newStore);
  };

  const logout = () => {
    api.post('/auth/logout').catch(() => {});
    localStorage.removeItem('chryspar_token');
    localStorage.removeItem('chryspar_refresh_token');
    setToken(null);
    setUser(null);
    setCompany(null);
    setStore(null);
    window.location.href = '/login';
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        company,
        store,
        token,
        isAuthenticated: !!token && !!user,
        isLoading,
        login,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
