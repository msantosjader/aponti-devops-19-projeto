import { useCallback, useEffect, useState } from 'react';
import { onSessionExpired } from '../services/apiClient';
import { platformService } from '../services/platformService';
import type { AuthUser } from '../types/domain';

function magicTokenFromUrl(): string | null {
  if (window.location.pathname !== '/auth/verify') return null;
  return new URLSearchParams(window.location.search).get('token');
}

export function useAuthSession() {
  const [magicToken, setMagicToken] = useState(magicTokenFromUrl);
  const [user, setUser] = useState(() => platformService.getCurrentUser());
  const [expired, setExpired] = useState(false);

  useEffect(
    () =>
      onSessionExpired(() => {
        platformService.logout();
        setUser(null);
        setExpired(true);
      }),
    [],
  );

  const handleAuthenticated = useCallback((authenticated: AuthUser) => {
    window.history.replaceState({}, '', '/');
    setMagicToken(null);
    setExpired(false);
    setUser(authenticated);
  }, []);

  const handleLogout = useCallback(() => {
    platformService.logout();
    window.history.replaceState({}, '', '/');
    setExpired(false);
    setUser(null);
  }, []);

  // Um link novo vale mais que a sessão aberta: pode ser de outra pessoa.
  return {
    user: magicToken ? null : user,
    magicToken,
    expired,
    handleAuthenticated,
    handleLogout,
  };
}
