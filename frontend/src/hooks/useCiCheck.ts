import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../services/apiClient';
import { platformService } from '../services/platformService';
import type { CiCheck, EnvironmentName } from '../types/domain';

interface CiState {
  key: string;
  ci: CiCheck | null;
  error: string | null;
}

/** CI do próximo commit do ambiente. Consulta de novo quando `branch` muda ou em `refresh`. */
export function useCiCheck(appId: string, environment?: EnvironmentName, branch?: string) {
  const key = environment ? `${environment}:${branch}` : '';
  const [state, setState] = useState<CiState | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [settledAttempt, setSettledAttempt] = useState(-1);

  useEffect(() => {
    if (!environment) return;
    let current = true;
    const settle = (ci: CiCheck | null, error: string | null) => {
      // Uma resposta atrasada não pode aparecer em outro ambiente.
      if (!current) return;
      setState({ key, ci, error });
      setSettledAttempt(attempt);
    };
    platformService.getCi(appId, environment).then(
      (ci) => settle(ci, null),
      (err: unknown) => settle(null, errorMessage(err, 'não foi possível consultar o GitHub.')),
    );
    return () => {
      current = false;
    };
  }, [appId, environment, key, attempt]);

  const refresh = useCallback(() => setAttempt((n) => n + 1), []);
  const fresh = state?.key === key ? state : null;
  return {
    ci: fresh?.ci ?? null,
    error: fresh?.error ?? null,
    loading: fresh === null || settledAttempt !== attempt,
    refresh,
  };
}
