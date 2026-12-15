import { useCallback, useEffect, useState } from 'react';
import { api } from './services/api.js';

const TABS = [
  { id: 'about', label: 'Visão geral' },
  { id: 'apps', label: 'Aplicações' },
  { id: 'servers', label: 'Servidores (VPS)' },
  { id: 'cookbooks', label: 'Cookbooks' },
  { id: 'github', label: 'GitHub' },
];

const DEMO_SERVERS = [
  {
    id: 'demo-srv-1',
    name: 'oci-vps-teste',
    host: '203.0.113.10',
    port: 22,
    ssh_user: 'ubuntu',
    has_ssh_key: true,
    status: 'simulated_ok',
  },
];

const DEMO_COOKBOOKS = [
  {
    id: 'fastapi-python',
    name: 'FastAPI (Python)',
    stack: 'Python 3.13 + FastAPI + Uvicorn',
    default_port: 8000,
    default_healthcheck_path: '/health',
    files: [
      {
        output: 'Dockerfile',
        purpose: 'Empacota a API sem privilégios de root.',
        content: 'FROM python:3.13-slim\nWORKDIR /app\nUSER app\nEXPOSE 8000\nCMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]',
      },
      {
        output: 'docker-compose.yml',
        purpose: 'Sobe a imagem do GHCR na VPS com health check.',
        content: 'services:\n  api-demo:\n    image: ghcr.io/terabits/api-demo:latest\n    ports:\n      - "8000:8000"\n    restart: unless-stopped',
      },
      {
        output: '.github/workflows/deploy.yml',
        purpose: 'Testa, publica a imagem no GHCR e aciona o Trilho.',
        content: 'on:\n  push:\n    branches: [main]\njobs:\n  build-and-push:\n    runs-on: ubuntu-24.04',
      },
    ],
  },
  {
    id: 'react-vite',
    name: 'React + Vite',
    stack: 'Node.js + Vite + Nginx Alpine',
    default_port: 8080,
    default_healthcheck_path: '/health',
    files: [
      {
        output: 'Dockerfile',
        purpose: 'Compila o front-end e serve o build com Nginx não-root.',
        content: 'FROM node:22-alpine AS builder\nRUN npm ci && npm run build\nFROM nginx:stable-alpine\nUSER appuser\nEXPOSE 8080',
      },
      {
        output: 'nginx.conf',
        purpose: 'Configura fallback SPA e endpoint /health.',
        content: 'server {\n  listen 8080;\n  location = /health { return 200 "ok"; }\n  location / { try_files $uri $uri/ /index.html; }\n}',
      },
    ],
  },
];

const DEMO_APPS = [
  {
    id: 'demo-app-1',
    name: 'portal-cliente',
    repo_full_name: 'terabits/portal-cliente',
    branch: 'main',
    cookbook_id: 'react-vite',
    server_id: 'demo-srv-1',
    port: 8080,
    healthcheck_path: '/health',
    active_tag: 'sha-9f4c21a',
    status: 'healthy',
    env_keys: ['VITE_API_URL'],
  },
];

const DEMO_DEPLOYMENTS = {
  'demo-app-1': [
    {
      id: 'demo-dep-2',
      app_id: 'demo-app-1',
      image_tag: 'sha-9f4c21a',
      action: 'deploy',
      status: 'healthy',
      healthcheck_http: 200,
    },
    {
      id: 'demo-dep-1',
      app_id: 'demo-app-1',
      image_tag: 'sha-3d81b02',
      action: 'deploy',
      status: 'healthy',
      healthcheck_http: 200,
    },
  ],
};

const DEMO_LOGS = {
  'demo-app-1': [
    '[demo] Aplicação "portal-cliente" cadastrada.',
    '[demo] Pull de ghcr.io/terabits/portal-cliente:sha-9f4c21a concluído.',
    '[demo] Health check /health -> HTTP 200.',
  ],
};

const DEFAULT_DOCKERFILE_TPL = `FROM python:3.13-slim
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
CMD ["python", "main.py"]
`;

const DEFAULT_COMPOSE_TPL = `services:
  \${app_name}:
    image: ghcr.io/\${repo_full_name}:\${image_tag}
    container_name: \${app_name}
    restart: unless-stopped
    ports:
      - "\${port}:\${port}"
`;

const DEFAULT_WORKFLOW_TPL = [
  'name: Deploy (${app_name})',
  '',
  'on:',
  '  push:',
  '    branches: [${branch}]',
  '',
  'permissions:',
  '  contents: read',
  '  packages: write',
  '',
  'jobs:',
  '  build-and-push:',
  '    runs-on: ubuntu-24.04',
  '    steps:',
  '      - uses: actions/checkout@v4',
  '      - uses: docker/login-action@v3',
  '        with:',
  '          registry: ghcr.io',
  '          username: ${{ github.actor }}',
  '          password: ${{ secrets.GITHUB_TOKEN }}',
  '      - uses: docker/build-push-action@v6',
  '        with:',
  '          context: .',
  '          push: true',
  '          tags: ghcr.io/${repo_full_name}:${{ github.sha }}',
  '',
]
  .join('\n')
  .replaceAll('${{', '$${{');

function makeId(prefix) {
  return `${prefix}-${crypto.randomUUID()}`;
}

function StatusBadge({ status }) {
  const isOk = status === 'healthy' || status === 'simulated_ok' || status === 'online';
  return <span className={`badge ${isOk ? 'badge-ok' : ''}`}>{status}</span>;
}

