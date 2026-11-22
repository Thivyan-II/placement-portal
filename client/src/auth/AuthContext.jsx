import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, tokens, refreshAccessToken, onSessionExpired } from '../api/client';

const AuthContext = createContext(null);

/**
 * Holds the one authenticated user and their permission list. React Context is
 * enough for this; no external state library is needed.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | authenticated | anonymous

  const clearSession = useCallback(() => {
    tokens.clear();
    setUser(null);
    setStatus('anonymous');
  }, []);

  // Restore a session after a page reload using the stored refresh token.
  useEffect(() => {
    onSessionExpired(clearSession);
    let cancelled = false;
    (async () => {
      if (!tokens.refresh) return setStatus('anonymous');
      try {
        await refreshAccessToken(); // single-flight: safe under StrictMode's double effect
        const { data } = await api.get('/auth/me');
        if (!cancelled) {
          setUser(data);
          setStatus('authenticated');
        }
      } catch {
        if (!cancelled) clearSession();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clearSession]);

  const login = useCallback(async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    tokens.set(data);
    setUser(data.user);
    setStatus('authenticated');
    return data.user;
  }, []);

  const register = useCallback(async (payload) => {
    const { data } = await api.post('/auth/register', payload);
    tokens.set(data);
    setUser(data.user);
    setStatus('authenticated');
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    const refreshToken = tokens.refresh;
    clearSession();
    if (refreshToken) {
      try {
        await api.post('/auth/logout', { refreshToken });
      } catch {
        /* already logged out locally */
      }
    }
  }, [clearSession]);

  const reloadUser = useCallback(async () => {
    const { data } = await api.get('/auth/me');
    setUser(data);
  }, []);

  const value = useMemo(() => {
    const perms = new Set(user?.permissions || []);
    return {
      user,
      status,
      login,
      register,
      logout,
      reloadUser,
      /** UI convenience only. The server enforces every permission independently. */
      can: (...required) => required.every((p) => perms.has(p)),
      canAny: (...options) => options.some((p) => perms.has(p)),
    };
  }, [user, status, login, register, logout, reloadUser]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
