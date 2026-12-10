import axios from 'axios';

const baseURL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

export const apiClient = axios.create({
  baseURL,
  timeout: 15000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

export async function fetchSystemHealth() {
  const response = await apiClient.get('/health');
  return response.data;
}

export async function fetchSystemReadiness() {
  // Accept 503 degraded responses cleanly so UI displays exact dependency status
  const response = await apiClient.get('/ready', {
    validateStatus: (status) => status === 200 || status === 503,
  });
  return response.data;
}
