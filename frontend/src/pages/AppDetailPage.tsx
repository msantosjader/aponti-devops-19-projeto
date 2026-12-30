import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  GitBranch,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CiOverrideModal } from '../components/CiOverrideModal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EnvVarsSection } from '../components/EnvVarsSection';
import { EnvironmentFormModal } from '../components/EnvironmentFormModal';
import { FeedbackBanner, type Feedback } from '../components/FeedbackBanner';
import { Field, FormModal, inputClass } from '../components/Modal';
import { NextCommitStatus } from '../components/NextCommitStatus';
import { ServerMetricsBar } from '../components/ServerMetricsBar';
import { StatusIndicator } from '../components/StatusIndicator';
import { TerminalLogViewer } from '../components/TerminalLogViewer';
import { useCiCheck } from '../hooks/useCiCheck';
import { usePolling } from '../hooks/usePolling';
import { errorMessage } from '../services/apiClient';
import { platformService } from '../services/platformService';
import type {
  Application,
  AuthUser,
  Deployment,
  EnvironmentName,
  VpsServer,
} from '../types/domain';
import { getDomainNotice } from '../utils/domainStatus';
import { getServerIndicator } from '../utils/filters';
import { formatDateTime, formatDuration } from '../utils/format';
import {
  canCreateApp,
  canEditEnvVars,
  canRollback,
  canTriggerDeploy,
  getPermissionRestrictionMessage,
} from '../utils/rbac';

interface AppDetailPageProps {
  user: AuthUser;
}

const ALL_ENVS: EnvironmentName[] = ['dev', 'staging', 'prod'];

const FORCE_LABEL =
  'Excluir mesmo sem acesso à VPS. O container pode continuar rodando nela até ser removido à mão.';

function describeResult(deployment: Deployment): Feedback {
  const version = `${deployment.versionTag} (${deployment.commitSha})`;
  if (deployment.status === 'failed') {
    return { type: 'error', text: `A versão ${version} falhou. Veja o motivo nos logs.` };
  }
  const action = deployment.status === 'rolled_back' ? 'Rollback para' : 'Deploy de';
  return { type: 'success', text: `${action} ${version} concluído em ${deployment.environment}.` };
}

interface IconButtonProps {
  label: string;
  danger?: boolean;
  onClick: () => void;
  children: ReactNode;
}

function IconButton({ label, danger = false, onClick, children }: IconButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`p-1.5 rounded-md hover:bg-slate-800/80 ${
        danger ? 'text-red-400 hover:text-red-300' : 'text-slate-400 hover:text-white'
      }`}
    >
      {children}
    </button>
  );
}

type Dialog = 'ci-override' | 'add-env' | 'edit-env' | 'delete-env' | 'edit-app' | 'delete-app';

export function AppDetailPage({ user }: AppDetailPageProps) {
  const { appId = '' } = useParams<{ appId: string }>();
  // A chave recomeça a tela do zero ao trocar de aplicação.
  return <AppDetail key={appId} appId={appId} user={user} />;
}

