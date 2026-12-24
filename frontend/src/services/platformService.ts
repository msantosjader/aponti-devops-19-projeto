import {
  SEED_APPS,
  SEED_AUDIT_LOGS,
  SEED_DEPLOYMENTS,
  SEED_ENV_VARS,
  SEED_GITHUB_INTEGRATION,
  SEED_GITHUB_REPOS,
  SEED_SERVERS,
  SEED_USERS,
} from '../data/seedData';
import type {
  Application,
  AuditAction,
  AuditLog,
  AuthUser,
  Deployment,
  EnvVarItem,
  EnvironmentName,
  GitHubIntegration,
  GitHubRepoOption,
  ManagedUser,
  ProvisionRequest,
  ProvisionResponse,
  UserRole,
  VpsServer,
} from '../types/domain';
import { maskSecretToken } from '../utils/filters';
import { apiRequest, getApiSettings, setAuthToken } from './apiClient';

const STORE_KEY = 'aponti_platform_state_v1';
const SESSION_USER_KEY = 'aponti_session_user_v1';

interface LocalPlatformState {
  users: ManagedUser[];
  github: GitHubIntegration;
  servers: VpsServer[];
  apps: Application[];
  envVars: EnvVarItem[];
  deployments: Deployment[];
  auditLogs: AuditLog[];
}

