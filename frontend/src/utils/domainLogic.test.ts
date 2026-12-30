import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canConfigureIntegrations,
  canCreateApp,
  canCreateServer,
  canEditEnvVars,
  canManageUsers,
  canRollback,
  canTestServer,
  canTriggerDeploy,
  getPermissionRestrictionMessage,
} from './rbac';
import {
  computeResourcePercent,
  computeServerSummary,
  filterAuditLogs,
  filterDeployments,
  formatAuditCsv,
  getResourceTone,
  getServerIndicator,
  validateAppInput,
  validateEnvVarInput,
  validateServerInput,
} from './filters';
import type { AuditLog, Deployment, VpsServer } from '../types/domain';

test('RBAC matrix enforces REQUISITOS.md permissions across admin, developer, viewer', () => {
  // Admin has full access
  assert.equal(canManageUsers('admin'), true);
  assert.equal(canConfigureIntegrations('admin'), true);
  assert.equal(canCreateServer('admin'), true);
  assert.equal(canTestServer('admin'), true);
  assert.equal(canCreateApp('admin'), true);
  assert.equal(canEditEnvVars('admin', 'prod'), true);
  assert.equal(canTriggerDeploy('admin', 'prod'), true);
  assert.equal(canRollback('admin', 'prod'), true);

  // Developer can deploy/edit dev & staging, test servers, create apps, but NOT prod or admin panels
  assert.equal(canManageUsers('developer'), false);
  assert.equal(canConfigureIntegrations('developer'), false);
  assert.equal(canCreateServer('developer'), false);
  assert.equal(canTestServer('developer'), true);
  assert.equal(canCreateApp('developer'), true);
  assert.equal(canEditEnvVars('developer', 'dev'), true);
  assert.equal(canEditEnvVars('developer', 'staging'), true);
  assert.equal(canEditEnvVars('developer', 'prod'), false);
  assert.equal(canTriggerDeploy('developer', 'staging'), true);
  assert.equal(canTriggerDeploy('developer', 'prod'), false);
  assert.equal(canRollback('developer', 'prod'), false);

  // Viewer is strictly read-only
  assert.equal(canManageUsers('viewer'), false);
  assert.equal(canConfigureIntegrations('viewer'), false);
  assert.equal(canCreateServer('viewer'), false);
  assert.equal(canTestServer('viewer'), false);
  assert.equal(canCreateApp('viewer'), false);
  assert.equal(canEditEnvVars('viewer', 'dev'), false);
  assert.equal(canTriggerDeploy('viewer', 'dev'), false);
  assert.ok(getPermissionRestrictionMessage('developer', 'prod', 'disparar deploy'));
  assert.equal(getPermissionRestrictionMessage('admin', 'prod', 'disparar deploy'), null);
});

test('Resource calculations and server summary math are accurate and clamped', () => {
  assert.equal(computeResourcePercent(5.2, 16), 33);
  assert.equal(computeResourcePercent(0, 0), 0);
  assert.equal(computeResourcePercent(20, 16), 100);
  assert.equal(getResourceTone(40), 'nominal');
  assert.equal(getResourceTone(70), 'warning');
  assert.equal(getResourceTone(90), 'critical');

  const sampleServers: VpsServer[] = [
    {
      id: 'srv-1',
      name: 'vps-prod-01',
      host: '10.0.0.1',
      sshPort: 22,
      sshUser: 'deploy',
      os: 'Ubuntu 24.04 LTS',
      provider: 'vps_propria',
      status: 'online',
      dockerVersion: '27.3.1',
      composeVersion: 'v2.29.7',
      cpuUsagePercent: 30,
      ramUsedGb: 4,
      ramTotalGb: 16,
      diskUsedGb: 40,
      diskTotalGb: 160,
      uptime: '10d',
      lastBootAt: '01/12',
      pendingUpdates: 3,
      securityUpdates: 1,
      rebootRequired: false,
      lastCheckedAt: 'agora',
      hostKeyFingerprint: null,
      lastError: null,
    },
    {
      id: 'srv-2',
      name: 'vps-off',
      host: '10.0.0.2',
      sshPort: 22,
      sshUser: 'deploy',
      os: 'Ubuntu 24.04 LTS',
      provider: 'aws',
      status: 'offline',
      dockerVersion: '27.2.0',
      composeVersion: 'v2.29.1',
      cpuUsagePercent: 0,
      ramUsedGb: 0,
      ramTotalGb: 8,
      diskUsedGb: 60,
      diskTotalGb: 80,
      uptime: '0m',
      lastBootAt: '—',
      pendingUpdates: 5,
      securityUpdates: 4,
      rebootRequired: true,
      lastCheckedAt: 'há 10 min',
      hostKeyFingerprint: null,
      lastError: null,
    },
  ];

  const summary = computeServerSummary(sampleServers);
  assert.deepEqual(summary, {
    total: 2,
    online: 1,
    offline: 1,
    rebootNeeded: 1,
    securityUpdates: 5,
  });
});

