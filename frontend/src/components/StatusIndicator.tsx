import {
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  Loader2,
  RotateCcw,
  XCircle,
} from 'lucide-react';

export type IndicatorKind =
  | 'online'
  | 'offline'
  | 'checking'
  | 'untested'
  | 'running'
  | 'success'
  | 'failed'
  | 'rolled_back'
  | 'healthy'
  | 'unhealthy'
  | 'unknown'
  | 'connected'
  | 'disconnected'
  | 'active'
  | 'revoked';

interface StatusIndicatorProps {
  status: IndicatorKind;
  compact?: boolean;
}

const STATUS_CONFIG: Record<
  IndicatorKind,
  { label: string; colorClass: string; icon: 'ok' | 'err' | 'warn' | 'spin' | 'rollback' | 'muted' }
> = {
  online: { label: 'Online', colorClass: 'text-emerald-400', icon: 'ok' },
  offline: { label: 'Offline', colorClass: 'text-red-400', icon: 'err' },
  checking: { label: 'Testando SSH', colorClass: 'text-amber-400', icon: 'spin' },
  untested: { label: 'Não testada', colorClass: 'text-slate-400', icon: 'muted' },
  running: { label: 'Em execução', colorClass: 'text-blue-400', icon: 'spin' },
  success: { label: 'Sucesso', colorClass: 'text-emerald-400', icon: 'ok' },
  failed: { label: 'Falhou', colorClass: 'text-red-400', icon: 'err' },
  rolled_back: { label: 'Rollback', colorClass: 'text-amber-400', icon: 'rollback' },
  healthy: { label: 'Saudável', colorClass: 'text-emerald-400', icon: 'ok' },
  unhealthy: { label: 'Com falha', colorClass: 'text-red-400', icon: 'err' },
  unknown: { label: 'Aguardando', colorClass: 'text-slate-400', icon: 'muted' },
  connected: { label: 'Conectado', colorClass: 'text-emerald-400', icon: 'ok' },
  disconnected: { label: 'Desconectado', colorClass: 'text-red-400', icon: 'err' },
  active: { label: 'Ativo', colorClass: 'text-emerald-400', icon: 'ok' },
  revoked: { label: 'Revogado', colorClass: 'text-slate-400', icon: 'err' },
};

export function StatusIndicator({ status, compact = false }: StatusIndicatorProps) {
  const cfg = STATUS_CONFIG[status];
  const iconSize = compact ? 13 : 15;

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap shrink-0 ${
        compact ? 'text-xs' : 'text-sm'
      } ${cfg.colorClass}`}
    >
      {cfg.icon === 'ok' && <CheckCircle2 size={iconSize} aria-hidden="true" />}
      {cfg.icon === 'err' && <XCircle size={iconSize} aria-hidden="true" />}
      {cfg.icon === 'warn' && <AlertTriangle size={iconSize} aria-hidden="true" />}
      {cfg.icon === 'spin' && (
        <Loader2 size={iconSize} className="animate-spin" aria-hidden="true" />
      )}
      {cfg.icon === 'rollback' && <RotateCcw size={iconSize} aria-hidden="true" />}
      {cfg.icon === 'muted' && <CircleDashed size={iconSize} aria-hidden="true" />}
      <span>{cfg.label}</span>
    </span>
  );
}