function OverviewPage({ onNavigate }) {
  return (
    <>
      <div className="page-header">
        <h2>Trilho — visão geral</h2>
      </div>

      <div className="card">
        <h3>O problema que resolvemos</h3>
        <p>
          Pelo briefing da Terabits, a empresa já tem VPS Ubuntu 24.04, Docker, GitHub e GHCR, mas
          parte do deploy ainda é manual. Isso gera falta de padrão entre projetos, risco de erro em
          atualizações e dificuldade para voltar uma versão quando algo quebra.
        </p>
      </div>

      <div className="card">
        <h3>Como funciona em 4 passos</h3>
        <ol className="steps-list">
          <li>
            <strong>Conectar a VPS:</strong> cadastra host, usuário e chave SSH (nunca exibida
            depois do envio) e valida conexão e Docker.
          </li>
          <li>
            <strong>Escolher o cookbook:</strong> seleciona a receita da stack (ex.: FastAPI ou
            React + Vite) com <code>Dockerfile</code>, <code>docker-compose.yml</code> e workflow do
            GitHub Actions.
          </li>
          <li>
            <strong>Preparar o repositório:</strong> revisa o preview dos arquivos e abre um PR no
            repositório para publicar imagens no GHCR.
          </li>
          <li>
            <strong>Deploy, logs e rollback:</strong> acompanha o histórico de tags, lê logs do
            container, valida o health check e reverte para uma tag anterior com confirmação.
          </li>
        </ol>
        <div className="row-actions" style={{ marginTop: '0.75rem' }}>
          <button className="btn btn-primary" type="button" onClick={() => onNavigate('apps')}>
            Abrir aplicações
          </button>
          <button className="btn" type="button" onClick={() => onNavigate('cookbooks')}>
            Ver cookbooks
          </button>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <h3>Dentro do MVP</h3>
          <ul className="plain-list">
            <li>Servidores VPS via SSH real (teste de conexão + checagem de Docker)</li>
            <li>Deploy real via SSH (clone/pull, build Docker, logs ao vivo e rollback)</li>
            <li>Cookbooks: FastAPI, React + Vite, Next.js, Django (e criação pela UI)</li>
            <li>Scanner determinístico de repositório (sem IA) + dropdown de branches</li>
            <li>SQLite local, webhook de deploy e env vars (<code>runtime</code> e <code>build</code>)</li>
          </ul>
        </div>

        <div className="card">
          <h3>Fica para depois</h3>
          <ul className="plain-list">
            <li>Deploy via GHCR + health check HTTP com rollback automático</li>
            <li>Criptografia Fernet em repouso e Postgres para produção</li>
            <li>GitHub App + envio automático de secrets (<code>pynacl</code>)</li>
            <li>Preview temporário por PR e escuta automática de push</li>
            <li>Revisão opcional da stack com IA (ex.: GPT/DeepSeek) e métricas</li>
          </ul>
        </div>
      </div>
    </>
  );
}