test('Uma VPS nunca testada não conta como offline nem quebra as somas', () => {
  const untested: VpsServer = {
    id: 'srv-3',
    name: 'vps-nova',
    host: '10.0.0.3',
    sshPort: 22,
    sshUser: 'deploy',
    provider: 'outro',
    status: 'offline',
    hostKeyFingerprint: null,
    lastError: null,
    lastCheckedAt: null,
    os: null,
    dockerVersion: null,
    composeVersion: null,
    cpuUsagePercent: null,
    ramUsedGb: null,
    ramTotalGb: null,
    diskUsedGb: null,
    diskTotalGb: null,
    uptime: null,
    lastBootAt: null,
    pendingUpdates: null,
    securityUpdates: null,
    rebootRequired: null,
  };
  assert.equal(getServerIndicator(untested), 'untested');
  assert.deepEqual(computeServerSummary([untested]), {
    total: 1,
    online: 0,
    offline: 0,
    rebootNeeded: 0,
    securityUpdates: 0,
  });
  assert.equal(computeResourcePercent(null, null), 0);
});

test('Deployment and audit filters match criteria precisely', () => {
  const deployments: Deployment[] = [
    {
      id: 'dep-1',
      appId: 'app-01',
      appName: 'portal-clientes-api',
      environment: 'prod',
      serverName: 'vps-prod-01',
      versionTag: 'v1.8.4',
      commitSha: '8f2a9c1',
      commitMessage: 'fix: timeout boleto',
      status: 'success',
      healthStatus: 'healthy',
      ciStatus: 'passed',
      triggeredBy: 'jader@terabits.com.br',
      startedAt: '17/12 13:40',
      durationSeconds: 44,
      logs: [],
    },
    {
      id: 'dep-2',
      appId: 'app-03',
      appName: 'faturamento-service',
      environment: 'prod',
      serverName: 'vps-prod-01',
      versionTag: 'v1.2.9',
      commitSha: 'a17f55b',
      commitMessage: 'refactor: spring boot',
      status: 'failed',
      healthStatus: 'unhealthy',
      ciStatus: 'passed',
      triggeredBy: 'plinio@terabits.com.br',
      startedAt: '17/12 11:20',
      durationSeconds: 52,
      logs: [],
    },
  ];

  assert.equal(filterDeployments(deployments, { status: 'failed' }).length, 1);
  assert.equal(filterDeployments(deployments, { query: 'boleto' })[0]?.id, 'dep-1');
  assert.equal(filterDeployments(deployments, { environment: 'staging' }).length, 0);

  const logs: AuditLog[] = [
    {
      id: 'aud-1',
      timestamp: '17/12 14:05',
      actor: 'jader@terabits.com.br',
      action: 'deploy',
      target: 'portal-clientes-api (prod)',
      details: 'Deploy concluído',
    },
    {
      id: 'aud-2',
      timestamp: '17/12 14:10',
      actor: 'plinio@terabits.com.br',
      action: 'server_test',
      target: 'vps-prod-01',
      details: 'SSH OK',
    },
  ];

  assert.equal(filterAuditLogs(logs, { action: 'server_test' }).length, 1);
  assert.equal(filterAuditLogs(logs, { query: 'portal' })[0]?.id, 'aud-1');
  const csv = formatAuditCsv(logs);
  assert.ok(csv.includes('"portal-clientes-api (prod)"'));
});

// Montado em partes para o Gitleaks não confundir com uma chave real.
const FAKE_KEY_HEADER = ['-----BEGIN', 'OPENSSH', 'PRIVATE', 'KEY-----'].join(' ');

test('Form validators reject invalid inputs and accept valid ones', () => {
  assert.ok(validateEnvVarInput('bad-key', '123'));
  assert.equal(validateEnvVarInput('PIX_SECRET', 'tok_123'), null);

  assert.ok(
    validateServerInput({
      name: 'a',
      host: '177.54.142.18',
      sshPort: 22,
      sshUser: 'deploy',
      sshPrivateKey: FAKE_KEY_HEADER,
    }),
  );
  assert.equal(
    validateServerInput({
      name: 'vps-prod-02',
      host: '177.54.142.55',
      sshPort: 2222,
      sshUser: 'deploy',
      sshPrivateKey: `${FAKE_KEY_HEADER}\nkeybody`,
    }),
    null,
  );

  assert.ok(
    validateAppInput({
      name: 'Invalid Name',
      stack: 'Node.js',
      repoFullName: 'org/repo',
      branch: 'main',
      serverId: 'srv-01',
      domain: 'app.terabits.com.br',
      port: 3000,
      healthPath: '/health',
    }),
  );
  assert.equal(
    validateAppInput({
      name: 'integrador-nfse',
      stack: 'Node.js / Fastify',
      repoFullName: 'terabits-software/integrador-nfse',
      branch: 'main',
      serverId: 'srv-01',
      domain: 'nfse.terabits.com.br',
      port: 3005,
      healthPath: '/health',
    }),
    null,
  );
});
