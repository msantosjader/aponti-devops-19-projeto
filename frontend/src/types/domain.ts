export type EnvironmentName = 'dev' | 'staging' | 'prod';

export type ServerStatus = 'online' | 'offline' | 'checking';

export type DeployStatus = 'running' | 'success' | 'failed' | 'rolled_back';

export type HealthStatus = 'healthy' | 'unhealthy' | 'unknown';

export type UserRole = 'admin' | 'developer' | 'viewer';

export type AuditAction =
  | 'login'
  | 'user_create'
  | 'user_update'
  | 'job_title_create'
  | 'job_title_update'
  | 'job_title_delete'
  | 'integration_update'
  | 'server_create'
  | 'server_update'
  | 'server_delete'
  | 'server_test'
  | 'server_host_key_reset'
  | 'app_create'
  | 'app_update'
  | 'app_delete'
  | 'app_env_create'
  | 'app_env_update'
  | 'app_env_delete'
  | 'env_update'
  | 'deploy'
  | 'rollback';

export interface AuthUser {
  email: string;
  name: string;
  role: UserRole;
}

export interface JobTitle {
  id: string;
  name: string;
  description: string;
}

export interface ManagedUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phone: string | null;
  jobTitle: Pick<JobTitle, 'id' | 'name'> | null;
  active: boolean;
  lastLoginAt: string | null;
}

export interface GitHubIntegration {
  organization: string;
  tokenMasked: string;
  status: 'connected' | 'disconnected';
  scopes: string[];
  updatedAt: string | null;
  updatedBy: string | null;
}

/** A telemetria é `null` até o primeiro teste ou quando a VPS não a informa. */
export interface VpsServer {
  id: string;
  name: string;
  host: string;
  sshPort: number;
  sshUser: string;
  provider: 'vps_propria' | 'aws' | 'outro';
  status: ServerStatus;
  hostKeyFingerprint: string | null;
  lastError: string | null;
  lastCheckedAt: string | null;
  os: string | null;
  dockerVersion: string | null;
  composeVersion: string | null;
  cpuUsagePercent: number | null;
  ramUsedGb: number | null;
  ramTotalGb: number | null;
  diskUsedGb: number | null;
  diskTotalGb: number | null;
  uptime: string | null;
  lastBootAt: string | null;
  pendingUpdates: number | null;
  securityUpdates: number | null;
  rebootRequired: boolean | null;
}

export interface EnvVarItem {
  id: string;
  appId: string;
  environment: EnvironmentName;
  key: string;
  value: string;
  isSecret: boolean;
  updatedAt: string;
}

export interface AppEnvironment {
  environment: EnvironmentName;
  serverId: string;
  branch: string;
  domain: string;
  port: number;
  healthPath: string;
  healthStatus: HealthStatus;
  currentVersion: string | null;
  lastDeployAt: string | null;
  /** Domínio no ar com HTTPS; difere de `domain` até o próximo deploy. */
  publishedDomain: string | null;
  domainError: string | null;
}

export interface Application {
  id: string;
  name: string;
  stack: string;
  repoFullName: string;
  ghcrImage: string;
  environments: AppEnvironment[];
}

export type CiStatus = 'passed' | 'failed' | 'running' | 'missing' | 'unknown';

/** O commit que o próximo deploy publicaria e o resultado do CI dele no GitHub. */
export interface CiCheck {
  branch: string;
  commitSha: string;
  commitMessage: string;
  status: CiStatus;
  failedChecks: string[];
  blocksDeploy: boolean;
}

export interface Deployment {
  id: string;
  appId: string;
  appName: string;
  environment: EnvironmentName;
  serverName: string;
  versionTag: string;
  commitSha: string;
  commitMessage: string;
  status: DeployStatus;
  healthStatus: HealthStatus;
  /** `null` em rollbacks, que não consultam o CI. */
  ciStatus: CiStatus | null;
  triggeredBy: string;
  startedAt: string;
  /** `null` enquanto está em andamento. */
  durationSeconds: number | null;
  logs: string[];
}

export interface AuditLog {
  id: string;
  timestamp: string;
  actor: string;
  action: AuditAction;
  target: string;
  details: string;
}

export interface GitHubRepoOption {
  fullName: string;
  defaultBranch: string;
  branches: string[];
  suggestedImage: string;
}
