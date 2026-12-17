import { ArrowUpRight, Box, GitBranch, Plus, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { StatusBadge } from '../components/StatusBadge';
import { platformService } from '../services/platformService';
import type {
  Application,
  EnvironmentName,
  GitHubRepoOption,
  VpsServer,
} from '../types/domain';

export function AppsPage() {
  const [apps, setApps] = useState<Application[]>([]);
  const [servers, setServers] = useState<VpsServer[]>([]);
  const [repos, setRepos] = useState<GitHubRepoOption[]>([]);
  const [showModal, setShowModal] = useState(false);

  const [selectedRepo, setSelectedRepo] = useState('');
  const [branch, setBranch] = useState('main');
  const [stack, setStack] = useState('Node.js / NestJS');
  const [environment, setEnvironment] = useState<EnvironmentName>('staging');
  const [serverId, setServerId] = useState('');
  const [domain, setDomain] = useState('');
  const [port, setPort] = useState('3000');

  const loadData = async () => {
    const [appList, srvList, repoList] = await Promise.all([
      platformService.listApps(),
      platformService.listServers(),
      platformService.listGitHubRepos(),
    ]);
    setApps(appList);
    setServers(srvList);
    setRepos(repoList);
    if (!selectedRepo && repoList[0]) {
      setSelectedRepo(repoList[0].fullName);
      setBranch(repoList[0].defaultBranch);
    }
    if (!serverId && srvList[0]) {
      setServerId(srvList[0].id);
    }
  };

  useEffect(() => {
    let active = true;
    void Promise.all([
      platformService.listApps(),
      platformService.listServers(),
      platformService.listGitHubRepos(),
    ]).then(([appList, srvList, repoList]) => {
      if (!active) return;
      setApps(appList);
      setServers(srvList);
      setRepos(repoList);
      if (repoList[0]) {
        setSelectedRepo(repoList[0].fullName);
        setBranch(repoList[0].defaultBranch);
      }
      if (srvList[0]) {
        setServerId(srvList[0].id);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const currentRepo = repos.find((r) => r.fullName === selectedRepo);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedRepo || !serverId) return;
    const shortName = selectedRepo.split('/')[1] ?? selectedRepo;
    await platformService.createApp({
      name: shortName,
      stack,
      repoFullName: selectedRepo,
      branch,
      environment,
      serverId,
      domain: domain.trim() || `${shortName}.terabits.com.br`,
      port: Number(port) || 3000,
    });
    setDomain('');
    setShowModal(false);
    await loadData();
  };

  const serverNameById = (id: string) =>
    servers.find((s) => s.id === id)?.name ?? id;

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Aplicações &amp; Ambientes (RF03)</h1>
          <p className="page-desc">
            Conecte repositórios do GitHub, defina ambientes e escolha em qual VPS cada um roda.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setShowModal(true)}>
          <Plus size={16} />
          Nova Aplicação
        </button>
      </div>

      <div className="card-grid">
        {apps.map((app) => (
          <div key={app.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <div className="brand-icon">
                  <Box size={17} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '1rem' }}>{app.name}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{app.stack}</div>
                </div>
              </div>
              <Link to={`/apps/${app.id}`} className="btn btn-secondary btn-sm">
                Abrir <ArrowUpRight size={14} />
              </Link>
            </div>

            <div className="mono" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
              {app.ghcrImage}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {app.environments.map((env) => (
                <div
                  key={env.environment}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    padding: '0.55rem 0.7rem',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-canvas)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: '0.79rem',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <span className="badge badge-info mono">{env.environment}</span>
                      <span className="mono" style={{ color: 'var(--text-secondary)' }}>
                        {serverNameById(env.serverId)}
                      </span>
                    </div>
                    <div
                      className="mono"
                      style={{ fontSize: '0.73rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                    >
                      <GitBranch size={12} /> {env.branch} • {env.currentVersion}
                    </div>
                  </div>
                  <StatusBadge status={env.healthStatus} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {showModal && (
        <div className="modal-backdrop">
          <div className="modal">
            <div className="modal-header">
              <h2 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Cadastrar Aplicação via GitHub</h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowModal(false)}
              >
                <X size={15} />
              </button>
            </div>

            <form className="form-grid" onSubmit={(e) => void handleCreate(e)}>
              <div className="field">
                <label>Repositório GitHub (via API)</label>
                <select
                  className="select mono"
                  value={selectedRepo}
                  onChange={(e) => {
                    const next = repos.find((r) => r.fullName === e.target.value);
                    setSelectedRepo(e.target.value);
                    if (next) setBranch(next.defaultBranch);
                  }}
                >
                  {repos.map((r) => (
                    <option key={r.fullName} value={r.fullName}>
                      {r.fullName}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div className="field">
                  <label>Branch</label>
                  <select
                    className="select mono"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                  >
                    {(currentRepo?.branches ?? ['main']).map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label>Stack</label>
                  <input
                    className="input"
                    value={stack}
                    onChange={(e) => setStack(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div className="field">
                  <label>Ambiente Inicial</label>
                  <select
                    className="select mono"
                    value={environment}
                    onChange={(e) => setEnvironment(e.target.value as EnvironmentName)}
                  >
                    <option value="dev">dev</option>
                    <option value="staging">staging</option>
                    <option value="prod">prod</option>
                  </select>
                </div>

                <div className="field">
                  <label>VPS de Destino</label>
                  <select
                    className="select mono"
                    value={serverId}
                    onChange={(e) => setServerId(e.target.value)}
                  >
                    {servers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.host})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.75rem' }}>
                <div className="field">
                  <label>Domínio (Nginx)</label>
                  <input
                    className="input mono"
                    placeholder="app.terabits.com.br"
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Porta Container</label>
                  <input
                    className="input mono"
                    value={port}
                    onChange={(e) => setPort(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.4rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowModal(false)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary">
                  Cadastrar Aplicação
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
