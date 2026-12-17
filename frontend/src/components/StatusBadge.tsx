import { AlertTriangle, CheckCircle2, Clock, RotateCcw, WifiOff } from 'lucide-react';
import type { DeployStatus, HealthStatus, ServerStatus } from '../types/domain';

type BadgeVariant = ServerStatus | DeployStatus | HealthStatus;

const badgeConfig: Record<BadgeVariant, { label: string; className: string }> = {
  online: { label: 'Online', className: 'badge badge-success' },
  offline: { label: 'Offline', className: 'badge badge-danger' },
  checking: { label: 'Verificando...', className: 'badge badge-warning' },
  healthy: { label: 'Healthy (200)', className: 'badge badge-success' },
  unhealthy: { label: 'Unhealthy', className: 'badge badge-danger' },
  unknown: { label: 'Sem checagem', className: 'badge badge-neutral' },
  success: { label: 'Sucesso', className: 'badge badge-success' },
  failed: { label: 'Falhou', className: 'badge badge-danger' },
  rolled_back: { label: 'Rollback', className: 'badge badge-warning' },
  running: { label: 'Em execução', className: 'badge badge-info' },
};

export function StatusBadge({ status }: { status: BadgeVariant }) {
  const cfg = badgeConfig[status];

  const renderIcon = () => {
    if (status === 'online' || status === 'healthy' || status === 'success') {
      return <CheckCircle2 size={13} />;
    }
    if (status === 'offline') {
      return <WifiOff size={13} />;
    }
    if (status === 'unhealthy' || status === 'failed') {
      return <AlertTriangle size={13} />;
    }
    if (status === 'rolled_back') {
      return <RotateCcw size={13} />;
    }
    return <Clock size={13} />;
  };

  return (
    <span className={cfg.className}>
      {renderIcon()}
      {cfg.label}
    </span>
  );
}
