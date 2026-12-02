/**
 * Polaris Auth Context — JWT stored in SecureStore, persisted across sessions.
 */
import React, { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import {
  auth as authApi,
  discoverBackendServerUrl,
  ensureApiInitialized,
  setStoredBackendUrl,
  tokenStorage,
} from '../api';
import { User } from '../types';

interface AuthState {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  retrySession: () => Promise<boolean>;
}

const AuthContext = createContext<AuthState>({} as AuthState);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const restoreSession = useCallback(async (allowAutoDiscover: boolean): Promise<boolean> => {
    await ensureApiInitialized();
    const stored = await tokenStorage.get();
    if (!stored) return false;
    setToken(stored);

    try {
      const me = await authApi.me(5000);
      setUser(me);
      return true;
    } catch (err: any) {
      // Invalid/expired token -> clear credentials cleanly
      if (err?.response?.status === 401 || err?.response?.status === 403) {
        await tokenStorage.clear();
        setToken(null);
        setUser(null);
        return false;
      }

      // Network error (e.g. laptop hotspot IP changed) -> attempt auto-discovery once
      if (allowAutoDiscover && !err?.response) {
        const discovered = await discoverBackendServerUrl();
        if (discovered) {
          await setStoredBackendUrl(discovered, 'discovered');
          try {
            const me = await authApi.me(5000);
            setUser(me);
            return true;
          } catch {
            // Keep token for manual server reconfiguration
          }
        }
      }
      return false;
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        await restoreSession(true);
      } finally {
        setLoading(false);
      }
    })();
  }, [restoreSession]);

  const retrySession = useCallback(async () => {
    return restoreSession(false);
  }, [restoreSession]);

  const login = async (email: string, password: string) => {
    await ensureApiInitialized();
    const { access_token } = await authApi.login(email, password);
    await tokenStorage.set(access_token);
    setToken(access_token);
    const me = await authApi.me();
    setUser(me);
  };

  const register = async (email: string, username: string, password: string) => {
    await ensureApiInitialized();
    await authApi.register({ email, username, password, role: 'student' });
    await login(email, password);
  };

  const logout = async () => {
    await tokenStorage.clear();
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, login, register, logout, retrySession }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
