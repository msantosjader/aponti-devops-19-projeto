import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  RotateCcw,
  Server,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ServerMetricsBar } from '../components/ServerMetricsBar';
import { StatusIndicator } from '../components/StatusIndicator';
import { TerminalLogViewer } from '../components/TerminalLogViewer';
import { errorMessage } from '../services/apiClient';
import { platformService } from '../services/platformService';
import type { Application, AuthUser, Deployment, VpsServer } from '../types/domain';
import { computeServerSummary, getServerIndicator } from '../utils/filters';
import { formatDateTime } from '../utils/format';
import { canTestServer } from '../utils/rbac';

interface OverviewPageProps {
  user: AuthUser;
}

export function OverviewPage({ user }: OverviewPageProps) {
  const [servers, setServers] = useState<VpsServer[]>([]);
  const [apps, setApps] = useState<Application[]>([]);
  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [testingServerId, setTestingServerId] = useState<string | null>(null);
  const [expandedDepId, setExpandedDepId] = useState<string | null>(null);

  const loadOverview = useCallback(
    () =>
      Promise.all([
        platformService.listServers(),
        platformService.listApps(),
        platformService.listDeployments(),
      ])
        .then(([srvList, appList, depList]) => {
          setServers(srvList);
          setApps(appList);
          setDeployments(depList);
          setError(null);
        })
        .catch((err: unknown) => {
          setError(errorMessage(err, 'Erro ao carregar visão geral.'));
        })
        .finally(() => {
          setLoading(false);
        }),
    [],
  );

  const handleRetry = () => {
    setLoading(true);
    setError(null);
    void loadOverview();
  };

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleQuickSshTest = async (srv: VpsServer) => {
    if (!canTestServer(user.role)) return;
    setTestingServerId(srv.id);
    try {
      const updated = await platformService.testServerConnection(srv.id);
      setServers((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    } catch (err: unknown) {
      setError(errorMessage(err, `Falha ao testar SSH em ${srv.name}.`));
    } finally {
      setTestingServerId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 rounded-xl surface-card animate-pulse" />
          ))}
        </div>
        <div className="h-64 rounded-xl surface-card animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="p-6 rounded-xl border border-red-500/40 bg-red-950/40 text-red-200 text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <span>{error}</span>
        <button
          type="button"
          onClick={handleRetry}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-red-900/60 hover:bg-red-800/70 border border-red-500/40 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <RefreshCw size={13} aria-hidden="true" />
          <span>Tentar novamente</span>
        </button>
      </div>
    );
  }

  const serverSummary = computeServerSummary(servers);
  const allEnvs = apps.flatMap((a) => a.environments.map((env) => ({ app: a, env })));
  const healthyEnvs = allEnvs.filter((x) => x.env.healthStatus === 'healthy').length;
  const unhealthyEnvs = allEnvs.filter((x) => x.env.healthStatus === 'unhealthy');
  const rebootServers = servers.filter((s) => s.rebootRequired);
  const successfulDeploys = deployments.filter(
    (d) => d.status === 'success' || d.status === 'rolled_back',
  ).length;

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white">
            Visão Geral da Infraestrutura
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Estado operacional das VPS Linux, ambientes publicados e histórico recente de entregas.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link
            to="/apps"
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg shadow-[0_8px_24px_-6px_rgba(37,99,235,0.7)] transition-all whitespace-nowrap shrink-0"
          >
            <span>Gerenciar aplicações</span>
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* 4-Column Interactive Operational KPI Cards with Layered Shading */}
      <section
        aria-label="Indicadores operacionais"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <Link to="/servers" className="block p-5 rounded-xl surface-card-interactive group">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Servidores VPS Online</span>
            <ArrowRight
              size={13}
              className="text-slate-600 group-hover:text-blue-400 transition-colors"
              aria-hidden="true"
            />
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="font-display text-3xl font-bold tabular-nums text-white">
              {serverSummary.online}
            </span>
            <span className="text-sm font-mono tabular-nums text-slate-400">
              / {serverSummary.total}
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-400">
            {serverSummary.offline > 0
              ? `${serverSummary.offline} inacessível no último teste`
              : serverSummary.online === serverSummary.total && serverSummary.total > 0
                ? 'Toda a frota respondendo via SSH'
                : serverSummary.total === 0
                  ? 'Nenhuma VPS cadastrada'
                  : 'Há VPS ainda não testadas'}
          </div>
        </Link>

        <Link to="/apps" className="block p-5 rounded-xl surface-card-interactive group">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Aplicações Cadastradas</span>
            <ArrowRight
              size={13}
              className="text-slate-600 group-hover:text-blue-400 transition-colors"
              aria-hidden="true"
            />
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="font-display text-3xl font-bold tabular-nums text-white">
              {apps.length}
            </span>
            <span className="text-sm font-mono tabular-nums text-slate-400">
              {allEnvs.length} ambientes
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-400">
            Serviços cadastrados com imagens no GHCR
          </div>
        </Link>

        <Link to="/apps" className="block p-5 rounded-xl surface-card-interactive group">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Saúde dos Ambientes</span>
            <ArrowRight
              size={13}
              className="text-slate-600 group-hover:text-blue-400 transition-colors"
              aria-hidden="true"
            />
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="font-display text-3xl font-bold tabular-nums text-white">
              {healthyEnvs}
            </span>
            <span className="text-sm font-mono tabular-nums text-slate-400">
              / {allEnvs.length} saudáveis
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-400">
            {unhealthyEnvs.length > 0
              ? `${unhealthyEnvs.length} requer atenção imediata`
              : 'Nenhum ambiente com falha'}
          </div>
        </Link>

        <Link to="/deploys" className="block p-5 rounded-xl surface-card-interactive group">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Deploys Validados</span>
            <ArrowRight
              size={13}
              className="text-slate-600 group-hover:text-blue-400 transition-colors"
              aria-hidden="true"
            />
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="font-display text-3xl font-bold tabular-nums text-white">
              {successfulDeploys}
            </span>
            <span className="text-sm font-mono tabular-nums text-slate-400">
              de {deployments.length}
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-400">
            {serverSummary.securityUpdates} atualizações de segurança pendentes nas VPS
          </div>
        </Link>
      </section>

      {/* Operational Alerts */}
      {(unhealthyEnvs.length > 0 || rebootServers.length > 0) && (
        <section
          aria-label="Alertas operacionais"
          className="rounded-xl border border-amber-500/30 bg-[#14110b] shadow-[0_14px_32px_-12px_rgba(0,0,0,0.85)] divide-y divide-amber-500/20"
        >
          {unhealthyEnvs.map(({ app, env }) => (
            <div
              key={`${app.id}-${env.environment}`}
              className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle
                  size={17}
                  className="text-red-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="text-sm text-slate-200">
                  <span className="font-semibold text-white">{app.name}</span>{' '}
                  <span className="font-mono text-xs text-slate-400">({env.environment})</span>{' '}
                  <span>
                    falhou no health check{' '}
                    <code className="font-mono text-red-300">{env.healthPath}</code> na versão{' '}
                    <code className="font-mono text-slate-300">
                      {env.currentVersion ?? 'nenhuma'}
                    </code>
                    .
                  </span>
                </div>
              </div>
              <Link
                to={`/apps/${app.id}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-200 bg-red-950/70 border border-red-500/40 hover:bg-red-900/70 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                <RotateCcw size={13} aria-hidden="true" />
                <span>Inspecionar e Rollback</span>
              </Link>
            </div>
          ))}

          {rebootServers.map((srv) => (
            <div
              key={srv.id}
              className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3">
                <Server size={17} className="text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="text-sm text-slate-200">
                  <span className="font-semibold text-white">{srv.name}</span>{' '}
                  <span className="font-mono text-xs text-slate-400">({srv.host})</span> possui{' '}
                  <span className="font-mono tabular-nums font-medium text-amber-300">
                    {srv.securityUpdates ?? 0}
                  </span>{' '}
                  atualizações de segurança e sinalização de reinicialização pendente.
                </div>
              </div>
              <Link
                to="/servers"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-blue-950/80 hover:border-blue-500/40 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                <span>Ver servidor</span>
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          ))}
        </section>
      )}

      {/* Main 2-Column Split: Fleet Telemetry & Recent Deploys */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Fleet Telemetry with Inline SSH Quick Test */}
        <section className="xl:col-span-7 rounded-xl surface-card overflow-hidden">
          <div className="px-5 py-4 border-b border-blue-950/75 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Frota de Servidores VPS
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Telemetria coletada via SSH sem agente externo
              </p>
            </div>
            <Link
              to="/servers"
              className="text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap"
            >
              Ver todos
            </Link>
          </div>

          <div className="divide-y divide-blue-950/60">
            {servers.map((srv) => (
              <div key={srv.id} className="p-5 space-y-3 hover:bg-blue-950/20 transition-colors">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-mono text-sm font-semibold text-white">{srv.name}</span>
                      <span className="text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono text-xs text-slate-400">
                        {srv.sshUser}@{srv.host}:{srv.sshPort}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-400">
                      {srv.os ?? 'Sistema não identificado'} · Docker {srv.dockerVersion ?? '—'} ·
                      Uptime{' '}
                      <span className="font-mono tabular-nums text-slate-300">
                        {srv.uptime ?? '—'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <StatusIndicator
                      status={testingServerId === srv.id ? 'checking' : getServerIndicator(srv)}
                      compact
                    />
                    {canTestServer(user.role) && (
                      <button
                        type="button"
                        disabled={testingServerId === srv.id}
                        onClick={() => handleQuickSshTest(srv)}
                        aria-label={`Testar SSH rápido em ${srv.name}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-300 bg-blue-950/60 hover:bg-blue-900/70 border border-blue-800/60 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap"
                      >
                        <RefreshCw
                          size={11}
                          className={testingServerId === srv.id ? 'animate-spin' : ''}
                          aria-hidden="true"
                        />
                        <span>Testar</span>
                      </button>
                    )}
                  </div>
                </div>

                <ServerMetricsBar server={srv} compact />
              </div>
            ))}
          </div>
        </section>

        {/* Recent Deployments with Inline Expandable Log Preview */}
        <section className="xl:col-span-5 rounded-xl surface-card overflow-hidden">
          <div className="px-5 py-4 border-b border-blue-950/75 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">Deploys Recentes</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Clique para expandir os logs ou abrir a aplicação
              </p>
            </div>
            <Link
              to="/deploys"
              className="text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap"
            >
              Histórico completo
            </Link>
          </div>

          <div className="divide-y divide-blue-950/60">
            {deployments.slice(0, 5).map((dep) => {
              const isExpanded = expandedDepId === dep.id;
              return (
                <div key={dep.id} className="px-5 py-4 hover:bg-blue-950/20 transition-colors">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setExpandedDepId(isExpanded ? null : dep.id)}
                      className="text-left min-w-0 flex-1"
                      aria-expanded={isExpanded}
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-white truncate">
                          {dep.appName}
                        </span>
                        <span className="font-mono text-xs text-blue-400">/ {dep.environment}</span>
                        {isExpanded ? (
                          <ChevronUp
                            size={14}
                            className="text-slate-400 shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <ChevronDown
                            size={14}
                            className="text-slate-500 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-300 truncate">
                        {dep.commitMessage}
                      </div>
                    </button>
                    <StatusIndicator status={dep.status} compact />
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-400 font-mono tabular-nums flex-wrap">
                    <span>
                      {dep.versionTag} · {dep.commitSha} · {formatDateTime(dep.startedAt)}
                    </span>
                    <Link
                      to={`/apps/${dep.appId}`}
                      className="text-[11px] font-sans font-medium text-blue-400 hover:text-blue-300"
                    >
                      Abrir app →
                    </Link>
                  </div>

                  {isExpanded && (
                    <div className="mt-3">
                      <TerminalLogViewer
                        title={`${dep.appName}-${dep.environment}`}
                        subtitle={dep.versionTag}
                        logs={dep.logs}
                        maxHeightClass="max-h-48"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
