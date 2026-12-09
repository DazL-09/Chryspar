import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { auth, getFirebaseIdToken } from '../config/firebase';
import { queryClient } from '../lib/queryClient';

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

// Response interceptor: handle 401 via getIdToken(true) retry, then cleanup on failure
api.interceptors.response.use(
  (response) => response,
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
        queryClient.clear();
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
