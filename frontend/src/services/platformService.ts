import {
  mockApps,
  mockAuditLogs,
  mockDeployments,
  mockEnvVars,
  mockGitHubIntegration,
  mockGitHubRepos,
  mockManagedUsers,
  mockServers,
  mockUser,
} from '../mocks/data';
import type {
  Application,
  AuditLog,
  AuthUser,
  Deployment,
  EnvironmentName,
  EnvVarItem,
  GitHubIntegration,
  GitHubRepoOption,
  ManagedUser,
  UserRole,
  VpsServer,
} from '../types/domain';

/**
 * Camada de serviço desacoplada dos componentes de UI.
 * Nesta etapa de wireframe de alta fidelidade, retorna dados tipados em memória.
 * Na integração com o backend, basta substituir as chamadas por `fetch` para a API FastAPI.
 */
class PlatformService {
  private servers: VpsServer[] = [...mockServers];
  private apps: Application[] = structuredClone(mockApps);
  private envVars: EnvVarItem[] = [...mockEnvVars];
  private deployments: Deployment[] = [...mockDeployments];
  private auditLogs: AuditLog[] = [...mockAuditLogs];
  private githubIntegration: GitHubIntegration = { ...mockGitHubIntegration };
  private managedUsers: ManagedUser[] = [...mockManagedUsers];

  async listUsers(): Promise<ManagedUser[]> {
    return [...this.managedUsers];
  }