function App() {
  const [tab, setTab] = useState('about');
  const [apiOnline, setApiOnline] = useState(null);
  const [demoMode, setDemoMode] = useState(false);
  const [servers, setServers] = useState([]);
  const [cookbooks, setCookbooks] = useState([]);
  const [apps, setApps] = useState([]);
  const [selectedAppId, setSelectedAppId] = useState(null);
  const [deploymentsByApp, setDeploymentsByApp] = useState({});
  const [logsByApp, setLogsByApp] = useState({});
  const [feedback, setFeedback] = useState(null);
  const [githubStatus, setGithubStatus] = useState({ connected: false, login: null });
  const [githubToken, setGithubToken] = useState('');
  const [githubRepos, setGithubRepos] = useState([]);
  const [githubOwnerFilter, setGithubOwnerFilter] = useState('all');
  const [lastPrUrl, setLastPrUrl] = useState(null);
  const [repoAnalysis, setRepoAnalysis] = useState(null);
  const [analyzingRepo, setAnalyzingRepo] = useState(false);
  const [repoBranches, setRepoBranches] = useState([]);
  const [envForm, setEnvForm] = useState({ key: '', value: '', kind: 'runtime' });
  const [generatedWebhookToken, setGeneratedWebhookToken] = useState(null);
  const [newCookbook, setNewCookbook] = useState({
    id: '',
    name: '',
    stack: '',
    default_port: 8000,
    default_healthcheck_path: '/health',
    default_runtime_version: '3.13',
    dockerfile: DEFAULT_DOCKERFILE_TPL,
    compose: DEFAULT_COMPOSE_TPL,
    workflow: DEFAULT_WORKFLOW_TPL,
  });

  const [serverForm, setServerForm] = useState({
    name: '',
    host: '',
    port: 22,
    ssh_user: 'ubuntu',
    ssh_key: '',
  });

  const [appForm, setAppForm] = useState({
    name: '',
    repo_full_name: '',
    branch: 'main',
    cookbook_id: '',
    server_id: '',
    port: '',
  });

  const [deployTag, setDeployTag] = useState('');
  const [deploying, setDeploying] = useState(false);
  const [previewState, setPreviewState] = useState({
    cookbook_id: 'fastapi-python',
    app_name: 'minha-api',
    repo_full_name: 'terabits/minha-api',
    branch: 'main',
    files: [],
  });

  const showError = (err) => setFeedback({ type: 'error', text: err.message });
  const showOk = (text) => setFeedback({ type: 'ok', text });

  const enableDemo = useCallback(() => {
    setDemoMode(true);
    setApiOnline(false);
    setServers(DEMO_SERVERS);
    setCookbooks(DEMO_COOKBOOKS);
    setApps(DEMO_APPS);
    setDeploymentsByApp(DEMO_DEPLOYMENTS);
    setLogsByApp(DEMO_LOGS);
    setSelectedAppId('demo-app-1');
    setAppForm((prev) => ({
      ...prev,
      cookbook_id: 'fastapi-python',
      server_id: DEMO_SERVERS[0].id,
    }));
  }, []);

  const loadAll = useCallback(async () => {
    try {
      await api.health();
      setApiOnline(true);
      setDemoMode(false);
      const [srv, cbs, appList, gh] = await Promise.all([
        api.listServers(),
        api.listCookbooks(),
        api.listApps(),
        api.githubStatus(),
      ]);
      setServers(srv);
      setCookbooks(cbs);
      setApps(appList);
      setGithubStatus(gh);
      if (gh.connected) {
        setGithubRepos(await api.githubRepos());
      } else {
        setGithubRepos([]);
      }
      setAppForm((prev) => ({
        ...prev,
        cookbook_id: prev.cookbook_id || cbs[0]?.id || '',
        server_id: prev.server_id || srv[0]?.id || '',
      }));
    } catch {
      enableDemo();
    }
  }, [enableDemo]);

  const loadAppDetails = useCallback(
    async (appId) => {
      if (!appId || demoMode) return;
      try {
        const [deploys, logRes] = await Promise.all([
          api.listDeployments(appId),
          api.getLogs(appId),
        ]);
        setDeploymentsByApp((prev) => ({ ...prev, [appId]: deploys }));
        setLogsByApp((prev) => ({ ...prev, [appId]: logRes.lines }));
      } catch (err) {
        showError(err);
      }
    },
    [demoMode]
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await api.health();
        const [srv, cbs, appList, gh] = await Promise.all([
          api.listServers(),
          api.listCookbooks(),
          api.listApps(),
          api.githubStatus(),
        ]);
        const repos = gh.connected ? await api.githubRepos() : [];
        if (!active) return;
        setApiOnline(true);
        setDemoMode(false);
        setServers(srv);
        setCookbooks(cbs);
        setApps(appList);
        setGithubStatus(gh);
        setGithubRepos(repos);
        setAppForm((prev) => ({
          ...prev,
          cookbook_id: prev.cookbook_id || cbs[0]?.id || '',
          server_id: prev.server_id || srv[0]?.id || '',
        }));
      } catch {
        if (!active) return;
        enableDemo();
      }
    })();
    return () => {
      active = false;
    };
  }, [enableDemo]);

  useEffect(() => {
    if (!selectedAppId || demoMode) return;
    let active = true;
    Promise.all([api.listDeployments(selectedAppId), api.getLogs(selectedAppId)])
      .then(([deploys, logRes]) => {
        if (!active) return;
        setDeploymentsByApp((prev) => ({ ...prev, [selectedAppId]: deploys }));
        setLogsByApp((prev) => ({ ...prev, [selectedAppId]: logRes.lines }));
      })
      .catch((err) => {
        if (active) showError(err);
      });
    return () => {
      active = false;
    };
  }, [selectedAppId, demoMode]);

  const handleCreateServer = async (event) => {
    event.preventDefault();
    setFeedback(null);
    if (demoMode) {
      const created = {
        id: makeId('demo-srv'),
        name: serverForm.name,
        host: serverForm.host,
        port: Number(serverForm.port),
        ssh_user: serverForm.ssh_user,
        has_ssh_key: true,
        status: 'untested',
      };
      setServers((prev) => [...prev, created]);
      setServerForm({ name: '', host: '', port: 22, ssh_user: 'ubuntu', ssh_key: '' });
      showOk('Servidor adicionado em modo demo.');
      return;
    }
    try {
      await api.createServer({
        ...serverForm,
        port: Number(serverForm.port),
      });
      setServerForm({ name: '', host: '', port: 22, ssh_user: 'ubuntu', ssh_key: '' });
      await loadAll();
      showOk('Servidor cadastrado. Clique em "Testar conexão" antes de usar.');
    } catch (err) {
      showError(err);
    }
  };

  const handleDeleteServer = async (srv) => {
    if (!window.confirm(`Remover o servidor "${srv.name}"?`)) return;
    setFeedback(null);
    if (demoMode) {
      setServers((prev) => prev.filter((item) => item.id !== srv.id));
      showOk(`Servidor "${srv.name}" removido (modo demo).`);
      return;
    }
    try {
      await api.deleteServer(srv.id);
      await loadAll();
      showOk(`Servidor "${srv.name}" removido.`);
    } catch (err) {
      showError(err);
    }
  };

  const handleDeleteApp = async (appItem) => {
    if (!window.confirm(`Remover a aplicação "${appItem.name}" e seus deploys/logs?`)) return;
    setFeedback(null);
    if (demoMode) {
      setApps((prev) => prev.filter((item) => item.id !== appItem.id));
      if (selectedAppId === appItem.id) setSelectedAppId(null);
      showOk(`Aplicação "${appItem.name}" removida (modo demo).`);
      return;
    }
    try {
      await api.deleteApp(appItem.id);
      if (selectedAppId === appItem.id) setSelectedAppId(null);
      await loadAll();
      showOk(`Aplicação "${appItem.name}" removida.`);
    } catch (err) {
      showError(err);
    }
  };

  const handleDeleteEnv = async (appId, key) => {
    if (!window.confirm(`Remover a variável "${key}"?`)) return;
    setFeedback(null);
    try {
      await api.deleteAppEnv(appId, key);
      await loadAll();
      await loadAppDetails(appId);
      showOk(`Variável "${key}" removida.`);
    } catch (err) {
      showError(err);
    }
  };

  const handleDetectAppEnvKeys = async (appItem) => {
    if (!appItem?.repo_full_name?.includes('/')) return;
    setFeedback(null);
    const [owner, repo] = appItem.repo_full_name.split('/', 2);
    try {
      const result = await api.githubAnalyzeRepo(owner, repo, appItem.branch || 'main');
      setRepoAnalysis(result);
      if ((result.suggested_env_keys || []).length > 0) {
        showOk(`${result.suggested_env_keys.length} variável(is) encontrada(s) no .env.example.`);
      } else {
        showOk('Nenhuma variável encontrada em .env.example neste repositório.');
      }
    } catch (err) {
      showError(err);
    }
  };

  const handleTestServer = async (serverId) => {
    setFeedback(null);
    if (demoMode) {
      setServers((prev) =>
        prev.map((srv) => (srv.id === serverId ? { ...srv, status: 'simulated_ok' } : srv))
      );
      showOk('Teste concluído em modo demo.');
      return;
    }
    try {
      const res = await api.testServer(serverId);
      await loadAll();
      if (res.status === 'online') {
        showOk(res.message);
      } else {
        setFeedback({ type: 'error', text: res.message });
      }
    } catch (err) {
      showError(err);
    }
  };

  const handleCreateApp = async (event) => {
    event.preventDefault();
    setFeedback(null);
    if (demoMode) {
      const cb = cookbooks.find((item) => item.id === appForm.cookbook_id);
      const created = {
        id: makeId('demo-app'),
        name: appForm.name,
        repo_full_name: appForm.repo_full_name,
        branch: appForm.branch,
        cookbook_id: appForm.cookbook_id,
        server_id: appForm.server_id,
        port: appForm.port ? Number(appForm.port) : cb?.default_port || 8000,
        healthcheck_path: cb?.default_healthcheck_path || '/health',
        active_tag: null,
        status: 'configured',
        env_keys: [],
      };
      setApps((prev) => [...prev, created]);
      setLogsByApp((prev) => ({
        ...prev,
        [created.id]: [`[demo] Aplicação "${created.name}" cadastrada.`],
      }));
      setDeploymentsByApp((prev) => ({ ...prev, [created.id]: [] }));
      setAppForm((prev) => ({ ...prev, name: '', repo_full_name: '', port: '' }));
      setSelectedAppId(created.id);
      showOk(`Aplicação "${created.name}" criada em modo demo.`);
      return;
    }
    try {
      const created = await api.createApp({
        ...appForm,
        port: appForm.port ? Number(appForm.port) : null,
      });
      setAppForm((prev) => ({ ...prev, name: '', repo_full_name: '', port: '' }));
      await loadAll();
      setSelectedAppId(created.id);
      showOk(`Aplicação "${created.name}" criada.`);
    } catch (err) {
      showError(err);
    }
  };

  const handleDeploy = async (event) => {
    event.preventDefault();
    if (!selectedAppId) return;
    setFeedback(null);
    const tag = deployTag.trim() || null;
    if (demoMode) {
      const demoTag = tag || 'demo-sha';
      const dep = {
        id: makeId('demo-dep'),
        app_id: selectedAppId,
        image_tag: demoTag,
        action: 'deploy',
        status: 'healthy',
        healthcheck_http: 200,
      };
      setDeploymentsByApp((prev) => ({
        ...prev,
        [selectedAppId]: [dep, ...(prev[selectedAppId] || [])],
      }));
      setApps((prev) =>
        prev.map((item) =>
          item.id === selectedAppId ? { ...item, active_tag: demoTag, status: 'healthy' } : item
        )
      );
      setLogsByApp((prev) => ({
        ...prev,
        [selectedAppId]: [
          ...(prev[selectedAppId] || []),
          `[demo] DEPLOY iniciado para tag "${demoTag}".`,
          '[demo] Health check -> HTTP 200.',
        ],
      }));
      setDeployTag('');
      showOk('Deploy registrado em modo demo.');
      return;
    }
    setDeploying(true);
    try {
      const dep = await api.triggerDeploy(selectedAppId, tag);
      setDeployTag('');
      await loadAll();
      await loadAppDetails(selectedAppId);
      if (dep.status === 'healthy') {
        showOk(`Deploy concluído (tag "${dep.image_tag}").`);
      } else {
        setFeedback({ type: 'error', text: 'Deploy falhou — veja os logs abaixo.' });
      }
    } catch (err) {
      showError(err);
    } finally {
      setDeploying(false);
    }
  };

  const handleLoadContainerLogs = async () => {
    if (!selectedAppId || demoMode) return;
    setFeedback(null);
    try {
      const res = await api.getLogs(selectedAppId, 'container');
      setLogsByApp((prev) => ({ ...prev, [selectedAppId]: res.lines }));
      showOk('Logs ao vivo carregados do container.');
    } catch (err) {
      showError(err);
    }
  };

  const handleRollback = async (deployment) => {
    const confirmed = window.confirm(`Reverter para a tag "${deployment.image_tag}"?`);
    if (!confirmed) return;
    setFeedback(null);
    if (demoMode) {
      const dep = {
        id: makeId('demo-dep'),
        app_id: selectedAppId,
        image_tag: deployment.image_tag,
        action: 'rollback',
        status: 'healthy',
        healthcheck_http: 200,
      };
      setDeploymentsByApp((prev) => ({
        ...prev,
        [selectedAppId]: [dep, ...(prev[selectedAppId] || [])],
      }));
      setApps((prev) =>
        prev.map((item) =>
          item.id === selectedAppId
            ? { ...item, active_tag: deployment.image_tag, status: 'healthy' }
            : item
        )
      );
      setLogsByApp((prev) => ({
        ...prev,
        [selectedAppId]: [
          ...(prev[selectedAppId] || []),
          `[demo] ROLLBACK concluído para tag "${deployment.image_tag}".`,
        ],
      }));
      showOk(`Rollback concluído para "${deployment.image_tag}" (modo demo).`);
      return;
    }
    try {
      await api.rollbackDeployment(deployment.id);
      await loadAll();
      await loadAppDetails(selectedAppId);
      showOk(`Rollback concluído para "${deployment.image_tag}".`);
    } catch (err) {
      showError(err);
    }
  };

  const handleCreateCookbook = async (event) => {
    event.preventDefault();
    setFeedback(null);
    if (demoMode) {
      showError(new Error('Suba o backend para criar um cookbook real.'));
      return;
    }
    try {
      const created = await api.createCookbook({
        id: newCookbook.id.trim().toLowerCase(),
        name: newCookbook.name.trim(),
        stack: newCookbook.stack.trim(),
        default_port: Number(newCookbook.default_port),
        default_healthcheck_path: newCookbook.default_healthcheck_path.trim() || '/health',
        default_runtime_version: newCookbook.default_runtime_version.trim() || 'latest',
        files: [
          {
            output: 'Dockerfile',
            purpose: 'Empacota a aplicação.',
            content: newCookbook.dockerfile,
          },
          {
            output: 'docker-compose.yml',
            purpose: 'Sobe a imagem do GHCR na VPS.',
            content: newCookbook.compose,
          },
          {
            output: '.github/workflows/deploy.yml',
            purpose: 'Faz build e publica no GHCR.',
            content: newCookbook.workflow,
          },
        ],
      });
      await loadAll();
      setPreviewState((prev) => ({ ...prev, cookbook_id: created.id }));
      setAppForm((prev) => ({ ...prev, cookbook_id: created.id }));
      setNewCookbook((prev) => ({ ...prev, id: '', name: '', stack: '' }));
      showOk(`Cookbook "${created.name}" criado e já disponível no dropdown.`);
    } catch (err) {
      showError(err);
    }
  };

  const handleOpenCreateCookbookForStack = (stackLabel) => {
    const slug = stackLabel
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40);
    setNewCookbook((prev) => ({
      ...prev,
      id: slug || 'custom-stack',
      name: stackLabel,
      stack: stackLabel,
    }));
    setTab('cookbooks');
    setFeedback(null);
  };

  const handlePreviewCookbook = async (event) => {
    event.preventDefault();
    setFeedback(null);
    if (demoMode) {
      const cb = cookbooks.find((item) => item.id === previewState.cookbook_id);
      setPreviewState((prev) => ({ ...prev, files: cb?.files || [] }));
      return;
    }
    try {
      const res = await api.previewCookbook(previewState.cookbook_id, {
        app_name: previewState.app_name,
        repo_full_name: previewState.repo_full_name,
        branch: previewState.branch,
      });
      setPreviewState((prev) => ({ ...prev, files: res.files }));
    } catch (err) {
      showError(err);
    }
  };

  const handleGithubConnect = async (event) => {
    event.preventDefault();
    setFeedback(null);
    if (demoMode) {
      showError(new Error('Suba o backend para conectar um token real do GitHub.'));
      return;
    }
    try {
      const status = await api.githubConnect(githubToken);
      setGithubToken('');
      setGithubStatus(status);
      setGithubRepos(await api.githubRepos());
      showOk(`Conectado ao GitHub como @${status.login}.`);
    } catch (err) {
      showError(err);
    }
  };

  const handleGithubDisconnect = async () => {
    setFeedback(null);
    try {
      const status = await api.githubDisconnect();
      setGithubStatus(status);
      setGithubRepos([]);
      showOk('Token do GitHub removido da memória.');
    } catch (err) {
      showError(err);
    }
  };

  const handlePrepareRepo = async (appId) => {
    setFeedback(null);
    setLastPrUrl(null);
    if (demoMode) {
      showError(new Error('Suba o backend e conecte o GitHub para abrir um PR real.'));
      return;
    }
    try {
      const res = await api.prepareRepo(appId);
      setLastPrUrl(res.pr_url);
      showOk(`PR #${res.pr_number} aberto na branch ${res.branch}.`);
    } catch (err) {
      showError(err);
    }
  };

  const runRepoAnalysis = async (fullName, branchName) => {
    if (!fullName || !fullName.includes('/')) return;
    setFeedback(null);
    setRepoAnalysis(null);
    if (demoMode) {
      showError(new Error('Suba o backend e conecte o GitHub para analisar o repositório.'));
      return;
    }
    const [owner, repo] = fullName.split('/', 2);
    setAnalyzingRepo(true);
    try {
      const result = await api.githubAnalyzeRepo(owner, repo, branchName || 'main');
      setRepoAnalysis(result);
      setAppForm((prev) => ({
        ...prev,
        cookbook_id: result.suggested_cookbook || '',
      }));
    } catch (err) {
      showError(err);
    } finally {
      setAnalyzingRepo(false);
    }
  };

  const handleAnalyzeRepo = async () => {
    await runRepoAnalysis(appForm.repo_full_name, appForm.branch || 'main');
  };

  const handleSaveEnv = async (event) => {
    event.preventDefault();
    if (!selectedAppId || !envForm.key.trim()) return;
    setFeedback(null);
    if (demoMode) {
      showOk('Variável salva em modo demo.');
      setEnvForm({ key: '', value: '', kind: 'runtime' });
      return;
    }
    try {
      await api.updateAppEnv(
        selectedAppId,
        { [envForm.key.trim()]: envForm.value },
        { [envForm.key.trim()]: envForm.kind }
      );
      setEnvForm({ key: '', value: '', kind: 'runtime' });
      await loadAll();
      await loadAppDetails(selectedAppId);
      showOk('Variável salva.');
    } catch (err) {
      showError(err);
    }
  };

  const handleRotateWebhook = async (appId) => {
    setFeedback(null);
    setGeneratedWebhookToken(null);
    if (demoMode) {
      showError(new Error('Suba o backend para gerar um token de webhook real.'));
      return;
    }
    try {
      const res = await api.rotateWebhookToken(appId);
      setGeneratedWebhookToken(res.webhook_token);
      showOk('Novo token de webhook gerado. Copie agora e salve no GitHub Actions.');
    } catch (err) {
      showError(err);
    }
  };

  const selectedApp = apps.find((item) => item.id === selectedAppId) || null;
  const deployments = selectedAppId ? deploymentsByApp[selectedAppId] || [] : [];
  const logs = selectedAppId ? logsByApp[selectedAppId] || [] : [];
  const githubOwners = Array.from(
    new Set(githubRepos.map((repo) => repo.full_name.split('/')[0]))
  ).sort();
  const filteredGithubRepos =
    githubOwnerFilter === 'all'
      ? githubRepos
      : githubRepos.filter((repo) => repo.full_name.startsWith(`${githubOwnerFilter}/`));

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <h1>Trilho</h1>
          <p>CI/CD com cookbooks para VPS</p>
        </div>

        <nav className="nav" aria-label="Navegação principal">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={tab === item.id ? 'active' : ''}
              onClick={() => {
                setTab(item.id);
                setFeedback(null);
              }}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="api-status">
          {demoMode ? (
            <>
              Modo demo (dados locais)
              <div className="hint">API offline em {api.baseUrl}</div>
            </>
          ) : (
            <>
              API: {apiOnline === null ? 'verificando...' : apiOnline ? 'online' : 'offline'}
              <div className="hint">{api.baseUrl}</div>
            </>
          )}
        </div>
      </aside>

      <main className="content">
        {demoMode && (
          <div className="alert alert-demo" role="status">
            API local não encontrada — exibindo dados de demonstração no navegador. Suba o
            backend em <code>{api.baseUrl}</code> e recarregue a página para usar a API real.
          </div>
        )}

        {feedback && (
          <div
            className={`alert ${feedback.type === 'error' ? 'alert-error' : 'alert-ok'}`}
            role="status"
          >
            {feedback.text}
          </div>
        )}

        {tab === 'about' && <OverviewPage onNavigate={setTab} />}

        {tab === 'servers' && (
          <>
            <div className="page-header">
              <h2>Servidores (VPS)</h2>
            </div>

            <form className="card" onSubmit={handleCreateServer}>
              <h3>Cadastrar VPS</h3>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="srv-name">Nome</label>
                  <input
                    id="srv-name"
                    required
                    placeholder="oci-vps-prod"
                    value={serverForm.name}
                    onChange={(e) => setServerForm({ ...serverForm, name: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="srv-host">Host / IP</label>
                  <input
                    id="srv-host"
                    required
                    placeholder="203.0.113.10"
                    value={serverForm.host}
                    onChange={(e) => setServerForm({ ...serverForm, host: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="srv-user">Usuário SSH</label>
                  <input
                    id="srv-user"
                    required
                    value={serverForm.ssh_user}
                    onChange={(e) => setServerForm({ ...serverForm, ssh_user: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="srv-port">Porta SSH</label>
                  <input
                    id="srv-port"
                    type="number"
                    min="1"
                    max="65535"
                    value={serverForm.port}
                    onChange={(e) => setServerForm({ ...serverForm, port: e.target.value })}
                  />
                </div>
              </div>
              <div className="field">
                <label htmlFor="srv-key">Chave privada SSH</label>
                <textarea
                  id="srv-key"
                  required
                  placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"
                  value={serverForm.ssh_key}
                  onChange={(e) => setServerForm({ ...serverForm, ssh_key: e.target.value })}
                />
                <span className="hint">A chave nunca é devolvida pela API após o envio.</span>
              </div>
              <button className="btn btn-primary" type="submit">
                Salvar servidor
              </button>
            </form>

            <div className="card">
              <h3>Servidores cadastrados</h3>
              {servers.length === 0 ? (
                <p className="hint">Nenhum servidor cadastrado ainda.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Nome</th>
                      <th>Host</th>
                      <th>Usuário</th>
                      <th>Status</th>
                      <th>Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {servers.map((srv) => (
                      <tr key={srv.id}>
                        <td>{srv.name}</td>
                        <td>
                          {srv.host}:{srv.port}
                        </td>
                        <td>{srv.ssh_user}</td>
                        <td>
                          <StatusBadge status={srv.status} />
                        </td>
                        <td className="row-actions">
                          <button
                            className="btn"
                            type="button"
                            onClick={() => handleTestServer(srv.id)}
                          >
                            Testar conexão
                          </button>
                          <button
                            className="btn"
                            type="button"
                            onClick={() => handleDeleteServer(srv)}
                          >
                            Remover
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}

        {tab === 'cookbooks' && (
          <>
            <div className="page-header">
              <h2>Cookbooks</h2>
            </div>

            <form className="card" onSubmit={handleCreateCookbook}>
              <h3>Criar novo cookbook</h3>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="ncb-id">ID (slug)</label>
                  <input
                    id="ncb-id"
                    required
                    placeholder="python-generic"
                    value={newCookbook.id}
                    onChange={(e) => setNewCookbook({ ...newCookbook, id: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="ncb-name">Nome</label>
                  <input
                    id="ncb-name"
                    required
                    placeholder="Python (Genérico)"
                    value={newCookbook.name}
                    onChange={(e) => setNewCookbook({ ...newCookbook, name: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="ncb-stack">Stack</label>
                  <input
                    id="ncb-stack"
                    required
                    placeholder="Python 3.13"
                    value={newCookbook.stack}
                    onChange={(e) => setNewCookbook({ ...newCookbook, stack: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="ncb-port">Porta padrão</label>
                  <input
                    id="ncb-port"
                    type="number"
                    min="1"
                    max="65535"
                    value={newCookbook.default_port}
                    onChange={(e) =>
                      setNewCookbook({ ...newCookbook, default_port: e.target.value })
                    }
                  />
                </div>
              </div>
              <div className="field">
                <label htmlFor="ncb-df">Dockerfile</label>
                <textarea
                  id="ncb-df"
                  required
                  value={newCookbook.dockerfile}
                  onChange={(e) =>
                    setNewCookbook({ ...newCookbook, dockerfile: e.target.value })
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="ncb-dc">docker-compose.yml</label>
                <textarea
                  id="ncb-dc"
                  required
                  value={newCookbook.compose}
                  onChange={(e) => setNewCookbook({ ...newCookbook, compose: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="ncb-wf">.github/workflows/deploy.yml</label>
                <textarea
                  id="ncb-wf"
                  required
                  value={newCookbook.workflow}
                  onChange={(e) => setNewCookbook({ ...newCookbook, workflow: e.target.value })}
                />
                <span className="hint">
                  Salvo em <code>backend/cookbooks/&lt;id&gt;/</code> e listado na hora no
                  dropdown de aplicações.
                </span>
              </div>
              <button className="btn btn-primary" type="submit">
                Salvar cookbook
              </button>
            </form>

            <form className="card" onSubmit={handlePreviewCookbook}>
              <h3>Preview dos arquivos gerados</h3>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="cb-id">Stack</label>
                  <select
                    id="cb-id"
                    value={previewState.cookbook_id}
                    onChange={(e) =>
                      setPreviewState({ ...previewState, cookbook_id: e.target.value })
                    }
                  >
                    {cookbooks.map((cb) => (
                      <option key={cb.id} value={cb.id}>
                        {cb.name} ({cb.stack})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="cb-app">Nome do app</label>
                  <input
                    id="cb-app"
                    required
                    value={previewState.app_name}
                    onChange={(e) =>
                      setPreviewState({ ...previewState, app_name: e.target.value })
                    }
                  />
                </div>
                <div className="field">
                  <label htmlFor="cb-repo">Repositório (org/repo)</label>
                  <input
                    id="cb-repo"
                    required
                    value={previewState.repo_full_name}
                    onChange={(e) =>
                      setPreviewState({ ...previewState, repo_full_name: e.target.value })
                    }
                  />
                </div>
                <div className="field">
                  <label htmlFor="cb-branch">Branch</label>
                  <input
                    id="cb-branch"
                    required
                    value={previewState.branch}
                    onChange={(e) =>
                      setPreviewState({ ...previewState, branch: e.target.value })
                    }
                  />
                </div>
              </div>
              <button className="btn btn-primary" type="submit">
                Gerar preview
              </button>
            </form>

            {previewState.files.length > 0 && (
              <div className="card">
                <h3>Arquivos prontos para o PR</h3>
                {previewState.files.map((file) => (
                  <div key={file.output}>
                    <strong>{file.output}</strong> — <span className="hint">{file.purpose}</span>
                    <div className="code-block">{file.content}</div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {tab === 'apps' && (
          <>
            <div className="page-header">
              <h2>Aplicações</h2>
            </div>

            <form className="card" onSubmit={handleCreateApp}>
              <h3>1. Selecionar repositório</h3>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="app-repo">Repositório GitHub (org/repo)</label>
                  {filteredGithubRepos.length > 0 ? (
                    <select
                      id="app-repo"
                      required
                      value={appForm.repo_full_name}
                      onChange={(e) => {
                        const value = e.target.value;
                        const selected = filteredGithubRepos.find((r) => r.full_name === value);
                        const nextBranch = selected?.default_branch || 'main';
                        const slug = value
                          ? value
                              .split('/')[1]
                              .toLowerCase()
                              .replace(/[^a-z0-9-]/g, '-')
                          : '';
                        setAppForm((prev) => ({
                          ...prev,
                          repo_full_name: value,
                          branch: nextBranch,
                          name: slug,
                        }));
                        setRepoBranches([]);
                        if (value) {
                          const [owner, repo] = value.split('/', 2);
                          api
                            .githubBranches(owner, repo)
                            .then((branches) => setRepoBranches(branches))
                            .catch(() => setRepoBranches([]));
                          runRepoAnalysis(value, nextBranch);
                        } else {
                          setRepoAnalysis(null);
                        }
                      }}
                    >
                      <option value="">Selecione um repositório</option>
                      {filteredGithubRepos.map((repo) => (
                        <option key={repo.full_name} value={repo.full_name}>
                          {repo.full_name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id="app-repo"
                      required
                      placeholder="terabits/portal-cliente"
                      value={appForm.repo_full_name}
                      onChange={(e) =>
                        setAppForm({ ...appForm, repo_full_name: e.target.value })
                      }
                    />
                  )}
                </div>
                <div className="field">
                  <label htmlFor="app-branch">Branch</label>
                  {repoBranches.length > 0 ? (
                    <select
                      id="app-branch"
                      required
                      value={appForm.branch}
                      onChange={(e) => {
                        const nextBranch = e.target.value;
                        setAppForm((prev) => ({ ...prev, branch: nextBranch }));
                        if (appForm.repo_full_name) {
                          runRepoAnalysis(appForm.repo_full_name, nextBranch);
                        }
                      }}
                    >
                      {repoBranches.map((branchName) => (
                        <option key={branchName} value={branchName}>
                          {branchName}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id="app-branch"
                      required
                      value={appForm.branch}
                      onChange={(e) => setAppForm({ ...appForm, branch: e.target.value })}
                    />
                  )}
                </div>
              </div>

              {analyzingRepo && (
                <div className="analyzing-box" role="status">
                  <span className="spinner" aria-hidden="true" />
                  Analisando manifestos do repositório...
                </div>
              )}

              {!analyzingRepo && repoAnalysis && (
                <div className="card" style={{ marginTop: '0.5rem', marginBottom: '0.9rem' }}>
                  <strong>Análise (sem IA):</strong> {repoAnalysis.detected_stack}
                  {repoAnalysis.suggested_cookbook ? (
                    <div className="hint">
                      Cookbook sugerido: <code>{repoAnalysis.suggested_cookbook}</code>
                    </div>
                  ) : (
                    <div className="row-actions" style={{ marginTop: '0.45rem' }}>
                      <span className="hint">Sem cookbook pronto para esta stack.</span>
                      <button
                        className="btn"
                        type="button"
                        onClick={() =>
                          handleOpenCreateCookbookForStack(repoAnalysis.detected_stack)
                        }
                      >
                        Criar cookbook para essa stack
                      </button>
                    </div>
                  )}
                  {repoAnalysis.warnings.length > 0 && (
                    <ul className="plain-list" style={{ marginTop: '0.4rem' }}>
                      {repoAnalysis.warnings.map((w) => (
                        <li key={w} className="hint">
                          {w}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <h3 style={{ marginTop: '0.75rem' }}>2. Configurar aplicação</h3>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="app-name">Nome (slug)</label>
                  <input
                    id="app-name"
                    required
                    placeholder="portal-cliente"
                    value={appForm.name}
                    onChange={(e) => setAppForm({ ...appForm, name: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="app-cookbook">Cookbook</label>
                  <select
                    id="app-cookbook"
                    required
                    value={appForm.cookbook_id}
                    onChange={(e) => setAppForm({ ...appForm, cookbook_id: e.target.value })}
                  >
                    <option value="">Selecione um cookbook</option>
                    {cookbooks.map((cb) => (
                      <option key={cb.id} value={cb.id}>
                        {cb.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="app-server">Servidor destino</label>
                  <select
                    id="app-server"
                    required
                    value={appForm.server_id}
                    onChange={(e) => setAppForm({ ...appForm, server_id: e.target.value })}
                  >
                    <option value="">Selecione uma VPS</option>
                    {servers.map((srv) => (
                      <option key={srv.id} value={srv.id}>
                        {srv.name} ({srv.host})
                      </option>
                    ))}
                  </select>
                  {servers.length === 0 && (
                    <span className="hint">Cadastre um servidor na aba "Servidores (VPS)".</span>
                  )}
                </div>
                <div className="field">
                  <label htmlFor="app-port">Porta (opcional)</label>
                  <input
                    id="app-port"
                    type="number"
                    min="1"
                    max="65535"
                    placeholder="Usa o padrão do cookbook"
                    value={appForm.port}
                    onChange={(e) => setAppForm({ ...appForm, port: e.target.value })}
                  />
                </div>
              </div>
              <div className="row-actions">
                <button
                  className="btn btn-primary"
                  type="submit"
                  disabled={
                    servers.length === 0 || !appForm.server_id || !appForm.cookbook_id
                  }
                >
                  Salvar aplicação
                </button>
                <button
                  className="btn"
                  type="button"
                  disabled={
                    analyzingRepo ||
                    !githubStatus.connected ||
                    !appForm.repo_full_name.includes('/')
                  }
                  onClick={handleAnalyzeRepo}
                >
                  {analyzingRepo ? 'Analisando...' : 'Reanalisar repositório'}
                </button>
              </div>
            </form>

            <div className="card">
              <h3>Aplicações cadastradas</h3>
              {apps.length === 0 ? (
                <p className="hint">Nenhuma aplicação cadastrada ainda.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Nome</th>
                      <th>Repositório</th>
                      <th>Cookbook</th>
                      <th>Tag ativa</th>
                      <th>Status</th>
                      <th>Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {apps.map((item) => (
                      <tr key={item.id}>
                        <td>{item.name}</td>
                        <td>
                          {item.repo_full_name}@{item.branch}
                        </td>
                        <td>{item.cookbook_id}</td>
                        <td>{item.active_tag || '—'}</td>
                        <td>
                          <StatusBadge status={item.status} />
                        </td>
                        <td className="row-actions">
                          <button
                            className="btn"
                            type="button"
                            onClick={() => setSelectedAppId(item.id)}
                          >
                            Ver deploys e logs
                          </button>
                          <button
                            className="btn"
                            type="button"
                            onClick={() => handleDeleteApp(item)}
                          >
                            Remover
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {selectedApp && (
              <div className="card">
                <h3>{selectedApp.name} — deploys e logs</h3>
                <form className="row-actions" onSubmit={handleDeploy}>
                  <input
                    placeholder="Tag (opcional — vazio usa o commit atual)"
                    value={deployTag}
                    onChange={(e) => setDeployTag(e.target.value)}
                    style={{
                      padding: '0.45rem 0.6rem',
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                      minWidth: '280px',
                    }}
                  />
                  <button className="btn btn-primary" type="submit" disabled={deploying}>
                    {deploying ? 'Buildando na VPS...' : 'Disparar deploy'}
                  </button>
                  <button
                    className="btn"
                    type="button"
                    disabled={!githubStatus.connected}
                    onClick={() => handlePrepareRepo(selectedApp.id)}
                  >
                    Abrir PR do cookbook
                  </button>
                  <button
                    className="btn"
                    type="button"
                    onClick={() => handleRotateWebhook(selectedApp.id)}
                  >
                    Gerar token de webhook
                  </button>
                </form>
                {generatedWebhookToken && (
                  <p className="hint" style={{ marginTop: '0.5rem' }}>
                    <code>TRILHO_WEBHOOK_TOKEN</code>: <code>{generatedWebhookToken}</code>
                    <br />
                    <code>TRILHO_WEBHOOK_URL</code>:{' '}
                    <code>
                      {api.baseUrl}/api/v1/webhooks/deploy/{selectedApp.id}
                    </code>
                  </p>
                )}

                <div className="row-actions" style={{ margin: '1rem 0 0.4rem', alignItems: 'center' }}>
                  <h4 style={{ margin: 0 }}>Variáveis de ambiente</h4>
                  <button
                    className="btn"
                    type="button"
                    disabled={demoMode || !githubStatus.connected}
                    onClick={() => handleDetectAppEnvKeys(selectedApp)}
                  >
                    Ler .env.example
                  </button>
                </div>
                {repoAnalysis?.repo_full_name === selectedApp.repo_full_name &&
                  (repoAnalysis.suggested_env_keys || []).length > 0 && (
                    <div className="row-actions" style={{ marginBottom: '0.5rem' }}>
                      <span className="hint">Sugeridas do repositório:</span>
                      {repoAnalysis.suggested_env_keys.map((key) => (
                        <button
                          key={key}
                          className="btn"
                          type="button"
                          onClick={() => setEnvForm((prev) => ({ ...prev, key }))}
                        >
                          + {key}
                        </button>
                      ))}
                    </div>
                  )}
                <form className="row-actions" onSubmit={handleSaveEnv} autoComplete="off">
                  <input
                    required
                    autoComplete="off"
                    name="trilho_env_key"
                    placeholder="CHAVE (ex.: DATABASE_URL)"
                    value={envForm.key}
                    onChange={(e) => setEnvForm({ ...envForm, key: e.target.value })}
                    style={{
                      padding: '0.45rem 0.6rem',
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                    }}
                  />
                  <input
                    type="password"
                    required
                    autoComplete="new-password"
                    name="trilho_env_value"
                    placeholder="Valor"
                    value={envForm.value}
                    onChange={(e) => setEnvForm({ ...envForm, value: e.target.value })}
                    style={{
                      padding: '0.45rem 0.6rem',
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                    }}
                  />
                  <select
                    value={envForm.kind}
                    onChange={(e) => setEnvForm({ ...envForm, kind: e.target.value })}
                    style={{
                      padding: '0.45rem 0.6rem',
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                      background: 'var(--surface)',
                    }}
                  >
                    <option value="runtime">Runtime (VPS)</option>
                    <option value="build">Build (GitHub Actions)</option>
                  </select>
                  <button className="btn" type="submit">
                    Salvar variável
                  </button>
                </form>
                {(selectedApp.env_items || []).length > 0 && (
                  <div className="row-actions" style={{ marginTop: '0.5rem' }}>
                    <span className="hint">Chaves salvas (criptografadas):</span>
                    {selectedApp.env_items.map((item) => (
                      <button
                        key={item.key}
                        className="btn"
                        type="button"
                        title="Clique para remover esta variável"
                        onClick={() => handleDeleteEnv(selectedApp.id, item.key)}
                      >
                        {item.key} ({item.kind}) ×
                      </button>
                    ))}
                  </div>
                )}
                {lastPrUrl && (
                  <p className="hint" style={{ marginTop: '0.5rem' }}>
                    PR aberto:{' '}
                    <a href={lastPrUrl} target="_blank" rel="noreferrer">
                      {lastPrUrl}
                    </a>
                  </p>
                )}

                <h4 style={{ margin: '1rem 0 0.4rem' }}>Histórico</h4>
                {deployments.length === 0 ? (
                  <p className="hint">Nenhum deploy realizado ainda.</p>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th>Tag</th>
                        <th>Ação</th>
                        <th>Status</th>
                        <th>Health</th>
                        <th>Rollback</th>
                      </tr>
                    </thead>
                    <tbody>
                      {deployments.map((dep) => (
                        <tr key={dep.id}>
                          <td>{dep.image_tag}</td>
                          <td>{dep.action}</td>
                          <td>
                            <StatusBadge status={dep.status} />
                          </td>
                          <td>HTTP {dep.healthcheck_http}</td>
                          <td>
                            <button
                              className="btn"
                              type="button"
                              onClick={() => handleRollback(dep)}
                            >
                              Reverter
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                <div className="row-actions" style={{ margin: '1rem 0 0.4rem', alignItems: 'center' }}>
                  <h4 style={{ margin: 0 }}>Logs</h4>
                  <button
                    className="btn"
                    type="button"
                    disabled={demoMode}
                    onClick={handleLoadContainerLogs}
                  >
                    Logs ao vivo (Docker)
                  </button>
                </div>
                <div className="code-block">{logs.join('\n') || 'Sem logs disponíveis.'}</div>
              </div>
            )}
          </>
        )}

        {tab === 'github' && (
          <>
            <div className="page-header">
              <h2>Integração com GitHub</h2>
            </div>

            <div className="card">
              <h3>
                Status:{' '}
                <StatusBadge status={githubStatus.connected ? 'online' : 'desconectado'} />
              </h3>
              {githubStatus.connected ? (
                <>
                  <p className="hint">
                    Conectado como <strong>@{githubStatus.login}</strong> (token mantido apenas em
                    memória até adicionarmos SQLite + criptografia Fernet).
                  </p>
                  <button className="btn" type="button" onClick={handleGithubDisconnect}>
                    Desconectar token
                  </button>
                </>
              ) : (
                <form onSubmit={handleGithubConnect}>
                  <div className="field">
                    <label htmlFor="gh-token">Fine-grained Personal Access Token</label>
                    <input
                      id="gh-token"
                      type="password"
                      required
                      placeholder="github_pat_..."
                      value={githubToken}
                      onChange={(e) => setGithubToken(e.target.value)}
                    />
                    <span className="hint">
                      Permissões mínimas: <code>Metadata: Read</code>,{' '}
                      <code>Contents: Read and write</code> e{' '}
                      <code>Pull requests: Read and write</code>. O token nunca é devolvido pela
                      API.
                    </span>
                  </div>
                  <button className="btn btn-primary" type="submit">
                    Conectar GitHub
                  </button>
                </form>
              )}
            </div>

            {githubRepos.length > 0 && (
              <div className="card">
                <div className="page-header" style={{ marginBottom: '0.75rem' }}>
                  <h3 style={{ margin: 0 }}>
                    Repositórios acessíveis ({filteredGithubRepos.length})
                  </h3>
                  <select
                    aria-label="Filtrar por organização ou usuário"
                    value={githubOwnerFilter}
                    onChange={(e) => setGithubOwnerFilter(e.target.value)}
                    style={{
                      padding: '0.35rem 0.6rem',
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                      background: 'var(--surface)',
                    }}
                  >
                    <option value="all">Todos ({githubRepos.length})</option>
                    {githubOwners.map((owner) => (
                      <option key={owner} value={owner}>
                        {owner}
                      </option>
                    ))}
                  </select>
                </div>
                <table>
                  <thead>
                    <tr>
                      <th>Repositório</th>
                      <th>Branch padrão</th>
                      <th>Visibilidade</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredGithubRepos.map((repo) => (
                      <tr key={repo.full_name}>
                        <td>{repo.full_name}</td>
                        <td>{repo.default_branch}</td>
                        <td>{repo.private ? 'privado' : 'público'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

export default App;
