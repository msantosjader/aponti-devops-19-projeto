import type { EnvironmentName, UserRole } from '../types/domain';

export function canManageUsers(role: UserRole): boolean {
  return role === 'admin';
}

export function canConfigureIntegrations(role: UserRole): boolean {
  return role === 'admin';
}

export function canCreateServer(role: UserRole): boolean {
  return role === 'admin';
}

export function canTestServer(role: UserRole): boolean {
  return role === 'admin' || role === 'developer';
}

export function canProvisionInfra(role: UserRole): boolean {
  return role === 'admin';
}

export function canCreateApp(role: UserRole): boolean {
  return role === 'admin' || role === 'developer';
}

export function canEditEnvVars(role: UserRole, environment: EnvironmentName): boolean {
  if (role === 'admin') return true;
  if (role === 'developer') return environment !== 'prod';
  return false;
}

export function canTriggerDeploy(role: UserRole, environment: EnvironmentName): boolean {
  if (role === 'admin') return true;
  if (role === 'developer') return environment !== 'prod';
  return false;
}

export function canRollback(role: UserRole, environment: EnvironmentName): boolean {
  return canTriggerDeploy(role, environment);
}

export function getRoleLabel(role: UserRole): string {
  switch (role) {
    case 'admin':
      return 'Admin (Gestor)';
    case 'developer':
      return 'Developer';
    case 'viewer':
      return 'Viewer';
  }
}

export function getRoleDescription(role: UserRole): string {
  switch (role) {
    case 'admin':
      return 'Acesso total: usuários, integrações GitHub/GHCR, VPS, produção e auditoria.';
    case 'developer':
      return 'Deploy, rollback e variáveis em dev/staging, cadastro de apps e testes SSH.';
    case 'viewer':
      return 'Somente leitura de visão geral, servidores, logs e trilha de auditoria.';
  }
}

export function getPermissionRestrictionMessage(
  role: UserRole,
  environment: EnvironmentName,
  actionLabel: string,
): string | null {
  if (canTriggerDeploy(role, environment)) return null;
  if (role === 'developer' && environment === 'prod') {
    return `Perfil Developer não possui permissão para ${actionLabel} em produção. Solicite a um Admin.`;
  }
  return `Perfil Viewer possui acesso somente leitura e não pode ${actionLabel}.`;
}
