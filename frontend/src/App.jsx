import { useCallback, useEffect, useState } from 'react';
import { api } from './services/api.js';

const TABS = [
  { id: 'apps', label: 'Aplicações' },
  { id: 'servers', label: 'Servidores (VPS)' },
  { id: 'cookbooks', label: 'Cookbooks' },
  { id: 'github', label: 'GitHub' },
];

function StatusBadge({ status }) {
  const isOk = status === 'healthy' || status === 'simulated_ok' || status === 'online';
  return <span className={`badge ${isOk ? 'badge-ok' : ''}`}>{status}</span>;
}

function App() {
  const [tab, setTab] = useState('apps');
  const [apiOnline, setApiOnline] = useState(null);
  const [servers, setServers] = useState([]);
  const [cookbooks, setCookbooks] = useState([]);
  const [apps, setApps] = useState([]);
  const [selectedAppId, setSelectedAppId] = useState(null);
  const [deployments, setDeployments] = useState([]);
  const [logs, setLogs] = useState([]);
  const [feedback, setFeedback] = useState(null);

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
    cookbook_id: 'fastapi-python',
    server_id: '',
    port: '',
  });

  const [deployTag, setDeployTag] = useState('');
  const [previewState, setPreviewState] = useState({
    cookbook_id: 'fastapi-python',
    app_name: 'minha-api',
    repo_full_name: 'terabits/minha-api',
    branch: 'main',
    files: [],
  });

  const showError = (err) => setFeedback({ type: 'error', text: err.message });
  const showOk = (text) => setFeedback({ type: 'ok', text });

  const loadAll = useCallback(async () => {
    try {
      await api.health();
      setApiOnline(true);
      const [srv, cbs, appList] = await Promise.all([
        api.listServers(),
        api.listCookbooks(),
        api.listApps(),
      ]);
      setServers(srv);
      setCookbooks(cbs);
      setApps(appList);
      setAppForm((prev) => ({
        ...prev,
        cookbook_id: prev.cookbook_id || cbs[0]?.id || '',
        server_id: prev.server_id || srv[0]?.id || '',
      }));
    } catch (err) {
      setApiOnline(false);
      showError(err);
    }
  }, []);

  const loadAppDetails = useCallback(async (appId) => {
    if (!appId) {
      setDeployments([]);
      setLogs([]);
      return;
    }
    try {
      const [deploys, logRes] = await Promise.all([
        api.listDeployments(appId),
        api.getLogs(appId),
      ]);
      setDeployments(deploys);
      setLogs(logRes.lines);
    } catch (err) {
      showError(err);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    loadAppDetails(selectedAppId);
  }, [selectedAppId, loadAppDetails]);

  const handleCreateServer = async (event) => {
    event.preventDefault();
    setFeedback(null);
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

  const handleTestServer = async (serverId) => {
    setFeedback(null);
    try {
      const res = await api.testServer(serverId);
      await loadAll();
      showOk(res.message);
    } catch (err) {
      showError(err);
    }
  };

  const handleCreateApp = async (event) => {
    event.preventDefault();
    setFeedback(null);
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
    if (!selectedAppId || !deployTag.trim()) return;
    setFeedback(null);
    try {
      await api.triggerDeploy(selectedAppId, deployTag.trim());
      setDeployTag('');
      await loadAll();
      await loadAppDetails(selectedAppId);
      showOk('Deploy registrado.');
    } catch (err) {
      showError(err);
    }
  };

  const handleRollback = async (deployment) => {
    const confirmed = window.confirm(
      `Reverter para a tag "${deployment.image_tag}"?`
    );
    if (!confirmed) return;
    setFeedback(null);
    try {
      await api.rollbackDeployment(deployment.id);
      await loadAll();
      await loadAppDetails(selectedAppId);
      showOk(`Rollback concluído para "${deployment.image_tag}".`);
    } catch (err) {
      showError(err);
    }
  };

  const handlePreviewCookbook = async (event) => {
    event.preventDefault();
    setFeedback(null);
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

  const selectedApp = apps.find((item) => item.id === selectedAppId) || null;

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
          API: {apiOnline === null ? 'verificando...' : apiOnline ? 'online' : 'offline'}
          <div className="hint">{api.baseUrl}</div>
        </div>
      </aside>

      <main className="content">
        {feedback && (
          <div
            className={`alert ${feedback.type === 'error' ? 'alert-error' : 'alert-ok'}`}
            role="status"
          >
            {feedback.text}
          </div>
        )}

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
                        <td>
                          <button
                            className="btn"
                            type="button"
                            onClick={() => handleTestServer(srv.id)}
                          >
                            Testar conexão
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
              <h3>Cadastrar aplicação</h3>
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
                  <label htmlFor="app-repo">Repositório GitHub (org/repo)</label>
                  <input
                    id="app-repo"
                    required
                    placeholder="terabits/portal-cliente"
                    value={appForm.repo_full_name}
                    onChange={(e) =>
                      setAppForm({ ...appForm, repo_full_name: e.target.value })
                    }
                  />
                </div>
                <div className="field">
                  <label htmlFor="app-cookbook">Cookbook</label>
                  <select
                    id="app-cookbook"
                    value={appForm.cookbook_id}
                    onChange={(e) => setAppForm({ ...appForm, cookbook_id: e.target.value })}
                  >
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
                  <label htmlFor="app-branch">Branch</label>
                  <input
                    id="app-branch"
                    required
                    value={appForm.branch}
                    onChange={(e) => setAppForm({ ...appForm, branch: e.target.value })}
                  />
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
              <button
                className="btn btn-primary"
                type="submit"
                disabled={servers.length === 0 || !appForm.server_id}
              >
                Salvar aplicação
              </button>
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
                        <td>
                          <button
                            className="btn"
                            type="button"
                            onClick={() => setSelectedAppId(item.id)}
                          >
                            Ver deploys e logs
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
                <h3>
                  {selectedApp.name} — deploys e logs
                </h3>
                <form className="row-actions" onSubmit={handleDeploy}>
                  <input
                    required
                    placeholder="Tag da imagem (ex.: sha-a1b2c3d)"
                    value={deployTag}
                    onChange={(e) => setDeployTag(e.target.value)}
                    style={{
                      padding: '0.45rem 0.6rem',
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                      minWidth: '240px',
                    }}
                  />
                  <button className="btn btn-primary" type="submit">
                    Disparar deploy
                  </button>
                </form>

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

                <h4 style={{ margin: '1rem 0 0.4rem' }}>Logs</h4>
                <div className="code-block">{logs.join('\n') || 'Sem logs disponíveis.'}</div>
              </div>
            )}
          </>
        )}

        {tab === 'github' && (
          <div className="card">
            <h2>Integração com GitHub</h2>
            <p className="hint">
              No MVP, a conexão será feita via <strong>Fine-grained Personal Access Token</strong>{' '}
              com acesso apenas aos repositórios selecionados (<code>Contents</code> e{' '}
              <code>Pull requests</code>: read/write) para listar repos, branches e abrir o PR do
              cookbook automaticamente.
            </p>
            <p className="hint">
              A persistência criptografada do token e as chamadas à API REST do GitHub entram no
              próximo PR.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
