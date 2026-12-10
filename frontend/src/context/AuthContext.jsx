import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  apiClient,
  registerAuthExpiredHandler,
  setAccessToken,
} from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [organization, setOrganization] = useState(null);
  const [bootstrapping, setBootstrapping] = useState(true);

  const clearAuth = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setOrganization(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    const res = await apiClient.get('/auth/me');
    setUser(res.data.data.user);
    setOrganization(res.data.data.organization);
    return res.data.data;
  }, []);

  useEffect(() => {
    registerAuthExpiredHandler(clearAuth);
    let active = true;
    (async () => {
      try {
        const refreshRes = await apiClient.post('/auth/refresh');
        const token = refreshRes.data?.data?.accessToken;
        if (token && active) {
          setAccessToken(token);
          await refreshProfile();
        }
      } catch {
        if (active) clearAuth();
      } finally {
        if (active) setBootstrapping(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [clearAuth, refreshProfile]);

  const login = async (email, password) => {
    const res = await apiClient.post('/auth/login', { email, password });
    setAccessToken(res.data.data.accessToken);
    setUser(res.data.data.user);
    setOrganization(res.data.data.organization);
    return res.data.data;
  };

  const registerBusiness = async (payload) => {
    const res = await apiClient.post('/auth/register-business', payload);
    setAccessToken(res.data.data.accessToken);
    setUser(res.data.data.user);
    setOrganization(res.data.data.organization);
    return res.data.data;
  };

  const logout = async () => {
    try {
      await apiClient.post('/auth/logout');
    } finally {
      clearAuth();
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        organization,
        bootstrapping,
        isAuthenticated: Boolean(user),
        login,
        registerBusiness,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
