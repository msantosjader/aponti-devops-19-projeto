import type {
  AppEnvironment,
  Application,
  AuditLog,
  AuthUser,
  CiCheck,
  Deployment,
  EnvVarItem,
  EnvironmentName,
  GitHubIntegration,
  GitHubRepoOption,
  JobTitle,
  ManagedUser,
  VpsServer,
} from '../types/domain';
import { apiRequest, getAuthToken, setAuthToken } from './apiClient';

const SESSION_USER_KEY = 'aponti_session_user_v1';

export type ServerInput = Pick<VpsServer, 'name' | 'host' | 'sshPort' | 'sshUser' | 'provider'> & {
  sshPrivateKey: string;
};

export type EnvironmentInput = Pick<
  AppEnvironment,
  'environment' | 'serverId' | 'branch' | 'domain' | 'port' | 'healthPath'
>;

export type AppInput = EnvironmentInput & Pick<Application, 'name' | 'stack' | 'repoFullName'>;

export type UserInput = Pick<ManagedUser, 'name' | 'email' | 'phone' | 'role'> & {
  jobTitleId: string | null;
};

export type JobTitleInput = Pick<JobTitle, 'name' | 'description'>;

const forceQuery = (force: boolean) => (force ? '?force=true' : '');

const verifications = new Map<string, Promise<AuthUser>>();

async function verify(token: string): Promise<AuthUser> {
  const session = await apiRequest<{ access_token: string; user: AuthUser }>('/auth/verify', {
    method: 'POST',
    body: { token },
    anonymous: true,
  });
  setAuthToken(session.access_token);
  localStorage.setItem(SESSION_USER_KEY, JSON.stringify(session.user));
  return session.user;
}

