import { RotateCcw, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { StatusIndicator } from '../components/StatusIndicator';
import { TerminalLogViewer } from '../components/TerminalLogViewer';
import { platformService } from '../services/platformService';
import type {
  Application,
  AuthUser,
  DeployStatus,
  Deployment,
  EnvironmentName,
} from '../types/domain';
import { filterDeployments } from '../utils/filters';
import { canRollback } from '../utils/rbac';

interface DeploysPageProps {
  user: AuthUser;
}

export function DeploysPage({ user }: DeploysPageProps) {
  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [apps, setApps] = useState<Application[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [appFilter, setAppFilter] = useState<string>('all');
  const [envFilter, setEnvFilter] = useState<EnvironmentName | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<DeployStatus | 'all'>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([platformService.listDeployments(), platformService.listApps()])
      .then(([deps, appList]) => {
        if (!active) return;
        setDeployments(deps);
        setApps(appList);
        if (deps[0]) setSelectedId(deps[0].id);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const hasRunning = deployments.some((d) => d.status === 'running');
  useEffect(() => {
    if (!hasRunning) return;
    const interval = window.setInterval(async () => {
      const freshList = await platformService.listDeployments();
      setDeployments(freshList);
    }, 600);
    return () => window.clearInterval(interval);
  }, [hasRunning]);

  const filtered = filterDeployments(deployments, {
    appId: appFilter,
    environment: envFilter,
    status: statusFilter,
    query,
  });

  const selectedDep = filtered.find((d) => d.id === selectedId) ?? filtered[0] ?? null;

  const handleRollback = async (dep: Deployment) => {
    if (!canRollback(user.role, dep.environment)) return;
    setFeedback(null);
    try {
      const rolled = await platformService.rollbackDeployment(dep.id);
      setDeployments((prev) => [rolled, ...prev]);
      setSelectedId(rolled.id);
      setFeedback({
        type: 'success',
        text: `Rollback de ${dep.appName} (${dep.environment}) para ${dep.versionTag} concluído.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao executar rollback.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-white">
          Deploys & Rollback
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Histórico consolidado de publicações, logs SSH/Docker e reversão em 1 clique por ambiente.
        </p>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`px-4 py-3 rounded-xl border text-sm ${
            feedback.type === 'error'
              ? 'border-red-500/40 bg-red-950/40 text-red-200'
              : 'border-emerald-500/40 bg-emerald-950/35 text-emerald-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar commit, versão, servidor..."
            aria-label="Buscar deploys"
            className="w-full pl-9 pr-3 py-2 text-xs input-dark rounded-lg"
          />
        </div>

        <select
          value={appFilter}
          onChange={(e) => setAppFilter(e.target.value)}
          aria-label="Filtrar por aplicação"
          className="px-3 py-2 text-xs input-dark rounded-lg font-mono"
        >
          <option value="all">Todas as apps</option>
          {apps.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>

        <div
          className="inline-flex p-1 bg-[#090f1f] border border-blue-950/80 rounded-lg gap-0.5"
          role="group"
          aria-label="Filtrar por ambiente"
        >
          {(['all', 'prod', 'staging', 'dev'] as const).map((env) => (
            <button
              key={env}
              type="button"
              onClick={() => setEnvFilter(env)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                envFilter === env
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {env === 'all' ? 'Todos' : env.toUpperCase()}
            </button>
          ))}
        </div>

        <div
          className="inline-flex p-1 bg-[#090f1f] border border-blue-950/80 rounded-lg gap-0.5"
          role="group"
          aria-label="Filtrar por status"
        >
          {(
            [
              { id: 'all', label: 'Todos' },
              { id: 'success', label: 'Sucesso' },
              { id: 'failed', label: 'Falhou' },
              { id: 'rolled_back', label: 'Rollback' },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStatusFilter(st.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === st.id
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {/* Split Ledger & Log Inspector */}
      {loading ? (
        <div className="h-80 rounded-xl surface-card animate-pulse" />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <section className="xl:col-span-6 rounded-xl surface-card overflow-hidden">
            {filtered.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-400">
                Nenhum deploy encontrado com os filtros aplicados.
              </div>
            ) : (
              <div className="divide-y divide-blue-950/60">
                {filtered.map((dep) => {
                  const isActive = selectedDep?.id === dep.id;
                  return (
                    <button
                      key={dep.id}
                      type="button"
                      onClick={() => setSelectedId(dep.id)}
                      className={`w-full text-left px-5 py-4 transition-colors block ${
                        isActive ? 'bg-blue-600/15' : 'hover:bg-blue-950/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="font-mono text-sm font-semibold text-white truncate">
                          {dep.appName}{' '}
                          <span className="text-blue-400 font-normal">/ {dep.environment}</span>
                        </div>
                        <StatusIndicator status={dep.status} compact />
                      </div>
                      <div className="mt-1 text-xs text-slate-300 truncate">
                        {dep.commitMessage}
                      </div>
                      <div className="mt-1.5 flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-400 flex-wrap">
                        <span>{dep.versionTag}</span>
                        <span aria-hidden="true">·</span>
                        <span>{dep.commitSha}</span>
                        <span aria-hidden="true">·</span>
                        <span>{dep.serverName}</span>
                        <span aria-hidden="true">·</span>
                        <span>{dep.startedAt}</span>
                        <span aria-hidden="true">·</span>
                        <span>{dep.durationSeconds}s</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="xl:col-span-6 space-y-4">
            {selectedDep ? (
              <>
                <div className="rounded-xl surface-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <Link
                        to={`/apps/${selectedDep.appId}`}
                        className="font-mono text-base font-bold text-white hover:text-blue-300 transition-colors"
                      >
                        {selectedDep.appName}
                      </Link>
                      <span className="font-mono text-xs uppercase text-blue-400">
                        {selectedDep.environment}
                      </span>
                      <StatusIndicator status={selectedDep.status} compact />
                    </div>
                    <div className="mt-1 text-xs text-slate-400 font-mono">
                      Versão {selectedDep.versionTag} ({selectedDep.commitSha}) · Disparado por{' '}
                      {selectedDep.triggeredBy}
                    </div>
                  </div>

                  {selectedDep.status === 'success' && (
                    <button
                      type="button"
                      disabled={!canRollback(user.role, selectedDep.environment)}
                      onClick={() => handleRollback(selectedDep)}
                      title={
                        canRollback(user.role, selectedDep.environment)
                          ? `Reverter para ${selectedDep.versionTag}`
                          : 'Seu perfil RBAC não permite rollback neste ambiente'
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg shadow-[0_6px_18px_-6px_rgba(37,99,235,0.65)] whitespace-nowrap shrink-0 self-start sm:self-auto"
                    >
                      <RotateCcw size={13} aria-hidden="true" />
                      <span>Rollback para {selectedDep.versionTag}</span>
                    </button>
                  )}
                </div>

                <TerminalLogViewer
                  title={`${selectedDep.appName}-${selectedDep.environment} · ${selectedDep.versionTag}`}
                  subtitle={selectedDep.serverName}
                  logs={selectedDep.logs}
                  isRunning={selectedDep.status === 'running'}
                  maxHeightClass="max-h-[420px]"
                />
              </>
            ) : (
              <div className="p-10 rounded-xl surface-card text-center text-xs text-slate-400">
                Selecione um deploy à esquerda para inspecionar os logs.
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
