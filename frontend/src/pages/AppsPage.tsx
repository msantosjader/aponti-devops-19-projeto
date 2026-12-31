import { ArrowRight, Box, Check, Copy, GitBranch, Plus, Search, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { FeedbackBanner } from '../components/FeedbackBanner';
import { StatusIndicator } from '../components/StatusIndicator';
import { errorMessage } from '../services/apiClient';
import { platformService } from '../services/platformService';
import type {
  Application,
  AuthUser,
  EnvironmentName,
  GitHubRepoOption,
  VpsServer,
} from '../types/domain';
import { validateAppInput } from '../utils/filters';
import { formatDateTime } from '../utils/format';
import { canCreateApp, canTriggerDeploy } from '../utils/rbac';

interface AppsPageProps {
  user: AuthUser;
}

type AppHealthFilter = 'all' | 'healthy' | 'unhealthy';

export function AppsPage({ user }: AppsPageProps) {
  const [apps, setApps] = useState<Application[]>([]);
  const [servers, setServers] = useState<VpsServer[]>([]);
  const [repos, setRepos] = useState<GitHubRepoOption[]>([]);
  const [search, setSearch] = useState('');
  const [healthFilter, setHealthFilter] = useState<AppHealthFilter>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  // Create app form state
  const [name, setName] = useState('');
  const [stack, setStack] = useState('Node.js / TypeScript');
  const [repoFullName, setRepoFullName] = useState('');
  const [branch, setBranch] = useState('main');
  const [environment, setEnvironment] = useState<EnvironmentName>('staging');
  const [serverId, setServerId] = useState('');
  const [domain, setDomain] = useState('');
  const [port, setPort] = useState('3000');
  const [healthPath, setHealthPath] = useState('/health');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([platformService.listApps(), platformService.listServers()])
      .then(([appList, srvList]) => {
        if (!active) return;
        setApps(appList);
        setServers(srvList);
        const firstOnline = srvList.find((s) => s.status === 'online') ?? srvList[0];
        if (firstOnline) setServerId(firstOnline.id);
      })
      .catch((err: unknown) => {
        if (active) setError(errorMessage(err, 'Erro ao listar aplicações.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // A lista vem do GitHub: só é buscada quando a pessoa vai cadastrar uma aplicação.
  const openCreateModal = async () => {
    setFormError(null);
    setModalOpen(true);
    if (repos.length > 0) return;
    try {
      const repoList = await platformService.listGitHubRepos();
      setRepos(repoList);
      if (repoList[0]) fillFromRepo(repoList[0]);
      else setFormError('A organização conectada não tem repositórios ativos.');
    } catch (err: unknown) {
      setFormError(errorMessage(err, 'Erro ao listar os repositórios do GitHub.'));
    }
  };

  const fillFromRepo = (repo: GitHubRepoOption) => {
    setRepoFullName(repo.fullName);
    setBranch(repo.defaultBranch);
    if (!name.trim()) setName((repo.fullName.split('/')[1] ?? '').toLowerCase());
  };

  const selectedRepo = repos.find((r) => r.fullName === repoFullName);

  const handleCreateApp = async (e: FormEvent) => {
    e.preventDefault();
    const parsedPort = Number(port);
    const err = validateAppInput({
      name,
      stack,
      repoFullName,
      branch,
      serverId,
      domain,
      port: parsedPort,
      healthPath,
    });
    if (err) {
      setFormError(err);
      return;
    }

    setFormError(null);
    setSaving(true);
    try {
      const created = await platformService.createApp({
        name,
        stack,
        repoFullName,
        branch,
        environment,
        serverId,
        domain,
        port: parsedPort,
        healthPath,
      });
      setApps((prev) => [created, ...prev]);
      setModalOpen(false);
      setName('');
      setDomain('');
    } catch (e2: unknown) {
      setFormError(errorMessage(e2, 'Erro ao criar aplicação.'));
    } finally {
      setSaving(false);
    }
  };

  const handleCopyImage = async (appId: string, ghcrImage: string) => {
    try {
      await navigator.clipboard.writeText(ghcrImage);
      setCopiedId(appId);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  const filteredApps = apps.filter((app) => {
    const q = search.trim().toLowerCase();
    if (
      q &&
      !`${app.name} ${app.stack} ${app.repoFullName} ${app.ghcrImage}`.toLowerCase().includes(q)
    ) {
      return false;
    }
    if (healthFilter === 'unhealthy') {
      return app.environments.some((e) => e.healthStatus === 'unhealthy');
    }
    if (healthFilter === 'healthy') {
      return (
        app.environments.length > 0 && app.environments.every((e) => e.healthStatus === 'healthy')
      );
    }
    return true;
  });

  const serverNameById = (id: string) => servers.find((s) => s.id === id)?.name ?? id;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white">
            Aplicações & Ambientes
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Serviços conectados ao GitHub e GHCR com ambientes isolados por container e domínio.
          </p>
        </div>

        {canCreateApp(user.role) && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg shadow-[0_8px_24px_-6px_rgba(37,99,235,0.7)] transition-all whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <Plus size={15} aria-hidden="true" />
            <span>Nova Aplicação</span>
          </button>
        )}
      </div>

      <FeedbackBanner feedback={error ? { type: 'error', text: error } : null} />

      {/* Search & Health Filter Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar por nome, stack ou repositório..."
            aria-label="Filtrar aplicações"
            className="w-full pl-9 pr-3.5 py-2 text-sm input-dark rounded-lg"
          />
        </div>

        <div
          className="inline-flex p-1 bg-[#090f1f] border border-blue-950/80 rounded-lg gap-1"
          role="group"
          aria-label="Filtrar saúde das aplicações"
        >
          {(
            [
              { id: 'all', label: 'Todas' },
              { id: 'healthy', label: 'Saudáveis' },
              { id: 'unhealthy', label: 'Com alerta' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setHealthFilter(f.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                healthFilter === f.id
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Application List */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-36 rounded-xl surface-card animate-pulse" />
          ))}
        </div>
      ) : filteredApps.length === 0 ? (
        <div className="p-12 text-center rounded-xl surface-card">
          <Box size={24} className="mx-auto text-slate-500 mb-3" aria-hidden="true" />
          <p className="text-sm font-medium text-white">Nenhuma aplicação encontrada</p>
          <p className="mt-1 text-xs text-slate-400">
            Ajuste o filtro de busca ou cadastre uma nova aplicação vinculada ao GitHub.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {filteredApps.map((app) => (
            <article
              key={app.id}
              className="rounded-xl surface-card overflow-hidden transition-colors hover:border-blue-500/35"
            >
              <div className="px-5 py-4 border-b border-blue-950/75 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="font-mono text-base font-bold text-white">{app.name}</h2>
                    <span className="text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-xs text-blue-300/90">{app.stack}</span>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-xs text-slate-400 font-mono flex-wrap">
                    <span className="inline-flex items-center gap-1">
                      <GitBranch size={12} className="text-blue-400" aria-hidden="true" />
                      {app.repoFullName}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyImage(app.id, app.ghcrImage)}
                      className="inline-flex items-center gap-1 text-slate-400 hover:text-blue-300 transition-colors"
                      aria-label={`Copiar URI da imagem GHCR de ${app.name}`}
                    >
                      <span className="truncate">{app.ghcrImage}</span>
                      {copiedId === app.id ? (
                        <Check size={12} className="text-emerald-400 shrink-0" />
                      ) : (
                        <Copy size={11} className="shrink-0" />
                      )}
                    </button>
                  </div>
                </div>

                <Link
                  to={`/apps/${app.id}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-200 bg-blue-600/20 hover:bg-blue-600/35 border border-blue-500/35 rounded-lg transition-all whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  <span>Abrir painel da app</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </div>

              {/* Environments Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-blue-950/70 text-[11px] font-medium text-slate-400 bg-[#070d1b]">
                      <th className="py-2.5 px-5">Ambiente</th>
                      <th className="py-2.5 px-4">Saúde</th>
                      <th className="py-2.5 px-4">VPS Destino</th>
                      <th className="py-2.5 px-4">Domínio & Porta</th>
                      <th className="py-2.5 px-4">Versão Atual</th>
                      <th className="py-2.5 px-5 text-right">Último Deploy</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-blue-950/50 text-xs">
                    {app.environments.map((env) => (
                      <tr key={env.environment} className="hover:bg-blue-950/25 transition-colors">
                        <td className="py-3 px-5 font-mono font-semibold text-white uppercase">
                          {env.environment}
                        </td>
                        <td className="py-3 px-4">
                          <StatusIndicator status={env.healthStatus} compact />
                        </td>
                        <td className="py-3 px-4 font-mono text-blue-300/90">
                          {serverNameById(env.serverId)}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-300">
                          {env.domain}:{env.port}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-200">
                          {env.currentVersion ?? 'sem deploy'}
                        </td>
                        <td className="py-3 px-5 font-mono tabular-nums text-slate-400 text-right">
                          {formatDateTime(env.lastDeployAt, 'nunca')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Modal: Nova Aplicação */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-app-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-xl surface-modal max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-blue-950/80">
              <h2 id="new-app-title" className="font-display text-base font-semibold text-white">
                Cadastrar Nova Aplicação
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-slate-800/80"
                aria-label="Fechar cadastro de aplicação"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateApp} className="p-6 space-y-4" noValidate>
              {formError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-lg border border-red-500/40 bg-red-950/40 text-xs text-red-200"
                >
                  {formError}
                </div>
              )}

              <div>
                <label htmlFor="app-repo" className="block text-xs font-medium text-slate-300 mb-1">
                  Repositório GitHub (organização conectada)
                </label>
                <select
                  id="app-repo"
                  value={repoFullName}
                  onChange={(e) => {
                    const repo = repos.find((r) => r.fullName === e.target.value);
                    if (repo) fillFromRepo(repo);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono input-dark rounded-lg"
                >
                  {repos.length === 0 && <option value="">Carregando repositórios...</option>}
                  {repos.map((r) => (
                    <option key={r.fullName} value={r.fullName}>
                      {r.fullName}
                    </option>
                  ))}
                </select>
                {selectedRepo && (
                  <p className="mt-1 text-xs text-blue-300/80 font-mono">
                    Imagem GHCR: {selectedRepo.suggestedImage}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="app-name"
                    className="block text-xs font-medium text-slate-300 mb-1"
                  >
                    Nome da aplicação (slug)
                  </label>
                  <input
                    id="app-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="integrador-nfse"
                    className="w-full px-3 py-2 text-sm font-mono input-dark rounded-lg"
                  />
                </div>
                <div>
                  <label
                    htmlFor="app-stack"
                    className="block text-xs font-medium text-slate-300 mb-1"
                  >
                    Stack / Runtime
                  </label>
                  <input
                    id="app-stack"
                    type="text"
                    value={stack}
                    onChange={(e) => setStack(e.target.value)}
                    placeholder="Node.js / NestJS"
                    className="w-full px-3 py-2 text-sm input-dark rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor="app-env"
                    className="block text-xs font-medium text-slate-300 mb-1"
                  >
                    Ambiente inicial
                  </label>
                  <select
                    id="app-env"
                    value={environment}
                    onChange={(e) => setEnvironment(e.target.value as EnvironmentName)}
                    className="w-full px-3 py-2 text-sm font-mono input-dark rounded-lg"
                  >
                    <option value="dev">dev</option>
                    <option value="staging">staging</option>
                    {canTriggerDeploy(user.role, 'prod') && <option value="prod">prod</option>}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="app-branch"
                    className="block text-xs font-medium text-slate-300 mb-1"
                  >
                    Branch
                  </label>
                  <select
                    id="app-branch"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono input-dark rounded-lg"
                  >
                    {(selectedRepo?.branches ?? []).map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="app-vps"
                    className="block text-xs font-medium text-slate-300 mb-1"
                  >
                    VPS de destino
                  </label>
                  <select
                    id="app-vps"
                    value={serverId}
                    onChange={(e) => setServerId(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono input-dark rounded-lg"
                  >
                    {servers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.status})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="app-domain"
                    className="block text-xs font-medium text-slate-300 mb-1"
                  >
                    Domínio
                  </label>
                  <input
                    id="app-domain"
                    type="text"
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    placeholder="nfse.terabits.com.br"
                    className="w-full px-3 py-2 text-sm font-mono input-dark rounded-lg"
                  />
                </div>
                <div>
                  <label
                    htmlFor="app-port"
                    className="block text-xs font-medium text-slate-300 mb-1"
                  >
                    Porta do container
                  </label>
                  <input
                    id="app-port"
                    type="number"
                    value={port}
                    onChange={(e) => setPort(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums input-dark rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="app-health"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Rota de Health Check (HTTP 200 OK)
                </label>
                <input
                  id="app-health"
                  type="text"
                  value={healthPath}
                  onChange={(e) => setHealthPath(e.target.value)}
                  placeholder="/health"
                  className="w-full px-3 py-2 text-sm font-mono input-dark rounded-lg"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-blue-950/75">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-800/80 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg shadow-[0_6px_20px_-6px_rgba(37,99,235,0.65)]"
                >
                  {saving ? 'Cadastrando...' : 'Criar aplicação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
