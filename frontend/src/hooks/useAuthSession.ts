import { useCallback, useEffect, useState } from 'react';
import { platformService } from '../services/platformService';
import type { AuthUser } from '../types/domain';

export function useAuthSession() {
  const [user, setUser] = useState<AuthUser | null>(() => platformService.getCurrentUser());
  const [refreshKey, setRefreshKey] = useState(0);
  const [magicToken, setMagicToken] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');
    if (window.location.pathname === '/auth/verify' && token) {
      setMagicToken(token);
      return;
    }

    if (params.get('autostart') === '1' && !platformService.getCurrentUser()) {
      platformService
        .loginQuickProfile('jader@terabits.com.br')
        .then((u) => {
          setUser(u);
          window.history.replaceState({}, '', '/');
        })
        .catch(() => {
          // ignore if unavailable
        });
    }
  }, []);

  const handleAuthenticated = useCallback((authenticatedUser: AuthUser) => {
    setUser(authenticatedUser);
    setMagicToken(null);
    if (window.location.pathname === '/auth/verify') {
      window.history.replaceState({}, '', '/');
    }
  }, []);

  const handleLogout = useCallback(() => {
    platformService.logout();
    setUser(null);
    window.history.replaceState({}, '', '/');
  }, []);

  const handleRefreshKey = useCallback(() => {
    setUser(platformService.getCurrentUser());
    setRefreshKey((k) => k + 1);
  }, []);

  return {
    user,
    refreshKey,
    magicToken,
    handleAuthenticated,
    handleLogout,
    handleRefreshKey,
  };
}