function AppDetail({ appId, user }: { appId: string; user: AuthUser }) {
  const navigate = useNavigate();
  const [app, setApp] = useState<Application | null>(null);
  const [servers, setServers] = useState<VpsServer[]>([]);
  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [preferredEnv, setPreferredEnv] = useState<EnvironmentName>('prod');
  // Vazio quer dizer "a VPS atual do ambiente".
  const [chosenServerId, setChosenServerId] = useState('');
  const [activeLogDepId, setActiveLogDepId] = useState<string | null>(null);
  const [logMode, setLogMode] = useState<'deploy' | 'container'>('deploy');
  const [containerLogs, setContainerLogs] = useState<string[]>([]);
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);

  const load = useCallback(
    () =>
      Promise.all([
        platformService.getApp(appId),
        platformService.listServers(),
        platformService.listDeployments(appId),
      ])
        .then(([appData, serverList, deploymentList]) => {
          setApp(appData);
          setServers(serverList);
          setDeployments(deploymentList);
        })
        .catch((err: unknown) => setLoadError(errorMessage(err, 'Erro ao carregar a aplicação.')))
        .finally(() => setLoading(false)),
    [appId],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const runningDeployments = deployments.filter((d) => d.status === 'running');
  usePolling(async () => {
    const fresh = await Promise.all(
      runningDeployments.map((d) => platformService.getDeployment(d.id)),
    );
    const finished = fresh.find((d) => d.status !== 'running');
    // Lê a aplicação antes de mostrar o fim, para a versão ativa mudar junto.
    if (finished) setApp(await platformService.getApp(appId));
    setDeployments((prev) => prev.map((d) => fresh.find((f) => f.id === d.id) ?? d));
    if (finished) setFeedback(describeResult(finished));
  }, runningDeployments.length > 0);

  const currentEnv =
    app?.environments.find((e) => e.environment === preferredEnv) ?? app?.environments[0];
  const {
    ci,
    error: ciError,
    loading: ciLoading,
    refresh: refreshCi,
  } = useCiCheck(appId, currentEnv?.environment, currentEnv?.branch);

  const closeDialog = () => setDialog(null);

  const handleSelectEnv = (environment: EnvironmentName) => {
    setPreferredEnv(environment);
    setChosenServerId('');
    setActiveLogDepId(null);
    setLogMode('deploy');
    setFeedback(null);
  };

  const handleEnvironmentSaved = (updated: Application, environment: EnvironmentName) => {
    setApp(updated);
    handleSelectEnv(environment);
    closeDialog();
    setFeedback({ type: 'success', text: `Ambiente ${environment} salvo.` });
  };

  const showStarted = (started: Deployment) => {
    setFeedback(null);
    setLogMode('deploy');
    setDeployments((prev) => [started, ...prev]);
    setActiveLogDepId(started.id);
  };

  const startAction = async (start: () => Promise<Deployment>, failure: string) => {
    setFeedback(null);
    setBusyAction(true);
    try {
      showStarted(await start());
    } catch (err: unknown) {
      setFeedback({ type: 'error', text: errorMessage(err, failure) });
      // O CI pode ter mudado desde a última consulta.
      refreshCi();
    } finally {
      setBusyAction(false);
    }
  };

  const showContainerLogs = async (deploymentId: string) => {
    setLogMode('container');
    setContainerLogs(['Lendo os logs na VPS...']);
    try {
      setContainerLogs(await platformService.getContainerLogs(deploymentId));
    } catch (err: unknown) {
      setContainerLogs([errorMessage(err, 'Não foi possível ler os logs do container.')]);
    }
  };

  const handleCopyDomain = async (domain: string) => {
    try {
      await navigator.clipboard.writeText(`https://${domain}`);
      setCopiedDomain(true);
      window.setTimeout(() => setCopiedDomain(false), 1600);
    } catch {
      // Sem permissão para a área de transferência; o endereço continua visível.
    }
  };

  if (loading) {
    return <div className="h-72 rounded-xl surface-card animate-pulse" />;
  }

  if (!app) {
    return (
      <div className="p-8 rounded-xl surface-card space-y-3">
        <p role="alert" className="text-sm font-semibold text-white">
          {loadError}
        </p>
        <Link to="/apps" className="text-sm font-medium text-blue-400 hover:underline">
          Voltar para lista de aplicações
        </Link>
      </div>
    );
  }

  const selectedEnv = currentEnv?.environment ?? preferredEnv;
  const domainNotice = currentEnv ? getDomainNotice(currentEnv) : null;
  const targetServerId = chosenServerId || currentEnv?.serverId || '';
  const selectedServer = servers.find((s) => s.id === targetServerId);
  const envDeployments = deployments.filter((d) => d.environment === selectedEnv);
  const inspectedDep = envDeployments.find((d) => d.id === activeLogDepId) ?? envDeployments[0];
  const isDeploying = envDeployments.some((d) => d.status === 'running');
  // O container no ar é o do último deploy que deu certo.
  const activeDep = envDeployments.find(
    (d) => d.status === 'success' || d.status === 'rolled_back',
  );
  const deployRestriction = getPermissionRestrictionMessage(
    user.role,
    selectedEnv,
    'disparar deploy ou rollback',
  );
  const canDeployThisEnv = canTriggerDeploy(user.role, selectedEnv);
  const missingEnvs = ALL_ENVS.filter(
    (name) =>
      canTriggerDeploy(user.role, name) && !app.environments.some((e) => e.environment === name),
  );
  const canDeleteApp =
    canCreateApp(user.role) &&
    app.environments.every((e) => canTriggerDeploy(user.role, e.environment));

  const displayedLogs = logMode === 'container' ? containerLogs : (inspectedDep?.logs ?? []);

  return (
    <div className="space-y-6">
      {/* Top Back Link + App Title */}
      <div className="space-y-3">
        <Link
          to="/apps"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-blue-300 transition-colors"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span>Todas as aplicações</span>
        </Link>

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-1">
              <h1 className="mr-2 font-mono text-2xl font-bold tracking-tight text-white">
                {app.name}
              </h1>
              {canCreateApp(user.role) && (
                <IconButton label={`Editar ${app.name}`} onClick={() => setDialog('edit-app')}>
                  <Pencil size={14} aria-hidden="true" />
                </IconButton>
              )}
              {canDeleteApp && (
                <IconButton
                  danger
                  label={`Excluir ${app.name}`}
                  onClick={() => setDialog('delete-app')}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </IconButton>
              )}
            </div>
            <div className="mt-1 flex items-center gap-2 text-xs text-slate-400 flex-wrap">
              <span className="text-blue-300/90">{app.stack}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono inline-flex items-center gap-1">
                <GitBranch size={12} className="text-blue-400" aria-hidden="true" />
                {app.repoFullName}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-500">{app.ghcrImage}</span>
            </div>
          </div>

          {/* Environment Tabs + Add Env */}
          <div className="flex items-center gap-2 self-start md:self-auto flex-wrap">
            <div
              className="inline-flex p-1 bg-[#090f1f] border border-blue-950/80 rounded-lg gap-1"
              role="tablist"
              aria-label="Ambientes da aplicação"
            >
              {app.environments.map((env) => (
                <button
                  key={env.environment}
                  type="button"
                  role="tab"
                  aria-selected={selectedEnv === env.environment}
                  onClick={() => handleSelectEnv(env.environment)}
                  className={`px-3.5 py-1.5 text-xs font-mono font-semibold uppercase rounded-md transition-colors whitespace-nowrap ${
                    selectedEnv === env.environment
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {env.environment}
                </button>
              ))}
            </div>

            {missingEnvs.length > 0 && (
              <button
                type="button"
                onClick={() => setDialog('add-env')}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-300 bg-[#0d172b] border border-blue-800/60 hover:bg-blue-950/70 rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus size={13} aria-hidden="true" />
                <span>Ambiente</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* RBAC Restriction Banner */}
      {deployRestriction && (
        <div
          role="note"
          className="px-4 py-3 rounded-xl border border-amber-500/35 bg-amber-950/35 text-xs text-amber-200 flex items-center gap-2.5"
        >
          <ShieldAlert size={16} className="text-amber-400 shrink-0" aria-hidden="true" />
          <span>{deployRestriction}</span>
        </div>
      )}

      <FeedbackBanner feedback={feedback} />

      {/* Environment Summary + Deploy Trigger */}
      {currentEnv && (
        <section className="rounded-xl surface-card p-5 sm:p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-3 flex-wrap">
                <h2 className="font-display text-base font-semibold text-white">
                  Ambiente <span className="font-mono uppercase">{currentEnv.environment}</span>
                </h2>
                <StatusIndicator status={currentEnv.healthStatus} compact />
                {canDeployThisEnv && (
                  <span className="inline-flex">
                    <IconButton
                      label={`Editar ambiente ${selectedEnv}`}
                      onClick={() => setDialog('edit-env')}
                    >
                      <Pencil size={13} aria-hidden="true" />
                    </IconButton>
                    <IconButton
                      danger
                      label={`Excluir ambiente ${selectedEnv}`}
                      onClick={() => setDialog('delete-env')}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </IconButton>
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-300 font-mono flex items-center gap-x-3 gap-y-1 flex-wrap">
                <button
                  type="button"
                  onClick={() => handleCopyDomain(currentEnv.domain)}
                  className="inline-flex items-center gap-1 text-blue-300 hover:text-blue-200 transition-colors"
                  aria-label="Copiar URL do ambiente"
                >
                  <span>https://{currentEnv.domain}</span>
                  {copiedDomain ? (
                    <Check size={12} className="text-emerald-400" />
                  ) : (
                    <Copy size={11} />
                  )}
                </button>
                {currentEnv.publishedDomain && (
                  <a
                    href={`https://${currentEnv.publishedDomain}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-300 hover:text-blue-200 transition-colors"
                  >
                    Abrir
                    <ExternalLink size={11} aria-hidden="true" />
                  </a>
                )}
                <span className="text-slate-400">porta {currentEnv.port}</span>
                <span className="text-slate-400">health {currentEnv.healthPath}</span>
                <span className="text-slate-400">branch {currentEnv.branch}</span>
              </div>
              <div className="text-xs text-slate-400">
                Versão ativa:{' '}
                <span className="font-mono font-medium text-white">
                  {currentEnv.currentVersion ?? 'nenhuma'}
                </span>{' '}
                · Último deploy:{' '}
                <span className="font-mono text-slate-300">
                  {formatDateTime(currentEnv.lastDeployAt, 'nunca')}
                </span>
              </div>
              {domainNotice && (
                <p
                  className={`text-xs break-words ${
                    domainNotice.type === 'error' ? 'text-red-300' : 'text-slate-400'
                  }`}
                >
                  {domainNotice.text}
                </p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="target-vps-select"
                  className="text-xs font-medium text-slate-400 whitespace-nowrap"
                >
                  VPS de destino:
                </label>
                <select
                  id="target-vps-select"
                  value={targetServerId}
                  disabled={!canDeployThisEnv || isDeploying}
                  onChange={(e) => setChosenServerId(e.target.value)}
                  className="px-3 py-2 text-xs font-mono input-dark rounded-lg disabled:opacity-50"
                >
                  {servers.map((srv) => (
                    <option key={srv.id} value={srv.id}>
                      {srv.name}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={!canDeployThisEnv || busyAction || isDeploying}
                onClick={() => {
                  if (ci?.blocksDeploy) {
                    setDialog('ci-override');
                    return;
                  }
                  void startAction(
                    () => platformService.triggerDeploy(app.id, selectedEnv, targetServerId),
                    'Erro ao disparar deploy.',
                  );
                }}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg shadow-[0_8px_24px_-6px_rgba(37,99,235,0.75)] transition-all whitespace-nowrap shrink-0"
              >
                <Play size={14} aria-hidden="true" />
                <span>{isDeploying ? 'Deploy em execução...' : 'Disparar Deploy'}</span>
              </button>
            </div>
          </div>

          <NextCommitStatus ci={ci} error={ciError} loading={ciLoading} onRefresh={refreshCi} />

          {selectedServer && (
            <div className="pt-4 border-t border-blue-950/70 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>
                  Recursos disponíveis em{' '}
                  <strong className="font-mono text-white">{selectedServer.name}</strong> (
                  {selectedServer.host})
                </span>
                <StatusIndicator status={getServerIndicator(selectedServer)} compact />
              </div>
              <ServerMetricsBar server={selectedServer} compact />
            </div>
          )}
        </section>
      )}

      {!currentEnv && (
        <p className="p-8 rounded-xl surface-card text-center text-sm text-slate-400">
          Esta aplicação não tem ambientes. Adicione um para fazer o primeiro deploy.
        </p>
      )}

      {/* Terminal Logs & History Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Deployment History & 1-Click Rollback */}
        <section className="xl:col-span-6 rounded-xl surface-card overflow-hidden">
          <div className="px-5 py-4 border-b border-blue-950/75">
            <h2 className="font-display text-base font-semibold text-white">
              Histórico & Rollback em 1 Clique
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Selecione uma execução para ver os logs ou reverta para uma versão estável anterior.
            </p>
          </div>

          {envDeployments.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Nenhum deploy registrado neste ambiente ainda.
            </div>
          ) : (
            <div className="divide-y divide-blue-950/60">
              {envDeployments.map((dep) => {
                const isSelected = inspectedDep?.id === dep.id;
                const isCurrentActive =
                  currentEnv?.currentVersion === `${dep.versionTag} (${dep.commitSha})` &&
                  currentEnv.healthStatus === 'healthy';
                const canDoRollback =
                  dep.status === 'success' &&
                  !isCurrentActive &&
                  canRollback(user.role, dep.environment);
                return (
                  <div
                    key={dep.id}
                    className={`px-5 py-3.5 transition-colors ${
                      isSelected ? 'bg-blue-600/15' : 'hover:bg-blue-950/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveLogDepId(dep.id);
                          setLogMode('deploy');
                        }}
                        className="text-left min-w-0 flex-1"
                      >
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-sm font-semibold text-white">
                            {dep.versionTag}
                          </span>
                          <span className="font-mono text-xs text-blue-300/90">
                            {dep.commitSha}
                          </span>
                          <StatusIndicator status={dep.status} compact />
                        </div>
                        <div className="mt-1 text-xs text-slate-300 truncate">
                          {dep.commitMessage}
                        </div>
                        <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-400">
                          {dep.serverName} · {dep.triggeredBy} · {formatDateTime(dep.startedAt)} ·{' '}
                          {formatDuration(dep.durationSeconds)}
                        </div>
                      </button>

                      {dep.status === 'success' && isCurrentActive ? (
                        <span className="text-xs font-medium text-emerald-400 whitespace-nowrap shrink-0">
                          Versão ativa
                        </span>
                      ) : dep.status === 'success' ? (
                        <button
                          type="button"
                          disabled={!canDoRollback || busyAction || isDeploying}
                          onClick={() =>
                            startAction(
                              () => platformService.rollbackDeployment(dep.id),
                              'Erro ao executar rollback.',
                            )
                          }
                          aria-label={`Executar rollback para ${dep.versionTag} (${dep.commitSha})`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#080f1f] border border-blue-900/70 hover:border-blue-500/50 hover:text-white disabled:opacity-45 disabled:cursor-not-allowed rounded-md whitespace-nowrap shrink-0 transition-colors"
                        >
                          <RotateCcw size={12} aria-hidden="true" />
                          <span>Rollback</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Live Terminal Log Viewer with Deploy vs Container Switcher */}
        <section className="xl:col-span-6 space-y-3">
          <TerminalLogViewer
            title={
              logMode === 'container'
                ? `docker logs ${app.name}-${selectedEnv}`
                : inspectedDep
                  ? `${inspectedDep.appName}-${inspectedDep.environment} · ${inspectedDep.versionTag}`
                  : 'Terminal de Deploy'
            }
            subtitle={
              logMode === 'container'
                ? 'saída recente'
                : inspectedDep
                  ? `${inspectedDep.serverName} (${inspectedDep.commitSha})`
                  : undefined
            }
            logs={displayedLogs}
            isRunning={logMode === 'deploy' && inspectedDep?.status === 'running'}
            maxHeightClass="max-h-96"
            headerActions={
              <div
                className="inline-flex p-0.5 bg-[#04070e] border border-blue-950/80 rounded-md"
                role="group"
                aria-label="Fonte dos logs"
              >
                <button
                  type="button"
                  onClick={() => setLogMode('deploy')}
                  className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                    logMode === 'deploy'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Deploy
                </button>
                <button
                  type="button"
                  disabled={!activeDep}
                  onClick={() => activeDep && showContainerLogs(activeDep.id)}
                  className={`disabled:opacity-45 disabled:cursor-not-allowed px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                    logMode === 'container'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Container
                </button>
              </div>
            }
          />
        </section>
      </div>

      {currentEnv && (
        <EnvVarsSection
          key={currentEnv.environment}
          appId={app.id}
          environment={currentEnv.environment}
          canEdit={canEditEnvVars(user.role, currentEnv.environment)}
        />
      )}

      {dialog === 'add-env' && (
        <EnvironmentFormModal
          app={app}
          available={missingEnvs}
          servers={servers}
          onSaved={handleEnvironmentSaved}
          onClose={closeDialog}
        />
      )}
      {dialog === 'edit-env' && currentEnv && (
        <EnvironmentFormModal
          app={app}
          environment={currentEnv}
          available={[]}
          servers={servers}
          onSaved={handleEnvironmentSaved}
          onClose={closeDialog}
        />
      )}
      {dialog === 'edit-app' && (
        <StackFormModal
          app={app}
          onSaved={(updated) => {
            setApp(updated);
            closeDialog();
          }}
          onClose={closeDialog}
        />
      )}
      {dialog === 'ci-override' && ci && (
        <CiOverrideModal
          ci={ci}
          onConfirm={async (reason) => {
            showStarted(
              await platformService.triggerDeploy(app.id, selectedEnv, targetServerId, reason),
            );
            closeDialog();
          }}
          onClose={closeDialog}
        />
      )}
      {dialog === 'delete-env' && currentEnv && (
        <ConfirmDialog
          title={`Excluir ambiente ${currentEnv.environment}`}
          confirmLabel="Excluir ambiente"
          typeToConfirm={currentEnv.environment}
          forceLabel={FORCE_LABEL}
          onConfirm={async (force) => {
            await platformService.deleteEnvironment(app.id, currentEnv.environment, force);
            closeDialog();
            setFeedback({
              type: 'success',
              text: `Ambiente ${currentEnv.environment} excluído.`,
            });
            await load();
          }}
          onClose={closeDialog}
        >
          <p>
            O container deste ambiente sai do ar e as variáveis são apagadas. Esta ação não pode ser
            desfeita.
          </p>
        </ConfirmDialog>
      )}
      {dialog === 'delete-app' && (
        <ConfirmDialog
          title={`Excluir ${app.name}`}
          confirmLabel="Excluir aplicação"
          typeToConfirm={app.name}
          forceLabel={FORCE_LABEL}
          onConfirm={async (force) => {
            await platformService.deleteApp(app.id, force);
            navigate('/apps', { replace: true });
          }}
          onClose={closeDialog}
        >
          <p>
            Todos os ambientes saem do ar, e as variáveis e o histórico de deploys são apagados. O
            repositório no GitHub não é alterado. Esta ação não pode ser desfeita.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}

interface StackFormModalProps {
  app: Application;
  onSaved: (app: Application) => void;
  onClose: () => void;
}

function StackFormModal({ app, onSaved, onClose }: StackFormModalProps) {
  const [stack, setStack] = useState(app.stack);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await platformService.updateApp(app.id, stack.trim()));
    } catch (err: unknown) {
      setError(errorMessage(err, 'Não foi possível salvar a aplicação.'));
      setBusy(false);
    }
  };

  return (
    <FormModal
      title={`Editar ${app.name}`}
      submitLabel="Salvar aplicação"
      busy={busy}
      error={error}
      onSubmit={save}
      onClose={onClose}
      submitDisabled={!stack.trim()}
    >
      <Field
        label="Stack / runtime"
        hint="Nome e repositório não mudam: identificam os containers e as imagens já publicadas."
      >
        <input
          type="text"
          value={stack}
          onChange={(e) => setStack(e.target.value)}
          className={inputClass}
        />
      </Field>
    </FormModal>
  );
}
