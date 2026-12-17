import { Clock, Cpu, HardDrive, MemoryStick, PackageCheck, RotateCw } from 'lucide-react';
import type { VpsServer } from '../types/domain';

export function ServerResources({ server }: { server: VpsServer }) {
  const ramPct = Math.round((server.ramUsedGb / server.ramTotalGb) * 100);
  const ramFree = (server.ramTotalGb - server.ramUsedGb).toFixed(1);
  const diskPct = Math.round((server.diskUsedGb / server.diskTotalGb) * 100);
  const diskFree = server.diskTotalGb - server.diskUsedGb;

  const barColor = (pct: number) =>
    pct >= 80 ? 'var(--danger)' : pct >= 60 ? 'var(--warning)' : 'var(--accent-cyan)';

  return (
    <div style={{ display: 'grid', gap: '0.65rem', fontSize: '0.78rem' }}>
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
            <Cpu size={13} /> CPU
          </span>
          <span className="mono">{server.cpuUsagePercent}%</span>
        </div>
        <div className="bar-track">
          <div
            className="bar-fill"
            style={{
              width: `${server.cpuUsagePercent}%`,
              background: barColor(server.cpuUsagePercent),
            }}
          />
        </div>
      </div>

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
            <MemoryStick size={13} /> RAM
          </span>
          <span className="mono">
            {server.ramUsedGb}/{server.ramTotalGb} GB ({ramFree} GB livres)
          </span>
        </div>
        <div className="bar-track">
          <div
            className="bar-fill"
            style={{ width: `${ramPct}%`, background: barColor(ramPct) }}
          />
        </div>
      </div>

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
            <HardDrive size={13} /> Armazenamento
          </span>
          <span className="mono">
            {server.diskUsedGb}/{server.diskTotalGb} GB ({diskFree} GB livres)
          </span>
        </div>
        <div className="bar-track">
          <div
            className="bar-fill"
            style={{ width: `${diskPct}%`, background: barColor(diskPct) }}
          />
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.45rem 0.85rem',
          paddingTop: '0.45rem',
          borderTop: '1px solid var(--border-subtle)',
          fontSize: '0.74rem',
          color: 'var(--text-secondary)',
        }}
      >
        {server.status === 'offline' ? (
          <span style={{ color: 'var(--danger)' }}>
            Telemetria indisponível — VPS inacessível via SSH
          </span>
        ) : (
          <>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <Clock size={12} color="#38bdf8" />
              Uptime: <strong className="mono">{server.uptime}</strong>{' '}
              <span style={{ color: 'var(--text-muted)' }}>({server.lastBootAt})</span>
            </span>

            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <PackageCheck
                size={12}
                color={server.securityUpdates > 0 ? '#f59e0b' : '#10b981'}
              />
              {server.pendingUpdates === 0 ? (
                <span style={{ color: 'var(--success)' }}>Sistema atualizado</span>
              ) : (
                <span>
                  <strong className="mono">{server.pendingUpdates}</strong> atualizações{' '}
                  {server.securityUpdates > 0 && (
                    <span style={{ color: 'var(--warning)' }}>
                      ({server.securityUpdates} segurança)
                    </span>
                  )}
                </span>
              )}
            </span>

            {server.rebootRequired && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                  color: 'var(--warning)',
                  fontWeight: 600,
                }}
              >
                <RotateCw size={12} /> Reboot pendente
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
