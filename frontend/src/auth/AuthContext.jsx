import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { authApi } from '../api/authApi.js';
import { refreshSession, setAccessToken, setSessionExpiredHandler } from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  // status: loading -> authenticated | anonymous
  const [state, setState] = useState({ status: 'loading', user: null });

  const clearSession = useCallback(() => {
    setAccessToken(null);
    queryClient.clear();
    setState({ status: 'anonymous', user: null });
  }, [queryClient]);

  // Restore the session from the refresh cookie on page load
  useEffect(() => {
    setSessionExpiredHandler(clearSession);
    refreshSession()
      .then((data) => setState({ status: 'authenticated', user: data.user }))
      .catch(() => setState({ status: 'anonymous', user: null }));
  }, [clearSession]);

  const startSession = useCallback((data) => {
    setAccessToken(data.accessToken);
    setState({ status: 'authenticated', user: data.user });
    return data.user;
  }, []);

  const value = useMemo(
    () => ({
      ...state,
      isAuthenticated: state.status === 'authenticated',
      login: async (credentials) => startSession(await authApi.login(credentials)),
      register: async (body) => startSession(await authApi.register(body)),
      logout: async () => {
        await authApi.logout().catch(() => {});
        clearSession();
      },
      /** Keeps the header in sync after profile edits. */
      updateUser: (patch) => setState((s) => ({ ...s, user: { ...s.user, ...patch } })),
    }),
    [state, startSession, clearSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
