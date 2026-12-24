import type { VpsServer } from '../types/domain';
import { computeResourcePercent, getResourceTone } from '../utils/filters';
import { formatNumber } from '../utils/format';

interface ServerMetricsBarProps {
  server: VpsServer;
  compact?: boolean;
}

function barFillClass(percent: number, offline: boolean): string {
  if (offline) return 'bg-slate-700';
  const tone = getResourceTone(percent);
  if (tone === 'critical') return 'bg-gradient-to-r from-red-600 to-red-400';
  if (tone === 'warning') return 'bg-gradient-to-r from-amber-600 to-amber-400';
  return 'bg-gradient-to-r from-blue-600 to-sky-400';
}

export function ServerMetricsBar({ server, compact = false }: ServerMetricsBarProps) {
  const isOffline = server.status === 'offline';
  // CPU e RAM mudam a todo instante; de uma VPS fora do ar, só o disco ainda diz algo.
  const cpu = isOffline ? null : server.cpuUsagePercent;
  const ram = isOffline ? null : server.ramUsedGb;

  const metrics = [
    {
      label: 'CPU',
      pct: Math.round(Math.max(0, Math.min(100, cpu ?? 0))),
      detail: cpu === null ? '—' : `${formatNumber(cpu)}%`,
    },
    {
      label: 'RAM',
      pct: computeResourcePercent(ram, server.ramTotalGb),
      detail: `${formatNumber(ram)} / ${formatNumber(server.ramTotalGb)} GB`,
    },
    {
      label: 'Disco',
      pct: computeResourcePercent(server.diskUsedGb, server.diskTotalGb),
      detail: `${formatNumber(server.diskUsedGb)} / ${formatNumber(server.diskTotalGb)} GB`,
    },
  ];

  return (
    <div className={compact ? 'grid grid-cols-3 gap-3' : 'grid grid-cols-1 sm:grid-cols-3 gap-4'}>
      {metrics.map((m) => (
        <div key={m.label} className="min-w-0">
          <div className="flex items-baseline justify-between gap-2 text-xs mb-1.5">
            <span className="font-medium text-slate-400">{m.label}</span>
            <span className="font-mono tabular-nums text-slate-200 truncate">{m.detail}</span>
          </div>
          <div
            className="h-1.5 w-full bg-slate-900 border border-blue-950/80 rounded-sm overflow-hidden"
            role="progressbar"
            aria-label={`${m.label} em ${server.name}`}
            aria-valuenow={m.pct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={`h-full transition-all duration-300 ${barFillClass(
                m.pct,
                isOffline && m.label !== 'Disco',
              )}`}
              style={{ width: `${m.pct}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
