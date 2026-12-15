const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '');

async function request(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });

  if (!response.ok) {
    let detail = `Erro HTTP ${response.status}`;
    try {
      const data = await response.json();
      if (typeof data.detail === 'string') {
        detail = data.detail;
      } else if (Array.isArray(data.detail) && data.detail.length > 0) {
        detail = data.detail.map((item) => item.msg).join('; ');
      }
    } catch {
      // mantém mensagem padrão quando a resposta não for JSON
    }
    throw new Error(detail);
  }

  if (response.status === 204) {
    return null;
  }

  return response.json();
}

export const api = {
  baseUrl: API_URL,
  health: () => request('/health'),

  listServers: () => request('/api/v1/servers'),
  createServer: (payload) =>
    request('/api/v1/servers', { method: 'POST', body: JSON.stringify(payload) }),
  deleteServer: (serverId) => request(`/api/v1/servers/${serverId}`, { method: 'DELETE' }),
  testServer: (serverId) => request(`/api/v1/servers/${serverId}/test`, { method: 'POST' }),
  getFreePort: (serverId, preferred = 8080) =>
    request(`/api/v1/servers/${serverId}/free-port?preferred=${encodeURIComponent(preferred)}`),

  listCookbooks: () => request('/api/v1/cookbooks'),
  createCookbook: (payload) =>
    request('/api/v1/cookbooks', { method: 'POST', body: JSON.stringify(payload) }),
  previewCookbook: (cookbookId, payload) =>
    request(`/api/v1/cookbooks/${cookbookId}/preview`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listApps: () => request('/api/v1/apps'),
  createApp: (payload) =>
    request('/api/v1/apps', { method: 'POST', body: JSON.stringify(payload) }),
  deleteApp: (appId) => request(`/api/v1/apps/${appId}`, { method: 'DELETE' }),
  updateAppEnv: (appId, envVars, kinds = {}) =>
    request(`/api/v1/apps/${appId}/env`, {
      method: 'PUT',
      body: JSON.stringify({ env_vars: envVars, kinds }),
    }),
  deleteAppEnv: (appId, key) =>
    request(`/api/v1/apps/${appId}/env/${encodeURIComponent(key)}`, { method: 'DELETE' }),
  rotateWebhookToken: (appId) =>
    request(`/api/v1/apps/${appId}/webhook-token/rotate`, { method: 'POST' }),
  triggerDeploy: (appId, imageTag) =>
    request(`/api/v1/apps/${appId}/deploy`, {
      method: 'POST',
      body: JSON.stringify({ image_tag: imageTag }),
    }),
  stopApp: (appId) => request(`/api/v1/apps/${appId}/stop`, { method: 'POST' }),
  listDeployments: (appId) => request(`/api/v1/apps/${appId}/deployments`),
  rollbackDeployment: (deploymentId) =>
    request(`/api/v1/deployments/${deploymentId}/rollback`, { method: 'POST' }),
  getLogs: (appId, source = 'db') =>
    request(`/api/v1/apps/${appId}/logs?source=${encodeURIComponent(source)}`),
  prepareRepo: (appId) => request(`/api/v1/apps/${appId}/prepare-repo`, { method: 'POST' }),

  githubStatus: () => request('/api/v1/github/status'),
  githubConnect: (token) =>
    request('/api/v1/github/connect', { method: 'POST', body: JSON.stringify({ token }) }),
  githubDisconnect: () => request('/api/v1/github/disconnect', { method: 'DELETE' }),
  githubRepos: () => request('/api/v1/github/repos'),
  githubBranches: (owner, repo) => request(`/api/v1/github/repos/${owner}/${repo}/branches`),
  githubAnalyzeRepo: (owner, repo, branch = 'main') =>
    request(
      `/api/v1/github/repos/${owner}/${repo}/analyze?branch=${encodeURIComponent(branch)}`
    ),
};
