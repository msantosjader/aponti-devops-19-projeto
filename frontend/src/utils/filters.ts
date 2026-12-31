import type {
  AuditAction,
  AuditLog,
  DeployStatus,
  Deployment,
  EnvironmentName,
  ServerStatus,
  VpsServer,
} from '../types/domain';

export function computeResourcePercent(used: number | null, total: number | null): number {
  if (used === null || total === null || total <= 0) return 0;
  const raw = Math.round((used / total) * 100);
  return Math.max(0, Math.min(100, raw));
}

export type ResourceTone = 'nominal' | 'warning' | 'critical';

export function getResourceTone(percent: number): ResourceTone {
  if (percent >= 85) return 'critical';
  if (percent >= 65) return 'warning';
  return 'nominal';
}

/** O backend cadastra a VPS como offline; antes do primeiro teste isso ainda não se sabe. */
export function getServerIndicator(server: VpsServer): ServerStatus | 'untested' {
  return server.status === 'offline' && server.lastCheckedAt === null ? 'untested' : server.status;
}

export function computeServerSummary(servers: VpsServer[]) {
  const total = servers.length;
  const online = servers.filter((s) => s.status === 'online').length;
  const offline = servers.filter((s) => getServerIndicator(s) === 'offline').length;
  const rebootNeeded = servers.filter((s) => s.rebootRequired).length;
  const securityUpdates = servers.reduce((acc, s) => acc + (s.securityUpdates ?? 0), 0);
  return { total, online, offline, rebootNeeded, securityUpdates };
}

export interface DeploymentFilterCriteria {
  appId?: string;
  environment?: EnvironmentName | 'all';
  status?: DeployStatus | 'all';
  query?: string;
}

export function filterDeployments(
  deployments: Deployment[],
  criteria: DeploymentFilterCriteria,
): Deployment[] {
  const q = (criteria.query ?? '').trim().toLowerCase();
  return deployments.filter((dep) => {
    if (criteria.appId && criteria.appId !== 'all' && dep.appId !== criteria.appId) {
      return false;
    }
    if (
      criteria.environment &&
      criteria.environment !== 'all' &&
      dep.environment !== criteria.environment
    ) {
      return false;
    }
    if (criteria.status && criteria.status !== 'all' && dep.status !== criteria.status) {
      return false;
    }
    if (q) {
      const haystack =
        `${dep.appName} ${dep.versionTag} ${dep.commitSha} ${dep.commitMessage} ${dep.serverName} ${dep.triggeredBy}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export interface AuditFilterCriteria {
  action?: AuditAction | 'all';
  query?: string;
}

export function filterAuditLogs(logs: AuditLog[], criteria: AuditFilterCriteria): AuditLog[] {
  const q = (criteria.query ?? '').trim().toLowerCase();
  return logs.filter((log) => {
    if (criteria.action && criteria.action !== 'all' && log.action !== criteria.action) {
      return false;
    }
    if (q) {
      const haystack = `${log.actor} ${log.action} ${log.target} ${log.details}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) return 'Informe o e-mail corporativo.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return 'Informe um endereço de e-mail válido.';
  }
  return null;
}

export function validateEnvVarInput(key: string, value: string): string | null {
  const normalizedKey = key.trim().toUpperCase();
  if (!normalizedKey) return 'Informe o nome da variável (ex.: DATABASE_URL).';
  if (!/^[A-Z][A-Z0-9_]*$/.test(normalizedKey)) {
    return 'A chave deve iniciar com letra e conter apenas letras, números e underline (_).';
  }
  if (!value.trim()) return 'Informe o valor da variável.';
  return null;
}

export interface NewServerFormValues {
  name: string;
  host: string;
  sshPort: number;
  sshUser: string;
  sshPrivateKey: string;
  /** Na edição, a chave em branco mantém a atual. */
  keepsKey?: boolean;
}

export function validateServerInput(values: NewServerFormValues): string | null {
  if (!values.name.trim() || values.name.trim().length < 3) {
    return 'Informe um nome identificador com pelo menos 3 caracteres (ex.: vps-prod-02).';
  }
  const host = values.host.trim();
  if (!host || !/^[a-zA-Z0-9.:-]+$/.test(host)) {
    return 'Informe um IPv4 ou hostname válido para a VPS.';
  }
  if (!Number.isInteger(values.sshPort) || values.sshPort < 1 || values.sshPort > 65535) {
    return 'A porta SSH deve ser um número inteiro entre 1 e 65535.';
  }
  if (!values.sshUser.trim()) {
    return 'Informe o usuário SSH (ex.: deploy).';
  }
  if (!values.keepsKey && values.sshPrivateKey.trim().length < 16) {
    return 'Cole a chave privada SSH para autenticação segura (cifrada em repouso).';
  }
  return null;
}

export interface EnvironmentFormValues {
  branch: string;
  serverId: string;
  domain: string;
  port: number;
  healthPath: string;
}

export function validateEnvironmentInput(values: EnvironmentFormValues): string | null {
  if (!values.branch.trim()) return 'Informe a branch de deploy.';
  if (!values.serverId) return 'Selecione a VPS de destino.';
  if (!values.domain.trim() || !values.domain.includes('.')) {
    return 'Informe um domínio válido (ex.: api.terabits.com.br).';
  }
  if (!Number.isInteger(values.port) || values.port < 1 || values.port > 65535) {
    return 'A porta do container deve estar entre 1 e 65535.';
  }
  if (!values.healthPath.trim().startsWith('/')) {
    return 'O caminho de health check deve começar com "/" (ex.: /health).';
  }
  return null;
}

export interface NewAppFormValues extends EnvironmentFormValues {
  name: string;
  stack: string;
  repoFullName: string;
}

export function validateAppInput(values: NewAppFormValues): string | null {
  if (!/^[a-z0-9]([a-z0-9-]{0,48}[a-z0-9])?$/.test(values.name.trim())) {
    return 'Use um slug em minúsculas com letras, números e hífen (ex.: integrador-nfse).';
  }
  if (!values.stack.trim()) return 'Informe a stack da aplicação.';
  if (!values.repoFullName.trim()) return 'Selecione um repositório GitHub.';
  return validateEnvironmentInput(values);
}

export function formatAuditCsv(logs: AuditLog[]): string {
  const escape = (val: string) => `"${val.replace(/"/g, '""')}"`;
  const header = ['ID', 'Data/Hora', 'Ator', 'Ação', 'Alvo', 'Detalhes'].join(',');
  const rows = logs.map((l) =>
    [l.id, l.timestamp, l.actor, l.action, l.target, l.details].map(escape).join(','),
  );
  return [header, ...rows].join('\n');
}