  async createUser(input: {
    name: string;
    email: string;
    role: UserRole;
  }): Promise<ManagedUser> {
    const user: ManagedUser = {
      id: `usr-${Date.now()}`,
      name: input.name.trim(),
      email: input.email.trim().toLowerCase(),
      role: input.role,
      active: true,
      lastLoginAt: 'nunca',
    };
    this.managedUsers = [user, ...this.managedUsers];
    this.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      timestamp: 'agora',
      actor: mockUser.email,
      action: 'login',
      target: user.email,
      details: `Usuário ${user.name} criado com nível ${user.role}`,
    });
    return user;
  }

  async updateUserRole(userId: string, role: UserRole): Promise<void> {
    this.managedUsers = this.managedUsers.map((u) =>
      u.id === userId ? { ...u, role } : u,
    );
  }

  async toggleUserActive(userId: string): Promise<void> {
    this.managedUsers = this.managedUsers.map((u) =>
      u.id === userId ? { ...u, active: !u.active } : u,
    );
  }

  async requestMagicLink(email: string): Promise<{ sentTo: string }> {
    return { sentTo: email };
  }

  async verifyMagicLink(email: string): Promise<AuthUser> {
    const user: AuthUser = {
      ...mockUser,
      email,
    };
    this.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      timestamp: 'agora',
      actor: email,
      action: 'login',
      target: 'Magic Link',
      details: `Sessão autenticada via Magic Link para ${email}`,
    });
    return user;
  }

  async getGitHubIntegration(): Promise<GitHubIntegration> {
    return { ...this.githubIntegration };
  }

  async saveGitHubIntegration(input: {
    organization: string;
    token: string;
  }): Promise<GitHubIntegration> {
    const prefix = input.token.slice(0, 10) || 'github_pat';
    const suffix = input.token.slice(-4) || '9Z2k';
    this.githubIntegration = {
      organization: input.organization.trim(),
      tokenMasked: `${prefix}••••••••••••••••••••••${suffix}`,
      status: 'connected',
      scopes: ['repo:read', 'read:packages (GHCR)'],
      updatedAt: 'agora',
      updatedBy: mockUser.email,
    };
    this.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      timestamp: 'agora',
      actor: mockUser.email,
      action: 'env_update',
      target: 'Integração GitHub (Admin)',
      details: `Chave GitHub/GHCR atualizada para organização ${this.githubIntegration.organization}`,
    });
    return { ...this.githubIntegration };
  }

  async listServers(): Promise<VpsServer[]> {
    return [...this.servers];
  }

  async createServer(input: {
    name: string;
    host: string;
    sshPort: number;
    sshUser: string;
    provider: 'vps_propria' | 'aws' | 'outro';
  }): Promise<VpsServer> {
    const server: VpsServer = {
      id: `srv-${Date.now()}`,
      name: input.name,
      host: input.host,
      sshPort: input.sshPort,
      sshUser: input.sshUser,
      os: 'Ubuntu 24.04 LTS',
      provider: input.provider,
      status: 'online',
      dockerVersion: '27.3.1',
      composeVersion: 'v2.29.7',
      cpuUsagePercent: 12,
      ramUsedGb: 1.4,
      ramTotalGb: 8,
      diskUsedGb: 14,
      diskTotalGb: 80,
      uptime: '1d 02h 15m',
      lastBootAt: 'ontem 12:40',
      pendingUpdates: 0,
      securityUpdates: 0,
      rebootRequired: false,
      lastCheckedAt: 'agora',
    };
    this.servers = [server, ...this.servers];
    this.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      timestamp: 'agora',
      actor: mockUser.email,
      action: 'server_create',
      target: server.name,
      details: `VPS ${server.host}:${server.sshPort} cadastrada`,
    });
    return server;
  }

  async testServerConnection(serverId: string): Promise<VpsServer | undefined> {
    this.servers = this.servers.map((srv) =>
      srv.id === serverId
        ? {
            ...srv,
            status: 'online',
            lastCheckedAt: 'agora',
            cpuUsagePercent: srv.cpuUsagePercent || 15,
            ramUsedGb: srv.ramUsedGb || 1.9,
            uptime: srv.status === 'offline' ? '0d 00h 04m' : srv.uptime,
            lastBootAt: srv.status === 'offline' ? 'agora' : srv.lastBootAt,
          }
        : srv,
    );
    const updated = this.servers.find((s) => s.id === serverId);
    if (updated) {
      this.auditLogs.unshift({
        id: `aud-${Date.now()}`,
        timestamp: 'agora',
        actor: mockUser.email,
        action: 'server_test',
        target: updated.name,
        details: `Conexão SSH OK — Docker ${updated.dockerVersion} verificado`,
      });
    }
    return updated;
  }

  async listGitHubRepos(): Promise<GitHubRepoOption[]> {
    return mockGitHubRepos;
  }

  async listApps(): Promise<Application[]> {
    return structuredClone(this.apps);
  }

  async getApp(appId: string): Promise<Application | undefined> {
    const found = this.apps.find((a) => a.id === appId);
    return found ? structuredClone(found) : undefined;
  }

  async createApp(input: {
    name: string;
    stack: string;
    repoFullName: string;
    branch: string;
    environment: EnvironmentName;
    serverId: string;
    domain: string;
    port: number;
  }): Promise<Application> {
    const app: Application = {
      id: `app-${Date.now()}`,
      name: input.name,
      stack: input.stack,
      repoFullName: input.repoFullName,
      ghcrImage: `ghcr.io/${input.repoFullName}`,
      environments: [
        {
          environment: input.environment,
          serverId: input.serverId,
          branch: input.branch,
          domain: input.domain,
          port: input.port,
          healthPath: '/health',
          healthStatus: 'unknown',
          currentVersion: 'aguardando deploy',
          lastDeployAt: 'nunca',
        },
      ],
    };
    this.apps = [app, ...this.apps];
    return structuredClone(app);
  }

  async listEnvVars(appId: string, environment: EnvironmentName): Promise<EnvVarItem[]> {
    return this.envVars.filter((v) => v.appId === appId && v.environment === environment);
  }

  async saveEnvVar(input: {
    appId: string;
    environment: EnvironmentName;
    key: string;
    value: string;
    isSecret: boolean;
  }): Promise<EnvVarItem> {
    const item: EnvVarItem = {
      id: `env-${Date.now()}`,
      appId: input.appId,
      environment: input.environment,
      key: input.key.toUpperCase(),
      value: input.value,
      isSecret: input.isSecret,
      updatedAt: 'agora',
    };
    this.envVars = [item, ...this.envVars];
    const app = this.apps.find((a) => a.id === input.appId);
    this.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      timestamp: 'agora',
      actor: mockUser.email,
      action: 'env_update',
      target: `${app?.name ?? input.appId} (${input.environment})`,
      details: `Variável ${item.key} salva (${item.isSecret ? 'secreta' : 'pública'})`,
    });
    return item;
  }

  async deleteEnvVar(envId: string): Promise<void> {
    this.envVars = this.envVars.filter((v) => v.id !== envId);
  }

  async listDeployments(appId?: string): Promise<Deployment[]> {
    const list = appId
      ? this.deployments.filter((d) => d.appId === appId)
      : this.deployments;
    return [...list];
  }

  async triggerDeploy(
    appId: string,
    environment: EnvironmentName,
    targetServerId?: string,
  ): Promise<Deployment> {
    const app = this.apps.find((a) => a.id === appId);
    const env = app?.environments.find((e) => e.environment === environment);
    const resolvedServerId = targetServerId ?? env?.serverId;
    const srv = this.servers.find((s) => s.id === resolvedServerId);
    const sha = Math.random().toString(16).slice(2, 9);
    const versionTag = `v1.9.${Math.floor(Math.random() * 9) + 1}`;

    const deployment: Deployment = {
      id: `dep-${Date.now()}`,
      appId,
      appName: app?.name ?? appId,
      environment,
      serverName: srv?.name ?? 'vps-prod-01',
      versionTag,
      commitSha: sha,
      commitMessage: 'deploy disparado manualmente pelo painel',
      status: 'success',
      healthStatus: 'healthy',
      triggeredBy: mockUser.email,
      startedAt: 'agora',
      durationSeconds: 32,
      logs: [
        `[agora] Conectando via SSH em ${srv?.sshUser ?? 'deploy'}@${srv?.host ?? '177.54.142.18'}...`,
        `[agora] Pull da imagem ${app?.ghcrImage ?? 'ghcr.io/app'}:${sha} concluído`,
        `[agora] Subindo container ${app?.name}-${environment} na porta ${env?.port ?? 3000}...`,
        `[agora] Health check ${env?.healthPath ?? '/health'} -> HTTP 200 OK`,
        `[agora] Deploy ${versionTag} (${sha}) concluído com sucesso.`,
      ],
    };

    this.deployments = [deployment, ...this.deployments];
    if (env) {
      if (resolvedServerId) {
        env.serverId = resolvedServerId;
      }
      env.currentVersion = `${versionTag} (${sha})`;
      env.healthStatus = 'healthy';
      env.lastDeployAt = 'agora';
    }
    this.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      timestamp: 'agora',
      actor: mockUser.email,
      action: 'deploy',
      target: `${app?.name ?? appId} (${environment})`,
      details: `Deploy ${versionTag} (${sha}) na ${deployment.serverName} concluído`,
    });
    return deployment;
  }

  async rollbackDeployment(targetDeploymentId: string): Promise<Deployment | undefined> {
    const target = this.deployments.find((d) => d.id === targetDeploymentId);
    if (!target) return undefined;

    const app = this.apps.find((a) => a.id === target.appId);
    const env = app?.environments.find((e) => e.environment === target.environment);

    const rollbackDep: Deployment = {
      id: `dep-${Date.now()}`,
      appId: target.appId,
      appName: target.appName,
      environment: target.environment,
      serverName: target.serverName,
      versionTag: target.versionTag,
      commitSha: target.commitSha,
      commitMessage: `Rollback para ${target.versionTag} (${target.commitSha})`,
      status: 'rolled_back',
      healthStatus: 'healthy',
      triggeredBy: mockUser.email,
      startedAt: 'agora',
      durationSeconds: 19,
      logs: [
        `[agora] Iniciando rollback de ${target.appName} (${target.environment})...`,
        `[agora] Reapontando container para imagem em cache ${target.commitSha}`,
        `[agora] Health check ${env?.healthPath ?? '/health'} -> HTTP 200 OK`,
        `[agora] Rollback para ${target.versionTag} concluído em 19s.`,
      ],
    };

    this.deployments = [rollbackDep, ...this.deployments];
    if (env) {
      env.currentVersion = `${target.versionTag} (${target.commitSha})`;
      env.healthStatus = 'healthy';
      env.lastDeployAt = 'agora';
    }
    this.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      timestamp: 'agora',
      actor: mockUser.email,
      action: 'rollback',
      target: `${target.appName} (${target.environment})`,
      details: `Rollback para ${target.versionTag} (${target.commitSha}) executado`,
    });
    return rollbackDep;
  }

  async listAuditLogs(): Promise<AuditLog[]> {
    return [...this.auditLogs];
  }
}

export const platformService = new PlatformService();
