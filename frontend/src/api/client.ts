import axios from 'axios';

/**
 * PRODUCTION-READY AXIOS CLIENT
 * 
 * Features:
 * 1. Base URL configuration via Environment Variables.
 * 2. Automatic JWT Injection via Request Interceptors.
 * 3. Consistent timeout and header handling.
 */

// ── Configuration ────────────────────────────────────────────────────────────

let resolvedBaseUrl: string | null = null;
export let MEDIA_BASE_URL = '';

export function isCheckinPublicPage(): boolean {
  if (typeof window === 'undefined') return false;
  const path = `${window.location.pathname}${window.location.hash}${window.location.search}`;
  return /\/checkin(\/|\?|#|$)/i.test(path);
}

// Check if running inside Electron
const isElectron = typeof window !== 'undefined' && 
  (!!(window as any).electronAPI || navigator.userAgent.toLowerCase().includes('electron'));

export async function resolveBaseUrl(): Promise<string> {
  if (resolvedBaseUrl) return resolvedBaseUrl;

  if (isElectron) {
    const startTime = Date.now();

    // Guard: Only start polling after document is fully loaded or ready, or if it is already loaded
    if (document.readyState === 'loading') {
      await new Promise<void>((resolve) => {
        document.addEventListener('DOMContentLoaded', () => resolve(), { once: true });
      });
    }

    // Poll for window.electronAPI
    while (!(window as any).electronAPI) {
      if (Date.now() - startTime > 10000) { // 10 seconds timeout
        console.warn("[API] Timeout waiting for electronAPI");
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }

    if ((window as any).electronAPI && typeof (window as any).electronAPI.getBackendPort === 'function') {
      try {
        const port = await (window as any).electronAPI.getBackendPort();
        if (port) {
          resolvedBaseUrl = `http://127.0.0.1:${port}`;
          MEDIA_BASE_URL = resolvedBaseUrl;
          return resolvedBaseUrl;
        }
      } catch (err) {
        console.error("Failed to get backend port via electronAPI:", err);
      }
    }
  }

  // LAN/mobile check-in: SPA is served by Electron HTTPS gateway — API goes through /api proxy
  if (typeof window !== 'undefined' && window.location.origin) {
    const origin = window.location.origin;
    if (origin.startsWith('https://')) {
      resolvedBaseUrl = `${origin}/api`;
      MEDIA_BASE_URL = origin;
      return resolvedBaseUrl;
    }
  }

  try {
    const res = await fetch('./port.json');
    if (!res.ok) throw new Error('port.json not found');
    const { port } = await res.json();
    resolvedBaseUrl = `http://127.0.0.1:${port}`;
  } catch {
    const envUrl = import.meta.env.VITE_API_URL;
    if (envUrl) {
      resolvedBaseUrl = envUrl;
    } else if (typeof window !== 'undefined' && window.location.origin) {
      resolvedBaseUrl = `${window.location.origin}/api`;
    } else {
      resolvedBaseUrl = 'http://127.0.0.1:8700';
    }
  }
  MEDIA_BASE_URL = resolvedBaseUrl!.replace(/\/api\/?$/, '') || resolvedBaseUrl!;
  return resolvedBaseUrl!;
}

export const client = axios.create({
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000, // Increased to 15s for stability
});

// ── JWT Interceptor ──────────────────────────────────────────────────────────

/**
 * Global Request Interceptor:
 * Ensures every outgoing request includes the Student/Admin JWT if found in 
 * local storage. This allows us to scale with Role-Based Access Control (RBAC).
 */
client.interceptors.request.use(async (config) => {
  config.baseURL = await resolveBaseUrl();
  if (isCheckinPublicPage() || config.url?.includes('/attendance/checkin')) {
    delete config.headers.Authorization;
    return config;
  }
  const token = localStorage.getItem('access_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  } else {
    delete config.headers.Authorization;
  }
  return config;
});

// ── Error Handling Interceptor (Optional Placeholder) ─────────────────────────

let isRefreshing = false;
let redirectingToLogin = false;
let failedQueue: Array<{ resolve: (token: string) => void; reject: (err: any) => void }> = [];

function redirectToLogin() {
  if (isCheckinPublicPage()) return;
  if (redirectingToLogin) return;
  redirectingToLogin = true;
  localStorage.removeItem('access_token');
  localStorage.removeItem('refresh_token');
  localStorage.removeItem('user');
  const target = window.location.protocol === 'file:' ? '#/login' : '/login';
  if (!window.location.hash.includes('login') && !window.location.pathname.includes('login')) {
    window.location.href = target;
  }
}

const processQueue = (error: any, token: string | null = null) => {
  failedQueue.forEach(prom => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token as string);
    }
  });
  failedQueue = [];
};

client.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (error.response?.status === 401) {
      if (isCheckinPublicPage() || originalRequest.url?.includes('/attendance/checkin')) {
        return Promise.reject(error);
      }
      // Don't try to refresh if the failed request IS the login or refresh endpoint
      if (originalRequest.url?.includes('/auth/login') || originalRequest.url?.includes('/auth/refresh')) {
        redirectToLogin();
        return Promise.reject(error);
      }

      if (originalRequest.url?.includes('/teacher/dashboard') && !localStorage.getItem('access_token')) {
        return Promise.reject(error);
      }

      if (originalRequest._retry) {
        redirectToLogin();
        return Promise.reject(error);
      }

      if (isRefreshing) {
        return new Promise(function(resolve, reject) {
          failedQueue.push({ resolve, reject });
        }).then(token => {
          originalRequest.headers['Authorization'] = 'Bearer ' + token;
          return client(originalRequest);
        }).catch(err => {
          return Promise.reject(err);
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      const refreshToken = localStorage.getItem('refresh_token');
      if (!refreshToken) {
        isRefreshing = false;
        redirectToLogin();
        return Promise.reject(error);
      }

      try {
        const { data } = await axios.post(`${await resolveBaseUrl()}/auth/refresh`, {
          refresh_token: refreshToken
        });
        
        const newAccessToken = data.access_token;
        localStorage.setItem('access_token', newAccessToken);
        
        originalRequest.headers['Authorization'] = `Bearer ${newAccessToken}`;
        
        processQueue(null, newAccessToken);
        return client(originalRequest);
      } catch (err) {
        processQueue(err, null);
        
        redirectToLogin();
        return Promise.reject(err);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);