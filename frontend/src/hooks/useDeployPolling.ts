import { useEffect } from 'react';
import { platformService } from '../services/platformService';
import type { Application, Deployment } from '../types/domain';

interface UseDeployPollingParams {
  runningDeploymentId: string | null;
  appId: string | undefined;
  onUpdate: (fresh: Deployment) => void;
  onComplete: (fresh: Deployment, refreshedApp: Application | null) => void;
  intervalMs?: number;
}

export function useDeployPolling({
  runningDeploymentId,
  appId,
  onUpdate,
  onComplete,
  intervalMs = 500,
}: UseDeployPollingParams) {
  useEffect(() => {
    if (!runningDeploymentId || !appId) return;
    let active = true;

    const timer = window.setInterval(async () => {
      const fresh = await platformService.getDeployment(runningDeploymentId);
      if (!active || !fresh) return;
      onUpdate(fresh);

      if (fresh.status !== 'running') {
        const refreshedApp = await platformService.getApp(appId);
        if (!active) return;
        onComplete(fresh, refreshedApp ?? null);
      }
    }, intervalMs);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [runningDeploymentId, appId, onUpdate, onComplete, intervalMs]);
}
