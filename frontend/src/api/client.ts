import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { auth, getFirebaseIdToken } from '../config/firebase';
import { clearAllTenantCache, invalidateCacheByPrefix } from './cache';

const MUTATING_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

function getResourcePrefix(url?: string): string | null {
  if (!url) return null;
  const pathOnly = url.split('?')[0];
  const segments = pathOnly.split('/').filter(Boolean);
  if (segments.length === 0) return null;
  return `/${segments[0]}`;
}

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api/v1',
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor: attach Firebase ID Token (or stored session token)
api.interceptors.request.use(
  async (config) => {
    const token = await getFirebaseIdToken(false);
    if (token) {
      config.headers['Authorization'] = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor: handle cache invalidation on mutations, 401 via getIdToken(true) retry, then cleanup on failure
api.interceptors.response.use(
  (response) => {
    const method = response.config?.method?.toUpperCase();
    if (method && MUTATING_METHODS.has(method) && response.status >= 200 && response.status < 300) {
      const resourcePrefix = getResourcePrefix(response.config?.url);
      if (resourcePrefix) {
        invalidateCacheByPrefix(resourcePrefix);
        if (resourcePrefix === '/inventory' || resourcePrefix === '/categories') {
          invalidateCacheByPrefix('/products');
        }
        if (resourcePrefix === '/products') {
          invalidateCacheByPrefix('/categories');
        }
        if (resourcePrefix === '/orders') {
          invalidateCacheByPrefix('/inventory');
        }
      }
      invalidateCacheByPrefix('/dashboard');
      invalidateCacheByPrefix('/reports');
      invalidateCacheByPrefix('/audit-logs');
    }
    return response;
  },
  async (error: AxiosError) => {
    const originalRequest = error.config as RetryableRequestConfig | undefined;

    if (error.response?.status === 401 && originalRequest && !originalRequest._retry && auth.currentUser) {
      originalRequest._retry = true;
      try {
        const freshToken = await getFirebaseIdToken(true);
        if (freshToken) {
          originalRequest.headers['Authorization'] = `Bearer ${freshToken}`;
          return api(originalRequest);
        }
      } catch {
        // Fall through to session cleanup
      }
    }

    if (error.response?.status === 401) {
      if (!window.location.pathname.startsWith('/login') && !window.location.pathname.startsWith('/register')) {
        localStorage.removeItem('chryspar_token');
        localStorage.removeItem('chryspar_refresh_token');
        localStorage.removeItem('chryspar_user');
        clearAllTenantCache();
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