function nowFormatted(): string {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}:${mi}`;
}

function timeStampOnly(): string {
  const d = new Date();
  return [d.getHours(), d.getMinutes(), d.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

function createInitialState(): LocalPlatformState {
  return {
    users: structuredClone(SEED_USERS),
    github: structuredClone(SEED_GITHUB_INTEGRATION),
    servers: structuredClone(SEED_SERVERS),
    apps: structuredClone(SEED_APPS),
    envVars: structuredClone(SEED_ENV_VARS),
    deployments: structuredClone(SEED_DEPLOYMENTS),
    auditLogs: structuredClone(SEED_AUDIT_LOGS),
  };
}

class PlatformService {
  private state: LocalPlatformState;
  private activeUser: AuthUser | null = null;
  private pendingMagicTokens = new Map<string, string>();
  private runningTimers = new Map<string, number[]>();

  constructor() {
    this.state = this.loadState();
    this.activeUser = this.loadSessionUser();
  }

  private loadState(): LocalPlatformState {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        return JSON.parse(raw) as LocalPlatformState;
      }
    } catch {
      // fallback to seed
    }
    return createInitialState();
  }

  private persist(): void {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(this.state));
    } catch {
      // ignore quota errors
    }
  }

  private loadSessionUser(): AuthUser | null {
    try {
      const raw = localStorage.getItem(SESSION_USER_KEY);
      return raw ? (JSON.parse(raw) as AuthUser) : null;
    } catch {
      return null;
    }
  }

  private saveSessionUser(user: AuthUser | null): void {
    this.activeUser = user;
    if (user) {
      localStorage.setItem(SESSION_USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(SESSION_USER_KEY);
    }
  }

  private isApiMode(): boolean {
    return getApiSettings().mode === 'api';
  }

  private pushAudit(action: AuditAction, target: string, details: string, actorOverride?: string) {
    const entry: AuditLog = {
      id: `aud-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: nowFormatted(),
      actor: actorOverride ?? this.activeUser?.email ?? 'sistema@terabits.com.br',
      action,
      target,
      details,
    };
    this.state.auditLogs = [entry, ...this.state.auditLogs];
    this.persist();
  }

  getCurrentUser(): AuthUser | null {
    return this.activeUser;
  }

  logout(): void {
    this.saveSessionUser(null);
    setAuthToken(null);
  }

  resetDemoState(): void {
    this.runningTimers.forEach((ids) => ids.forEach((id) => window.clearTimeout(id)));
    this.runningTimers.clear();
    this.state = createInitialState();
    this.persist();
  }

  // --- RF01: Auth Magic Link & RBAC ---

  async requestMagicLink(email: string): Promise<{
    sent: boolean;
    message: string;
    devMagicToken?: string;
  }> {
    const normalized = email.trim().toLowerCase();
    if (this.isApiMode()) {
      await apiRequest('/auth/magic-link', {
        method: 'POST',
        body: JSON.stringify({ email: normalized }),
      });
      return {
        sent: true,
        message: `Link de acesso enviado para ${normalized}. Verifique sua caixa de entrada ou o log stdout do FastAPI.`,
      };
    }

    const found = this.state.users.find((u) => u.email.toLowerCase() === normalized);
    if (!found) {
      throw new Error(
        `E-mail ${normalized} não cadastrado. Apenas contas corporativas autorizadas podem acessar.`,
      );
    }
    if (!found.active) {
      throw new Error(`O acesso para ${normalized} está revogado. Contate um Admin.`);
    }

    const token = `ml_${btoa(normalized).replace(/=/g, '')}_${Date.now().toString(36)}`;
    this.pendingMagicTokens.set(token, normalized);
    return {
      sent: true,
      message: `Link único gerado para ${normalized} (expira em 15 minutos).`,
      devMagicToken: token,
    };
  }

  async verifyMagicToken(token: string, fallbackEmail?: string): Promise<AuthUser> {
    if (this.isApiMode()) {
      const data = await apiRequest<{ access_token: string; user: AuthUser }>(
        `/auth/verify?token=${encodeURIComponent(token)}`,
      );
      setAuthToken(data.access_token);
      this.saveSessionUser(data.user);
      return data.user;
    }

    let email = this.pendingMagicTokens.get(token) ?? fallbackEmail;
    if (!email && token.startsWith('ml_')) {
      try {
        const parts = token.split('_');
        if (parts[1]) email = atob(parts[1]);
      } catch {
        // invalid token format
      }
    }

    const found = this.state.users.find(
      (u) => u.email.toLowerCase() === (email ?? '').toLowerCase() && u.active,
    );
    if (!found) {
      throw new Error('Token de acesso inválido, expirado ou usuário inativo.');
    }

    this.pendingMagicTokens.delete(token);
    found.lastLoginAt = nowFormatted();
    const authUser: AuthUser = {
      email: found.email,
      name: found.name,
      role: found.role,
    };
    this.saveSessionUser(authUser);
    setAuthToken(`local-jwt-${found.role}-${Date.now()}`);
    this.pushAudit(
      'login',
      found.email,
      `Autenticação via Magic Link concluída (perfil ${found.role})`,
      found.email,
    );
    return authUser;
  }

  async loginQuickProfile(email: string): Promise<AuthUser> {
    const res = await this.requestMagicLink(email);
    return this.verifyMagicToken(res.devMagicToken ?? 'direct', email);
  }

  // --- RF01: Gestão de Usuários (Admin) ---

  async listManagedUsers(): Promise<ManagedUser[]> {
    if (this.isApiMode()) {
      return apiRequest<ManagedUser[]>('/users');
    }
    return structuredClone(this.state.users);
  }

  async createManagedUser(input: {
    name: string;
    email: string;
    role: UserRole;
  }): Promise<ManagedUser> {
    if (this.isApiMode()) {
      return apiRequest<ManagedUser>('/users', {
        method: 'POST',
        body: JSON.stringify(input),
      });
    }

    const normalized = input.email.trim().toLowerCase();
    if (this.state.users.some((u) => u.email.toLowerCase() === normalized)) {
      throw new Error(`Já existe um usuário cadastrado com o e-mail ${normalized}.`);
    }

    const created: ManagedUser = {
      id: `usr-${Date.now()}`,
      name: input.name.trim(),
      email: normalized,
      role: input.role,
      active: true,
      lastLoginAt: 'nunca',
    };
    this.state.users = [created, ...this.state.users];
    this.pushAudit(
      'user_create',
      created.email,
      `Usuário ${created.name} cadastrado com perfil ${created.role}`,
    );
    return structuredClone(created);
  }

  async updateManagedUser(
    userId: string,
    patch: Partial<Pick<ManagedUser, 'role' | 'active'>>,
  ): Promise<ManagedUser> {
    if (this.isApiMode()) {
      return apiRequest<ManagedUser>(`/users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
    }

    let updated: ManagedUser | undefined;
    this.state.users = this.state.users.map((u) => {
      if (u.id === userId) {
        updated = { ...u, ...patch };
        return updated;
      }
      return u;
    });
    if (!updated) throw new Error('Usuário não encontrado.');

    const changes: string[] = [];
    if (patch.role) changes.push(`perfil alterado para ${patch.role}`);
    if (typeof patch.active === 'boolean') {
      changes.push(patch.active ? 'acesso reativado' : 'acesso revogado');
    }
    this.pushAudit('user_update', updated.email, changes.join(' · ') || 'Usuário atualizado');
    return structuredClone(updated);
  }

  // --- RF02: Integração GitHub & GHCR ---

  async getGitHubIntegration(): Promise<GitHubIntegration> {
    if (this.isApiMode()) {
      return apiRequest<GitHubIntegration>('/integrations/github');
    }
    return structuredClone(this.state.github);
  }

  async saveGitHubIntegration(input: {
    organization: string;
    token: string;
  }): Promise<GitHubIntegration> {
    if (this.isApiMode()) {
      return apiRequest<GitHubIntegration>('/integrations/github', {
        method: 'PUT',
        body: JSON.stringify(input),
      });
    }

    this.state.github = {
      organization: input.organization.trim(),
      tokenMasked: maskSecretToken(input.token),
      status: 'connected',
      scopes: ['repo:read', 'read:packages (GHCR)'],
      updatedAt: nowFormatted(),
      updatedBy: this.activeUser?.email ?? 'jader@terabits.com.br',
    };
    this.pushAudit(
      'integration_update',
      `github/${this.state.github.organization}`,
      'Personal Access Token cifrado e validado com GitHub API & GHCR',
    );
    return structuredClone(this.state.github);
  }

  async listGitHubRepos(): Promise<GitHubRepoOption[]> {
    if (this.isApiMode()) {
      return apiRequest<GitHubRepoOption[]>('/github/repos');
    }
    const org = this.state.github.organization || 'terabits-software';
    return SEED_GITHUB_REPOS.map((repo) => {
      const repoName = repo.fullName.split('/')[1] ?? repo.fullName;
      return {
        ...repo,
        fullName: `${org}/${repoName}`,
        suggestedImage: `ghcr.io/${org}/${repoName}`,
      };
    });
  }

  // --- RF03: Múltiplas VPS & Telemetria SSH ---

  async listServers(): Promise<VpsServer[]> {
    if (this.isApiMode()) {
      return apiRequest<VpsServer[]>('/servers');
    }
    return structuredClone(this.state.servers);
  }

  async addServer(input: {
    name: string;
    host: string;
    sshPort: number;
    sshUser: string;
    provider: VpsServer['provider'];
    sshPrivateKey: string;
  }): Promise<VpsServer> {
    if (this.isApiMode()) {
      return apiRequest<VpsServer>('/servers', {
        method: 'POST',
        body: JSON.stringify({
          name: input.name,
          host: input.host,
          ssh_port: input.sshPort,
          ssh_user: input.sshUser,
          provider: input.provider,
          ssh_private_key: input.sshPrivateKey,
        }),
      });
    }

    const server: VpsServer = {
      id: `srv-${Date.now()}`,
      name: input.name.trim(),
      host: input.host.trim(),
      sshPort: input.sshPort,
      sshUser: input.sshUser.trim(),
      os: 'Ubuntu 24.04.1 LTS',
      provider: input.provider,
      status: 'online',
      dockerVersion: '27.3.1',
      composeVersion: 'v2.29.7',
      cpuUsagePercent: 11,
      ramUsedGb: 1.4,
      ramTotalGb: 8,
      diskUsedGb: 16,
      diskTotalGb: 80,
      uptime: '0d 00h 18m',
      lastBootAt: nowFormatted(),
      pendingUpdates: 0,
      securityUpdates: 0,
      rebootRequired: false,
      lastCheckedAt: 'agora',
    };

    this.state.servers = [server, ...this.state.servers];
    this.pushAudit(
      'server_create',
      server.name,
      `VPS ${server.host}:${server.sshPort} cadastrada (chave SSH cifrada em repouso)`,
    );
    return structuredClone(server);
  }

  async testServerConnection(serverId: string): Promise<VpsServer> {
    if (this.isApiMode()) {
      return apiRequest<VpsServer>(`/servers/${serverId}/test`, { method: 'POST' });
    }

    // Brief realistic SSH handshake delay
    await new Promise((resolve) => window.setTimeout(resolve, 450));

    let updated: VpsServer | undefined;
    this.state.servers = this.state.servers.map((srv) => {
      if (srv.id !== serverId) return srv;
      const wasOffline = srv.status === 'offline';
      updated = {
        ...srv,
        status: 'online',
        lastCheckedAt: 'agora',
        cpuUsagePercent: wasOffline
          ? 14
          : Math.max(8, Math.min(82, srv.cpuUsagePercent + (Math.random() > 0.5 ? 2 : -2))),
        ramUsedGb: wasOffline ? 1.8 : srv.ramUsedGb,
        uptime: wasOffline ? '0d 00h 06m' : srv.uptime,
        lastBootAt: wasOffline ? nowFormatted() : srv.lastBootAt,
      };
      return updated;
    });

    if (!updated) throw new Error('Servidor VPS não encontrado.');

    this.pushAudit(
      'server_test',
      updated.name,
      `Conexão SSH OK (${updated.sshUser}@${updated.host}:${updated.sshPort}) — Docker ${updated.dockerVersion} / CPU ${updated.cpuUsagePercent}%`,
    );
    return structuredClone(updated);
  }

  // --- Endpoint real do backend: POST /api/v1/provision ---

  async requestProvision(req: ProvisionRequest): Promise<ProvisionResponse> {
    if (this.isApiMode()) {
      return apiRequest<ProvisionResponse>('/provision', {
        method: 'POST',
        body: JSON.stringify(req),
      });
    }

    await new Promise((resolve) => window.setTimeout(resolve, 350));
    const providerLabel = req.provider === 'aws' ? 'AWS EC2 (sa-east-1)' : 'VPS Linux Própria';
    const resourceName = req.provider === 'aws' ? 'aws_instance.aponti_vps_01' : 'null_resource.vps_ubuntu_bootstrap';
    const plan: ProvisionResponse = {
      status: 'success',
      message: `Plano Terraform gerado para ${providerLabel}: ${req.prompt.slice(0, 72)}`,
      plan: {
        provider: req.provider,
        os: 'Ubuntu 24.04 LTS',
        resources: [
          resourceName,
          'module.docker_engine_27',
          'module.nginx_reverse_proxy',
          'module.ufw_firewall_22_80_443',
          'module.deploy_user_ssh',
        ],
        packages: ['docker-ce 27.3', 'docker-compose-plugin', 'nginx', 'ufw', 'unattended-upgrades'],
        ports: [22, 80, 443],
        terraformSnippet: `# Plano IaC — Aponti DevOps (RNF03)\nresource "${resourceName.split('.')[0]}" "${resourceName.split('.')[1]}" {\n  # Provedor: ${providerLabel}\n  # Solicitação: ${req.prompt.replace(/\n/g, ' ')}\n  provisioner "remote-exec" {\n    scripts = ["infra/terraform/scripts/bootstrap-ubuntu.sh"]\n  }\n}`,
      },
    };
    this.pushAudit(
      'provision',
      providerLabel,
      `Plano IaC/Terraform gerado (${plan.plan?.resources.length ?? 0} recursos)`,
    );
    return plan;
  }

  // --- RF04: Aplicações & Ambientes ---

  async listApps(): Promise<Application[]> {
    if (this.isApiMode()) {
      return apiRequest<Application[]>('/apps');
    }
    return structuredClone(this.state.apps);
  }

  async getApp(appId: string): Promise<Application | undefined> {
    if (this.isApiMode()) {
      return apiRequest<Application>(`/apps/${appId}`);
    }
    const found = this.state.apps.find((a) => a.id === appId);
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
    healthPath: string;
  }): Promise<Application> {
    if (this.isApiMode()) {
      return apiRequest<Application>('/apps', {
        method: 'POST',
        body: JSON.stringify(input),
      });
    }

    const app: Application = {
      id: `app-${Date.now()}`,
      name: input.name.trim(),
      stack: input.stack.trim(),
      repoFullName: input.repoFullName.trim(),
      ghcrImage: `ghcr.io/${input.repoFullName.trim()}`,
      environments: [
        {
          environment: input.environment,
          serverId: input.serverId,
          branch: input.branch.trim(),
          domain: input.domain.trim(),
          port: input.port,
          healthPath: input.healthPath.trim(),
          healthStatus: 'unknown',
          currentVersion: 'aguardando deploy',
          lastDeployAt: 'nunca',
        },
      ],
    };

    this.state.apps = [app, ...this.state.apps];
    this.pushAudit(
      'deploy',
      `${app.name} (${input.environment})`,
      `Aplicação cadastrada a partir de ${app.repoFullName} (${input.branch})`,
    );
    return structuredClone(app);
  }

  // --- RF05: Variáveis de Ambiente ---

  async listEnvVars(appId: string, environment: EnvironmentName): Promise<EnvVarItem[]> {
    if (this.isApiMode()) {
      return apiRequest<EnvVarItem[]>(`/apps/${appId}/envs/${environment}/vars`);
    }
    return this.state.envVars
      .filter((v) => v.appId === appId && v.environment === environment)
      .map((v) => ({
        ...v,
        value: v.isSecret ? '••••••••' : v.value,
      }));
  }

  async saveEnvVar(input: {
    appId: string;
    environment: EnvironmentName;
    key: string;
    value: string;
    isSecret: boolean;
  }): Promise<EnvVarItem> {
    if (this.isApiMode()) {
      return apiRequest<EnvVarItem>(`/apps/${input.appId}/envs/${input.environment}/vars`, {
        method: 'POST',
        body: JSON.stringify(input),
      });
    }

    const item: EnvVarItem = {
      id: `env-${Date.now()}`,
      appId: input.appId,
      environment: input.environment,
      key: input.key.trim().toUpperCase(),
      value: input.isSecret ? '••••••••' : input.value.trim(),
      isSecret: input.isSecret,
      updatedAt: nowFormatted(),
    };
    this.state.envVars = [item, ...this.state.envVars];
    const app = this.state.apps.find((a) => a.id === input.appId);
    this.pushAudit(
      'env_update',
      `${app?.name ?? input.appId} (${input.environment})`,
      `Variável ${item.key} adicionada (${item.isSecret ? 'secreta / cifrada' : 'pública'})`,
    );
    return structuredClone(item);
  }

  async deleteEnvVar(
    appId: string,
    environment: EnvironmentName,
    envId: string,
  ): Promise<void> {
    if (this.isApiMode()) {
      await apiRequest(`/apps/${appId}/envs/${environment}/vars/${envId}`, {
        method: 'DELETE',
      });
      return;
    }

    const target = this.state.envVars.find((v) => v.id === envId);
    this.state.envVars = this.state.envVars.filter((v) => v.id !== envId);
    const app = this.state.apps.find((a) => a.id === appId);
    this.pushAudit(
      'env_update',
      `${app?.name ?? appId} (${environment})`,
      `Variável ${target?.key ?? envId} removida`,
    );
  }

  // --- RF06 & RF07 & TASK-11: Deploy Assíncrono com Polling de Logs e Rollback ---

  async listDeployments(appId?: string): Promise<Deployment[]> {
    if (this.isApiMode()) {
      const qs = appId ? `?app_id=${encodeURIComponent(appId)}` : '';
      return apiRequest<Deployment[]>(`/deployments${qs}`);
    }
    const list = appId
      ? this.state.deployments.filter((d) => d.appId === appId)
      : this.state.deployments;
    return structuredClone(list);
  }

  async getDeployment(deploymentId: string): Promise<Deployment | undefined> {
    if (this.isApiMode()) {
      return apiRequest<Deployment>(`/deployments/${deploymentId}/logs`);
    }
    const found = this.state.deployments.find((d) => d.id === deploymentId);
    return found ? structuredClone(found) : undefined;
  }

  async triggerDeploy(
    appId: string,
    environment: EnvironmentName,
    targetServerId?: string,
  ): Promise<Deployment> {
    if (this.isApiMode()) {
      return apiRequest<Deployment>(`/apps/${appId}/deploy`, {
        method: 'POST',
        body: JSON.stringify({ environment, server_id: targetServerId }),
      });
    }

    const app = this.state.apps.find((a) => a.id === appId);
    const env = app?.environments.find((e) => e.environment === environment);
    const resolvedServerId = targetServerId ?? env?.serverId;
    const srv = this.state.servers.find((s) => s.id === resolvedServerId);

    if (srv && srv.status === 'offline') {
      throw new Error(
        `A VPS ${srv.name} está offline. Teste a conexão SSH ou selecione outra VPS online antes do deploy.`,
      );
    }

    const sha = Math.random().toString(16).slice(2, 9);
    const minorPatch = Math.floor(Math.random() * 9) + 1;
    const versionTag = `v1.9.${minorPatch}`;
    const envCount = this.state.envVars.filter(
      (v) => v.appId === appId && v.environment === environment,
    ).length;

    const depId = `dep-${Date.now()}`;
    const deployment: Deployment = {
      id: depId,
      appId,
      appName: app?.name ?? appId,
      environment,
      serverName: srv?.name ?? 'vps-prod-01',
      versionTag,
      commitSha: sha,
      commitMessage: `deploy manual na branch ${env?.branch ?? 'main'}`,
      status: 'running',
      healthStatus: 'unknown',
      triggeredBy: this.activeUser?.email ?? 'jader@terabits.com.br',
      startedAt: nowFormatted(),
      durationSeconds: 1,
      logs: [
        `[${timeStampOnly()}] Conectando via SSH em ${srv?.sshUser ?? 'deploy'}@${srv?.host ?? '177.54.142.18'}:${srv?.sshPort ?? 22}...`,
      ],
    };

    this.state.deployments = [deployment, ...this.state.deployments];
    this.persist();

    // Progressive asynchronous log steps (TASK-11 polling simulation)
    const steps: Array<{ delayMs: number; log: string; finish?: boolean }> = [
      {
        delayMs: 600,
        log: `Autenticando no GHCR (${app?.ghcrImage ?? 'ghcr.io/terabits-software'}) com PAT cifrado... OK`,
      },
      {
        delayMs: 1200,
        log: `docker pull ${app?.ghcrImage ?? 'ghcr.io/app'}:${sha} — imagem baixada com sucesso`,
      },
      {
        delayMs: 1800,
        log: `Gravando .env.${environment} (${envCount} variáveis decifradas em memória) e executando docker compose -p ${app?.name}-${environment} up -d --remove-orphans`,
      },
      {
        delayMs: 2400,
        log: `Validando health check GET http://127.0.0.1:${env?.port ?? 3000}${env?.healthPath ?? '/health'} -> HTTP 200 OK`,
        finish: true,
      },
    ];

    const timers: number[] = [];
    steps.forEach((step, idx) => {
      const t = window.setTimeout(() => {
        const current = this.state.deployments.find((d) => d.id === depId);
        if (!current) return;
        current.logs.push(`[${timeStampOnly()}] ${step.log}`);
        current.durationSeconds = (idx + 1) * 7;

        if (step.finish) {
          current.logs.push(
            `[${timeStampOnly()}] Deploy ${versionTag} (${sha}) concluído com sucesso em ${current.durationSeconds}s.`,
          );
          current.status = 'success';
          current.healthStatus = 'healthy';
          const appRef = this.state.apps.find((a) => a.id === appId);
          const envRef = appRef?.environments.find((e) => e.environment === environment);
          if (envRef) {
            if (resolvedServerId) envRef.serverId = resolvedServerId;
            envRef.currentVersion = `${versionTag} (${sha})`;
            envRef.healthStatus = 'healthy';
            envRef.lastDeployAt = nowFormatted();
          }
          this.pushAudit(
            'deploy',
            `${app?.name ?? appId} (${environment})`,
            `Deploy ${versionTag} (${sha}) na ${current.serverName} concluído com HTTP 200 OK`,
          );
          this.runningTimers.delete(depId);
        }
        this.persist();
      }, step.delayMs);
      timers.push(t);
    });
    this.runningTimers.set(depId, timers);

    return structuredClone(deployment);
  }

  async rollbackDeployment(targetDeploymentId: string): Promise<Deployment> {
    if (this.isApiMode()) {
      return apiRequest<Deployment>(`/deployments/${targetDeploymentId}/rollback`, {
        method: 'POST',
      });
    }

    const target = this.state.deployments.find((d) => d.id === targetDeploymentId);
    if (!target) throw new Error('Deploy de referência não encontrado para rollback.');

    const app = this.state.apps.find((a) => a.id === target.appId);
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
      triggeredBy: this.activeUser?.email ?? 'jader@terabits.com.br',
      startedAt: nowFormatted(),
      durationSeconds: 18,
      logs: [
        `[${timeStampOnly()}] Iniciando rollback em 1 clique de ${target.appName} (${target.environment})...`,
        `[${timeStampOnly()}] Reapontando docker compose para imagem estável ${target.versionTag} (${target.commitSha})`,
        `[${timeStampOnly()}] Health check ${env?.healthPath ?? '/health'} -> HTTP 200 OK`,
        `[${timeStampOnly()}] Rollback para ${target.versionTag} concluído em 18s.`,
      ],
    };

    this.state.deployments = [rollbackDep, ...this.state.deployments];
    if (env) {
      env.currentVersion = `${target.versionTag} (${target.commitSha})`;
      env.healthStatus = 'healthy';
      env.lastDeployAt = nowFormatted();
    }

    this.pushAudit(
      'rollback',
      `${target.appName} (${target.environment})`,
      `Rollback para ${target.versionTag} (${target.commitSha}) na ${target.serverName} validado`,
    );
    return structuredClone(rollbackDep);
  }

  async addEnvironment(
    appId: string,
    input: {
      environment: EnvironmentName;
      serverId: string;
      branch: string;
      domain: string;
      port: number;
      healthPath: string;
    },
  ): Promise<Application> {
    if (this.isApiMode()) {
      return apiRequest<Application>(`/apps/${appId}/envs`, {
        method: 'POST',
        body: JSON.stringify(input),
      });
    }

    const app = this.state.apps.find((a) => a.id === appId);
    if (!app) throw new Error('Aplicação não encontrada.');
    if (app.environments.some((e) => e.environment === input.environment)) {
      throw new Error(`O ambiente ${input.environment} já existe nesta aplicação.`);
    }

    app.environments.push({
      environment: input.environment,
      serverId: input.serverId,
      branch: input.branch.trim(),
      domain: input.domain.trim(),
      port: input.port,
      healthPath: input.healthPath.trim(),
      healthStatus: 'unknown',
      currentVersion: 'aguardando deploy',
      lastDeployAt: 'nunca',
    });
    this.pushAudit(
      'deploy',
      `${app.name} (${input.environment})`,
      `Novo ambiente ${input.environment} configurado em ${input.domain}:${input.port}`,
    );
    return structuredClone(app);
  }

  getContainerLogs(app: Application, environment: EnvironmentName): string[] {
    const env = app.environments.find((e) => e.environment === environment);
    const srv = this.state.servers.find((s) => s.id === env?.serverId);
    const containerName = `${app.name}-${environment}`;
    const port = env?.port ?? 3000;
    const health = env?.healthPath ?? '/health';
    const isUnhealthy = env?.healthStatus === 'unhealthy';
    const ts = timeStampOnly();

    if (isUnhealthy) {
      return [
        `[${ts}] $ docker logs --tail 50 ${containerName} (${srv?.name ?? 'vps-prod-01'})`,
        `[${ts}] INFO  Starting ${app.name} (${app.stack}) on 0.0.0.0:${port}`,
        `[${ts}] WARN  Connecting to upstream PostgreSQL pool (retry 1/3)...`,
        `[${ts}] ERROR Connection refused on datasource — health probe ${health} returned HTTP 503`,
        `[${ts}] ERROR Container marcado como unhealthy pelo Docker Compose healthcheck`,
      ];
    }

    return [
      `[${ts}] $ docker logs --tail 50 ${containerName} (${srv?.name ?? 'vps-prod-01'})`,
      `[${ts}] INFO  Container ${containerName} ready — versão ${env?.currentVersion ?? 'latest'}`,
      `[${ts}] INFO  Listening on http://0.0.0.0:${port} (Nginx upstream https://${env?.domain ?? 'app.terabits.com.br'})`,
      `[${ts}] INFO  GET ${health} -> HTTP 200 OK (4ms)`,
      `[${ts}] INFO  Worker pool nominal · 0 erros nos últimos 15 minutos`,
    ];
  }

  getServerDiagnosticLogs(server: VpsServer): string[] {
    const ts = timeStampOnly();
    if (server.status === 'offline') {
      return [
        `[${ts}] $ ssh -p ${server.sshPort} ${server.sshUser}@${server.host} "uptime && docker --version"`,
        `[${ts}] ERROR ssh: connect to host ${server.host} port ${server.sshPort}: Connection timed out`,
        `[${ts}] Dica: clique em "Testar SSH" para refazer o handshake e revalidar a conectividade.`,
      ];
    }
    return [
      `[${ts}] $ ssh -p ${server.sshPort} ${server.sshUser}@${server.host}`,
      `[${ts}] OS: ${server.os}`,
      `[${ts}] Docker Engine ${server.dockerVersion} · Docker Compose ${server.composeVersion}`,
      `[${ts}] CPU: ${server.cpuUsagePercent}% · RAM: ${server.ramUsedGb.toFixed(1)}/${server.ramTotalGb} GB · Disco (/): ${server.diskUsedGb}/${server.diskTotalGb} GB`,
      `[${ts}] Uptime: ${server.uptime} (boot em ${server.lastBootAt})`,
      `[${ts}] apt-check: ${server.pendingUpdates} pendentes (${server.securityUpdates} segurança) · reboot-required=${server.rebootRequired ? 1 : 0}`,
    ];
  }

  // --- RF08: Trilha de Auditoria ---

  async listAuditLogs(): Promise<AuditLog[]> {
    if (this.isApiMode()) {
      return apiRequest<AuditLog[]>('/audit-logs');
    }
    return structuredClone(this.state.auditLogs);
  }
}

export const platformService = new PlatformService();