export const platformService = {
  // --- Sessão ---

  getCurrentUser(): AuthUser | null {
    const user = localStorage.getItem(SESSION_USER_KEY);
    return user && getAuthToken() ? (JSON.parse(user) as AuthUser) : null;
  },

  logout(): void {
    localStorage.removeItem(SESSION_USER_KEY);
    setAuthToken(null);
  },

  requestMagicLink: (email: string) =>
    apiRequest<{ message: string }>('/auth/magic-link', {
      method: 'POST',
      body: { email },
      anonymous: true,
    }),

  /** O link só vale uma vez; pedidos repetidos com o mesmo token dividem a resposta. */
  verifyMagicToken(token: string): Promise<AuthUser> {
    const pending = verifications.get(token) ?? verify(token);
    verifications.set(token, pending);
    return pending;
  },

  // --- Usuários e cargos ---

  listManagedUsers: () => apiRequest<ManagedUser[]>('/users'),
  createManagedUser: (input: UserInput) =>
    apiRequest<ManagedUser>('/users', { method: 'POST', body: input }),
  updateManagedUser: (id: string, changes: Partial<UserInput & { active: boolean }>) =>
    apiRequest<ManagedUser>(`/users/${id}`, { method: 'PATCH', body: changes }),

  listJobTitles: () => apiRequest<JobTitle[]>('/job-titles'),
  createJobTitle: (input: JobTitleInput) =>
    apiRequest<JobTitle>('/job-titles', { method: 'POST', body: input }),
  updateJobTitle: (id: string, input: JobTitleInput) =>
    apiRequest<JobTitle>(`/job-titles/${id}`, { method: 'PATCH', body: input }),
  deleteJobTitle: (id: string) => apiRequest<void>(`/job-titles/${id}`, { method: 'DELETE' }),

  // --- GitHub ---

  getGitHubIntegration: () => apiRequest<GitHubIntegration>('/integrations/github'),
  saveGitHubIntegration: (input: { organization: string; token: string }) =>
    apiRequest<GitHubIntegration>('/integrations/github', { method: 'PUT', body: input }),
  listGitHubRepos: () => apiRequest<GitHubRepoOption[]>('/github/repos'),

  // --- Servidores ---

  listServers: () => apiRequest<VpsServer[]>('/servers'),
  addServer: (input: ServerInput) =>
    apiRequest<VpsServer>('/servers', { method: 'POST', body: input }),
  updateServer: (id: string, changes: Partial<ServerInput>) =>
    apiRequest<VpsServer>(`/servers/${id}`, { method: 'PATCH', body: changes }),
  deleteServer: (id: string) => apiRequest<void>(`/servers/${id}`, { method: 'DELETE' }),
  /** Uma falha de conexão não é erro HTTP: vem em `status` e `lastError`. */
  testServerConnection: (id: string) =>
    apiRequest<VpsServer>(`/servers/${id}/test`, { method: 'POST' }),
  resetHostKey: (id: string) => apiRequest<void>(`/servers/${id}/host-key`, { method: 'DELETE' }),

  // --- Aplicações, ambientes e variáveis ---

  listApps: () => apiRequest<Application[]>('/apps'),
  getApp: (id: string) => apiRequest<Application>(`/apps/${id}`),
  createApp: (input: AppInput) => apiRequest<Application>('/apps', { method: 'POST', body: input }),
  updateApp: (id: string, stack: string) =>
    apiRequest<Application>(`/apps/${id}`, { method: 'PATCH', body: { stack } }),
  deleteApp: (id: string, force = false) =>
    apiRequest<void>(`/apps/${id}${forceQuery(force)}`, { method: 'DELETE' }),

  addEnvironment: (appId: string, input: EnvironmentInput) =>
    apiRequest<Application>(`/apps/${appId}/envs`, { method: 'POST', body: input }),
  updateEnvironment: (
    appId: string,
    environment: EnvironmentName,
    changes: Pick<EnvironmentInput, 'branch' | 'domain' | 'port' | 'healthPath'>,
  ) =>
    apiRequest<Application>(`/apps/${appId}/envs/${environment}`, {
      method: 'PATCH',
      body: changes,
    }),
  deleteEnvironment: (appId: string, environment: EnvironmentName, force = false) =>
    apiRequest<void>(`/apps/${appId}/envs/${environment}${forceQuery(force)}`, {
      method: 'DELETE',
    }),

  listEnvVars: (appId: string, environment: EnvironmentName) =>
    apiRequest<EnvVarItem[]>(`/apps/${appId}/envs/${environment}/vars`),
  /** Cria a variável ou, se a chave já existe, troca o valor. */
  saveEnvVar: (
    appId: string,
    environment: EnvironmentName,
    input: Pick<EnvVarItem, 'key' | 'value' | 'isSecret'>,
  ) =>
    apiRequest<EnvVarItem>(`/apps/${appId}/envs/${environment}/vars`, {
      method: 'POST',
      body: input,
    }),
  deleteEnvVar: (appId: string, environment: EnvironmentName, id: string) =>
    apiRequest<void>(`/apps/${appId}/envs/${environment}/vars/${id}`, { method: 'DELETE' }),

  // --- Deploys e auditoria ---

  listDeployments: (appId?: string) =>
    apiRequest<Deployment[]>(
      appId ? `/deployments?app_id=${encodeURIComponent(appId)}` : '/deployments',
    ),
  getDeployment: (id: string) => apiRequest<Deployment>(`/deployments/${id}/logs`),
  /** Saída atual do container, lida na VPS do deploy informado. */
  getContainerLogs: async (deploymentId: string) => {
    const response = await apiRequest<{ containerLogs: string[] | null }>(
      `/deployments/${deploymentId}/logs?container=true`,
    );
    return response.containerLogs ?? [];
  },
  /** Responde logo, com o deploy `running`; o andamento vem de `getDeployment`. */
  triggerDeploy: (
    appId: string,
    environment: EnvironmentName,
    serverId: string,
    ciOverrideReason?: string,
  ) =>
    apiRequest<Deployment>(`/apps/${appId}/deploy`, {
      method: 'POST',
      body: { environment, serverId, ...(ciOverrideReason && { ciOverrideReason }) },
    }),
  getCi: (appId: string, environment: EnvironmentName) =>
    apiRequest<CiCheck>(`/apps/${appId}/envs/${environment}/ci`),
  rollbackDeployment: (id: string) =>
    apiRequest<Deployment>(`/deployments/${id}/rollback`, { method: 'POST' }),

  listAuditLogs: () => apiRequest<AuditLog[]>('/audit-logs'),
};
