import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import api from '../api/client';
import { queryClient } from '../lib/queryClient';
import { auth, googleProvider, isFirebaseConfigured } from '../config/firebase';

export interface User {
  id: string;
  name: string;
  email?: string;
  role: 'OWNER' | 'MANAGER' | 'CASHIER';
  mfa_enabled?: boolean;
  avatar_url?: string | null;
}

export interface Company {
  id: string;
  name: string;
}

export interface Store {
  id: string;
  name: string;
}

export interface MfaSetupData {
  secret: string;
  otpauth_url: string;
}

interface AuthContextType {
  user: User | null;
  company: Company | null;
  store: Store | null;
  stores: Store[];
  selectStore: (storeId: string) => void;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  needsOnboarding: boolean;
  mfaRequired: boolean;
  login: (token: string, user: User, company: Company, store: Store, refreshToken?: string) => void;
  loginWithEmail: (email: string, password: string) => Promise<{ mfaRequired: boolean; needsOnboarding: boolean }>;
  loginWithGoogle: () => Promise<{ mfaRequired: boolean; needsOnboarding: boolean }>;
  registerOwnerWithEmail: (input: {
    company_name: string;
    store_name?: string;
    name: string;
    email: string;
    password: string;
  }) => Promise<{ mfaRequired: boolean }>;
  completeOnboarding: (input: { company_name: string; store_name?: string; name?: string }) => Promise<void>;
  setupTotpMfa: () => Promise<MfaSetupData>;
  verifyTotpMfa: (code: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<{ mfaRequired: boolean; needsOnboarding: boolean }>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const ACTIVE_STORE_STORAGE_KEY = 'chryspar_active_store_id';

function clearLocalSession() {
  localStorage.removeItem('chryspar_token');
  localStorage.removeItem('chryspar_refresh_token');
  localStorage.removeItem('chryspar_user');
  localStorage.removeItem(ACTIVE_STORE_STORAGE_KEY);
  queryClient.clear();
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const activeCompanyIdRef = useRef<string | null>(null);
  const refreshProfilePromiseRef = useRef<Promise<{ mfaRequired: boolean; needsOnboarding: boolean }> | null>(null);
  const authActionInFlightRef = useRef<boolean>(false);
  const [user, setUser] = useState<User | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [store, setStore] = useState<Store | null>(null);
  const [stores, setStores] = useState<Store[]>([]);
  const [token, setToken] = useState<string | null>(localStorage.getItem('chryspar_token'));
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [needsOnboarding, setNeedsOnboarding] = useState<boolean>(false);
  const [mfaRequired, setMfaRequired] = useState<boolean>(false);

  const refreshProfile = async (): Promise<{ mfaRequired: boolean; needsOnboarding: boolean }> => {
    if (refreshProfilePromiseRef.current) {
      return refreshProfilePromiseRef.current;
    }

    const run = async (): Promise<{ mfaRequired: boolean; needsOnboarding: boolean }> => {
      const savedToken = localStorage.getItem('chryspar_token');
      if (!savedToken && !auth.currentUser) {
        setIsLoading(false);
        return { mfaRequired: false, needsOnboarding: false };
      }

      try {
        if (auth.currentUser) {
          const freshToken = await auth.currentUser.getIdToken(false);
          localStorage.setItem('chryspar_token', freshToken);
          setToken(freshToken);
        }

        const response = await api.get('/auth/me');
        if (response.data.success) {
          const { user: u, company: c, stores, storeId, mfa_verified } = response.data.data;
          const requiresMfa = (u.role === 'OWNER' || u.role === 'MANAGER') && !mfa_verified;
          if (activeCompanyIdRef.current && c?.id && activeCompanyIdRef.current !== c.id) {
            queryClient.clear();
          }
          activeCompanyIdRef.current = c?.id ?? null;
          setUser(u);
          setCompany(c);
          setStores(stores);
          const savedStoreId = localStorage.getItem(ACTIVE_STORE_STORAGE_KEY);
          const currentStore =
            stores.find((s: Store) => s.id === savedStoreId) ||
            stores.find((s: Store) => s.id === storeId) ||
            stores[0] ||
            null;
          setStore(currentStore);
          if (currentStore) {
            localStorage.setItem(ACTIVE_STORE_STORAGE_KEY, currentStore.id);
          }
          setNeedsOnboarding(false);
          setMfaRequired(requiresMfa);
          return { mfaRequired: requiresMfa, needsOnboarding: false };
        }
      } catch (err: any) {
        const code = err?.response?.data?.code;
        if (err?.response?.status === 403 && code === 'ONBOARDING_REQUIRED') {
          setNeedsOnboarding(true);
          setMfaRequired(false);
          return { mfaRequired: false, needsOnboarding: true };
        }
        console.error('Failed to verify token:', err);
        clearLocalSession();
        activeCompanyIdRef.current = null;
        setToken(null);
        setUser(null);
        setCompany(null);
        setStore(null);
        setStores([]);
        setNeedsOnboarding(false);
        setMfaRequired(false);
      } finally {
        setIsLoading(false);
      }
      return { mfaRequired: false, needsOnboarding: false };
    };

    const promise = run().finally(() => {
      refreshProfilePromiseRef.current = null;
    });
    refreshProfilePromiseRef.current = promise;
    return promise;
  };

  useEffect(() => {
    if (!isFirebaseConfigured) {
      refreshProfile();
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (authActionInFlightRef.current) {
        return;
      }
      if (fbUser) {
        const idToken = await fbUser.getIdToken();
        localStorage.setItem('chryspar_token', idToken);
        setToken(idToken);
        await refreshProfile();
      } else {
        await refreshProfile();
      }
    });
    return () => unsubscribe();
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
    if (activeCompanyIdRef.current && newCompany?.id && activeCompanyIdRef.current !== newCompany.id) {
      queryClient.clear();
    }
    activeCompanyIdRef.current = newCompany?.id ?? null;
    setToken(newToken);
    setUser(newUser);
    setCompany(newCompany);
    setStore(newStore);
    setStores(newStore ? [newStore] : []);
    if (newStore) {
      localStorage.setItem(ACTIVE_STORE_STORAGE_KEY, newStore.id);
    }
    setNeedsOnboarding(false);
  };

  const selectStore = (storeId: string) => {
    const next = stores.find((s) => s.id === storeId);
    if (!next) return;
    setStore(next);
    localStorage.setItem(ACTIVE_STORE_STORAGE_KEY, next.id);
  };

  const loginWithEmail = async (
    email: string,
    password: string
  ): Promise<{ mfaRequired: boolean; needsOnboarding: boolean }> => {
    if (isFirebaseConfigured) {
      authActionInFlightRef.current = true;
      try {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        const idToken = await cred.user.getIdToken(true);
        localStorage.setItem('chryspar_token', idToken);
        setToken(idToken);
        return await refreshProfile();
      } finally {
        authActionInFlightRef.current = false;
      }
    }

    const response = await api.post('/auth/login', { email, password });
    const { token: accessToken, refreshToken, user: u, company: c, store: s, mfa_verified } = response.data.data;
    login(accessToken, u, c, s, refreshToken);
    const requiresMfa = (u.role === 'OWNER' || u.role === 'MANAGER') && !mfa_verified;
    setMfaRequired(requiresMfa);
    return { mfaRequired: requiresMfa, needsOnboarding: false };
  };

  const loginWithGoogle = async (): Promise<{ mfaRequired: boolean; needsOnboarding: boolean }> => {
    authActionInFlightRef.current = true;
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const idToken = await cred.user.getIdToken(true);
      localStorage.setItem('chryspar_token', idToken);
      setToken(idToken);
      return await refreshProfile();
    } finally {
      authActionInFlightRef.current = false;
    }
  };

  const registerOwnerWithEmail = async (input: {
    company_name: string;
    store_name?: string;
    name: string;
    email: string;
    password: string;
  }): Promise<{ mfaRequired: boolean }> => {
    if (isFirebaseConfigured) {
      authActionInFlightRef.current = true;
      try {
        const cred = await createUserWithEmailAndPassword(auth, input.email, input.password);
        await updateProfile(cred.user, { displayName: input.name });
        const idToken = await cred.user.getIdToken();
        localStorage.setItem('chryspar_token', idToken);
        setToken(idToken);
        await completeOnboarding({
          company_name: input.company_name,
          store_name: input.store_name,
          name: input.name,
        });
        return { mfaRequired: true };
      } finally {
        authActionInFlightRef.current = false;
      }
    }

    const response = await api.post('/auth/register-owner', input);
    const { token: accessToken, refreshToken, user: u, company: c, store: s } = response.data.data;
    login(accessToken, u, c, s, refreshToken);
    setMfaRequired(true);
    return { mfaRequired: true };
  };

  const completeOnboarding = async (input: {
    company_name: string;
    store_name?: string;
    name?: string;
  }): Promise<void> => {
    await api.post('/auth/onboard', input);
    if (auth.currentUser) {
      const freshToken = await auth.currentUser.getIdToken(true);
      localStorage.setItem('chryspar_token', freshToken);
      setToken(freshToken);
    }
    await refreshProfile();
  };

  const setupTotpMfa = async (): Promise<MfaSetupData> => {
    const res = await api.post('/auth/mfa/setup');
    return res.data.data;
  };

  const verifyTotpMfa = async (code: string): Promise<void> => {
    await api.post('/auth/mfa/verify', { code });
    if (auth.currentUser) {
      const freshToken = await auth.currentUser.getIdToken(true);
      localStorage.setItem('chryspar_token', freshToken);
      setToken(freshToken);
    }
    setMfaRequired(false);
    await refreshProfile();
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Proceed with local & Firebase signOut regardless
    }
    try {
      await signOut(auth);
    } catch {
      // Ignore if not signed into Firebase
    }
    clearLocalSession();
    activeCompanyIdRef.current = null;
    setToken(null);
    setUser(null);
    setCompany(null);
    setStore(null);
    setStores([]);
    setNeedsOnboarding(false);
    setMfaRequired(false);
    window.location.href = '/login';
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        company,
        store,
        stores,
        selectStore,
        token,
        isAuthenticated: !!token && !!user && !mfaRequired && !needsOnboarding,
        isLoading,
        needsOnboarding,
        mfaRequired,
        login,
        loginWithEmail,
        loginWithGoogle,
        registerOwnerWithEmail,
        completeOnboarding,
        setupTotpMfa,
        verifyTotpMfa,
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
