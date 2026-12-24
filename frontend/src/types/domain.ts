export type EnvironmentName = 'dev' | 'staging' | 'prod';

export type ServerStatus = 'online' | 'offline' | 'checking';

export type DeployStatus = 'running' | 'success' | 'failed' | 'rolled_back';

export type HealthStatus = 'healthy' | 'unhealthy' | 'unknown';

export type UserRole = 'admin' | 'developer' | 'viewer';

export type AuditAction =
  | 'deploy'
  | 'rollback'
  | 'env_update'
  | 'server_create'
  | 'server_test'
  | 'user_create'
  | 'user_update'
  | 'integration_update'
  | 'provision'
  | 'login';

export interface AuthUser {
  email: string;
  name: string;
  role: UserRole;
}

export interface ManagedUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  lastLoginAt: string;
}

export interface GitHubIntegration {
  organization: string;
  tokenMasked: string;
  status: 'connected' | 'disconnected';
  scopes: string[];
  updatedAt: string;
  updatedBy: string;
}

export interface VpsServer {
  id: string;
  name: string;
  host: string;
  sshPort: number;
  sshUser: string;
  os: string;
  provider: 'vps_propria' | 'aws' | 'outro';
  status: ServerStatus;
  dockerVersion: string;
  composeVersion: string;
  cpuUsagePercent: number;
  ramUsedGb: number;
  ramTotalGb: number;
  diskUsedGb: number;
  diskTotalGb: number;
  uptime: string;
  lastBootAt: string;
  pendingUpdates: number;
  securityUpdates: number;
  rebootRequired: boolean;
  lastCheckedAt: string;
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
  currentVersion: string;
  lastDeployAt: string;
}

export interface Application {
  id: string;
  name: string;
  stack: string;
  repoFullName: string;
  ghcrImage: string;
  environments: AppEnvironment[];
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
  triggeredBy: string;
  startedAt: string;
  durationSeconds: number;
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

export interface ProvisionRequest {
  prompt: string;
  provider: 'vps' | 'aws';
}

export interface ProvisionPlan {
  provider: string;
  resources: string[];
  os?: string;
  packages?: string[];
  ports?: number[];
  terraformSnippet?: string;
}

export interface ProvisionResponse {
  status: string;
  message: string;
  plan: ProvisionPlan | null;
}

export type ConnectionMode = 'local' | 'api';

export interface ApiSettings {
  mode: ConnectionMode;
  baseUrl: string;
}
