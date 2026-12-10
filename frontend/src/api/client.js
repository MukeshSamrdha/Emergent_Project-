import axios from 'axios';

const baseURL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

let accessTokenMemory = null;
let onAuthExpired = null;

export function setAccessToken(token) {
  accessTokenMemory = token || null;
}

export function getAccessToken() {
  return accessTokenMemory;
}

export function registerAuthExpiredHandler(handler) {
  onAuthExpired = handler;
}

export const apiClient = axios.create({
  baseURL,
  timeout: 45000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  if (accessTokenMemory) {
    config.headers.Authorization = `Bearer ${accessTokenMemory}`;
  }
  return config;
});

let refreshPromise = null;

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const status = error.response?.status;
    const isAuthRoute =
      original?.url?.includes('/auth/login') ||
      original?.url?.includes('/auth/refresh') ||
      original?.url?.includes('/auth/register-business');

    if (status === 401 && !original?._retry && !isAuthRoute) {
      original._retry = true;
      try {
        if (!refreshPromise) {
          refreshPromise = axios
            .post(`${baseURL}/auth/refresh`, {}, { withCredentials: true })
            .finally(() => {
              refreshPromise = null;
            });
        }
        const refreshRes = await refreshPromise;
        const newToken = refreshRes.data?.data?.accessToken;
        if (newToken) {
          setAccessToken(newToken);
          original.headers.Authorization = `Bearer ${newToken}`;
          return apiClient(original);
        }
      } catch {
        setAccessToken(null);
        if (onAuthExpired) onAuthExpired();
      }
    }

    const message =
      error.response?.data?.error?.message || error.message || 'Request failed';
    const enriched = new Error(message);
    enriched.status = status;
    enriched.code = error.response?.data?.error?.code;
    enriched.details = error.response?.data?.error?.details;
    throw enriched;
  },
);

export async function fetchSystemHealth() {
  const response = await apiClient.get('/health');
  return response.data;
}

export async function fetchSystemReadiness() {
  const response = await apiClient.get('/ready', {
    validateStatus: (status) => status === 200 || status === 503,
  });
  return response.data;
}
