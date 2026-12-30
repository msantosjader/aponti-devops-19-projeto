import { useEffect, useEffectEvent } from 'react';

/** Repete `task` enquanto `enabled`. Espera cada resposta antes de marcar a próxima. */
export function usePolling(task: () => Promise<void>, enabled: boolean, intervalMs = 2500) {
  const run = useEffectEvent(task);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let timer: number;
    const tick = async () => {
      // Uma falha passageira não encerra o acompanhamento; a próxima volta tenta de novo.
      await run().catch(() => undefined);
      if (active) timer = window.setTimeout(tick, intervalMs);
    };
    timer = window.setTimeout(tick, intervalMs);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [enabled, intervalMs]);
}
