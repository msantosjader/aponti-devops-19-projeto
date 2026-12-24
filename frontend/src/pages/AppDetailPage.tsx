import {
  ArrowLeft,
  Check,
  Copy,
  GitBranch,
  KeyRound,
  Lock,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ServerMetricsBar } from '../components/ServerMetricsBar';
import { StatusIndicator } from '../components/StatusIndicator';
import { TerminalLogViewer } from '../components/TerminalLogViewer';
import { useDeployPolling } from '../hooks/useDeployPolling';
import { platformService } from '../services/platformService';
import type {
  Application,
  AuthUser,
  Deployment,
  EnvVarItem,
  EnvironmentName,
  VpsServer,
} from '../types/domain';
import { validateEnvVarInput } from '../utils/filters';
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

export function AppDetailPage({ user }: AppDetailPageProps) {
  const { appId } = useParams<{ appId: string }>();
  const [app, setApp] = useState<Application | null>(null);
  const [servers, setServers] = useState<VpsServer[]>([]);
  const [selectedEnv, setSelectedEnv] = useState<EnvironmentName>('prod');
  const [targetServerId, setTargetServerId] = useState<string>('');
  const [envVars, setEnvVars] = useState<EnvVarItem[]>([]);
  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [activeLogDepId, setActiveLogDepId] = useState<string | null>(null);
  const [logMode, setLogMode] = useState<'deploy' | 'container'>('deploy');
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Env var form
  const [envKey, setEnvKey] = useState('');
  const [envValue, setEnvValue] = useState('');
  const [envSecret, setEnvSecret] = useState(true);
  const [envError, setEnvError] = useState<string | null>(null);

  // Add environment modal
  const [addEnvOpen, setAddEnvOpen] = useState(false);
  const [newEnvName, setNewEnvName] = useState<EnvironmentName>('staging');
  const [newEnvBranch, setNewEnvBranch] = useState('staging');
  const [newEnvDomain, setNewEnvDomain] = useState('');
  const [newEnvPort, setNewEnvPort] = useState('3000');
  const [newEnvServerId, setNewEnvServerId] = useState('');
  const [newEnvError, setNewEnvError] = useState<string | null>(null);

  const loadData = useCallback(
    async (envOverride?: EnvironmentName) => {
      if (!appId) return;
      try {
        const [appData, srvList, depList] = await Promise.all([
          platformService.getApp(appId),
          platformService.listServers(),
          platformService.listDeployments(appId),
        ]);

        if (!appData) {
          setApp(null);
          return;
        }
        setApp(appData);
        setServers(srvList);
        setDeployments(depList);

        const resolvedEnv =
          envOverride ??
          (appData.environments.some((e) => e.environment === selectedEnv)
            ? selectedEnv
            : appData.environments[0]?.environment ?? 'prod');
        setSelectedEnv(resolvedEnv);

        const envObj = appData.environments.find((e) => e.environment === resolvedEnv);
        if (envObj) {
          setTargetServerId((prev) => prev || envObj.serverId);
        }

        const vars = await platformService.listEnvVars(appId, resolvedEnv);
        setEnvVars(vars);

        const envDeps = depList.filter((d) => d.environment === resolvedEnv);
        setActiveLogDepId((prev) => {
          if (prev && envDeps.some((d) => d.id === prev)) return prev;
          return envDeps[0]?.id ?? null;
        });
      } finally {
        setLoading(false);
      }
    },
    [appId, selectedEnv],
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSelectEnv = async (env: EnvironmentName) => {
    setSelectedEnv(env);
    setFeedback(null);
    setEnvError(null);
    const envObj = app?.environments.find((e) => e.environment === env);
    if (envObj) setTargetServerId(envObj.serverId);
    if (appId) {
      const vars = await platformService.listEnvVars(appId, env);
      setEnvVars(vars);
      const envDeps = deployments.filter((d) => d.environment === env);
      setActiveLogDepId(envDeps[0]?.id ?? null);
    }
  };

  // TASK-11: Poll active running deployment via custom hook
  const runningDep = deployments.find((d) => d.status === 'running');
  const handlePollUpdate = useCallback((fresh: Deployment) => {
    setDeployments((prev) => prev.map((d) => (d.id === fresh.id ? fresh : d)));
  }, []);
  const handlePollComplete = useCallback(
    (fresh: Deployment, refreshedApp: Application | null) => {
      if (refreshedApp) setApp(refreshedApp);
      setFeedback({
        type: fresh.status === 'success' ? 'success' : 'error',
        text:
          fresh.status === 'success'
            ? `Deploy ${fresh.versionTag} (${fresh.commitSha}) concluído com HTTP 200 OK.`
            : `Deploy ${fresh.versionTag} falhou na validação de saúde.`,
      });
    },
    [],
  );

  useDeployPolling({
    runningDeploymentId: runningDep?.id ?? null,
    appId,
    onUpdate: handlePollUpdate,
    onComplete: handlePollComplete,
  });

  const handleDeploy = async () => {
    if (!app || !canTriggerDeploy(user.role, selectedEnv)) return;
    setFeedback(null);
    setLogMode('deploy');
    setBusyAction(true);
    try {
      const dep = await platformService.triggerDeploy(app.id, selectedEnv, targetServerId);
      setDeployments((prev) => [dep, ...prev]);
      setActiveLogDepId(dep.id);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao disparar deploy.',
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleRollback = async (dep: Deployment) => {
    if (!canRollback(user.role, dep.environment)) return;
    setFeedback(null);
    setLogMode('deploy');
    setBusyAction(true);
    try {
      const rolled = await platformService.rollbackDeployment(dep.id);
      setDeployments((prev) => [rolled, ...prev]);
      setActiveLogDepId(rolled.id);
      const refreshedApp = await platformService.getApp(dep.appId);
      if (refreshedApp) setApp(refreshedApp);
      setFeedback({
        type: 'success',
        text: `Rollback para ${dep.versionTag} (${dep.commitSha}) concluído e validado com HTTP 200 OK.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao executar rollback.',
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveEnvVar = async (e: FormEvent) => {
    e.preventDefault();
    if (!app || !canEditEnvVars(user.role, selectedEnv)) return;
    const validationErr = validateEnvVarInput(
      envKey,
      envValue,
      envVars.map((v) => v.key),
    );
    if (validationErr) {
      setEnvError(validationErr);
      return;
    }

    setEnvError(null);
    try {
      const saved = await platformService.saveEnvVar({
        appId: app.id,
        environment: selectedEnv,
        key: envKey,
        value: envValue,
        isSecret: envSecret,
      });
      setEnvVars((prev) => [saved, ...prev]);
      setEnvKey('');
      setEnvValue('');
      setFeedback({
        type: 'success',
        text: `Variável ${saved.key} salva em ${selectedEnv} (${
          saved.isSecret ? 'cifrada e mascarada' : 'pública'
        }).`,
      });
    } catch (err: unknown) {
      setEnvError(err instanceof Error ? err.message : 'Erro ao salvar variável.');
    }
  };

  const handleDeleteEnvVar = async (item: EnvVarItem) => {
    if (!app || !canEditEnvVars(user.role, selectedEnv)) return;
    await platformService.deleteEnvVar(app.id, selectedEnv, item.id);
    setEnvVars((prev) => prev.filter((v) => v.id !== item.id));
    setFeedback({ type: 'success', text: `Variável ${item.key} removida de ${selectedEnv}.` });
  };

  const handleCopyDomain = async (domain: string) => {
    try {
      await navigator.clipboard.writeText(`https://${domain}`);
      setCopiedDomain(true);
      window.setTimeout(() => setCopiedDomain(false), 1600);
    } catch {
      // ignore
    }
  };

  const missingEnvs = app
    ? ALL_ENVS.filter((e) => !app.environments.some((x) => x.environment === e))
    : [];

  const openAddEnvModal = () => {
    if (!app || missingEnvs.length === 0) return;
    const next = missingEnvs[0];
    setNewEnvName(next);
    setNewEnvBranch(next === 'prod' ? 'main' : next);
    setNewEnvDomain(`${next}-${app.name}.terabits.com.br`);
    setNewEnvPort(String(app.environments[0]?.port ?? 3000));
    setNewEnvServerId(servers.find((s) => s.status === 'online')?.id ?? servers[0]?.id ?? '');
    setNewEnvError(null);
    setAddEnvOpen(true);
  };

  const handleAddEnvironment = async (e: FormEvent) => {
    e.preventDefault();
    if (!app) return;
    const portNum = Number(newEnvPort);
    if (!newEnvDomain.trim().includes('.')) {
      setNewEnvError('Informe um domínio válido.');
      return;
    }
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      setNewEnvError('Informe uma porta válida (1–65535).');
      return;
    }

    try {
      const updated = await platformService.addEnvironment(app.id, {
        environment: newEnvName,
        serverId: newEnvServerId,
        branch: newEnvBranch,
        domain: newEnvDomain,
        port: portNum,
        healthPath: app.environments[0]?.healthPath ?? '/health',
      });
      setApp(updated);
      setAddEnvOpen(false);
      await handleSelectEnv(newEnvName);
      setFeedback({
        type: 'success',
        text: `Ambiente ${newEnvName.toUpperCase()} adicionado à aplicação ${app.name}.`,
      });
    } catch (err: unknown) {
      setNewEnvError(err instanceof Error ? err.message : 'Erro ao adicionar ambiente.');
    }
  };

  if (loading) {
    return <div className="h-72 rounded-xl surface-card animate-pulse" />;
  }

  if (!app) {
    return (
      <div className="p-8 rounded-xl surface-card space-y-3">
        <p className="text-sm font-semibold text-white">Aplicação não encontrada</p>
        <Link to="/apps" className="text-sm font-medium text-blue-400 hover:underline">
          Voltar para lista de aplicações
        </Link>
      </div>
    );
  }

  const currentEnv = app.environments.find((e) => e.environment === selectedEnv);
  const selectedServer = servers.find((s) => s.id === (targetServerId || currentEnv?.serverId));
  const envDeployments = deployments.filter((d) => d.environment === selectedEnv);
  const inspectedDep =
    envDeployments.find((d) => d.id === activeLogDepId) ?? envDeployments[0] ?? null;
  const deployRestriction = getPermissionRestrictionMessage(
    user.role,
    selectedEnv,
    'disparar deploy ou rollback',
  );
  const canEditThisEnv = canEditEnvVars(user.role, selectedEnv);
  const canDeployThisEnv = canTriggerDeploy(user.role, selectedEnv);

  const displayedLogs =
    logMode === 'container'
      ? platformService.getContainerLogs(app, selectedEnv)
      : inspectedDep?.logs ?? [];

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
            <h1 className="font-mono text-2xl font-bold tracking-tight text-white">{app.name}</h1>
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

            {canCreateApp(user.role) && missingEnvs.length > 0 && (
              <button
                type="button"
                onClick={openAddEnvModal}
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
                <span className="text-slate-400">porta {currentEnv.port}</span>
                <span className="text-slate-400">health {currentEnv.healthPath}</span>
                <span className="text-slate-400">branch {currentEnv.branch}</span>
              </div>
              <div className="text-xs text-slate-400">
                Versão ativa:{' '}
                <span className="font-mono font-medium text-white">
                  {currentEnv.currentVersion}
                </span>{' '}
                · Último deploy:{' '}
                <span className="font-mono text-slate-300">{currentEnv.lastDeployAt}</span>
              </div>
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
                  value={targetServerId || currentEnv.serverId}
                  disabled={!canDeployThisEnv}
                  onChange={(e) => setTargetServerId(e.target.value)}
                  className="px-3 py-2 text-xs font-mono input-dark rounded-lg disabled:opacity-50"
                >
                  {servers.map((srv) => (
                    <option key={srv.id} value={srv.id}>
                      {srv.name} ({srv.status})
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={!canDeployThisEnv || busyAction || Boolean(runningDep)}
                onClick={handleDeploy}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg shadow-[0_8px_24px_-6px_rgba(37,99,235,0.75)] transition-all whitespace-nowrap shrink-0"
              >
                <Play size={14} aria-hidden="true" />
                <span>{runningDep ? 'Deploy em execução...' : 'Disparar Deploy'}</span>
              </button>
            </div>
          </div>

          {selectedServer && (
            <div className="pt-4 border-t border-blue-950/70 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>
                  Recursos disponíveis em{' '}
                  <strong className="font-mono text-white">{selectedServer.name}</strong> (
                  {selectedServer.host})
                </span>
                <StatusIndicator status={selectedServer.status} compact />
              </div>
              <ServerMetricsBar server={selectedServer} compact />
            </div>
          )}
        </section>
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
                          {dep.serverName} · {dep.triggeredBy} · {dep.startedAt} ·{' '}
                          {dep.durationSeconds}s
                        </div>
                      </button>

                      {dep.status === 'success' && isCurrentActive ? (
                        <span className="text-xs font-medium text-emerald-400 whitespace-nowrap shrink-0">
                          Versão ativa
                        </span>
                      ) : dep.status === 'success' ? (
                        <button
                          type="button"
                          disabled={!canDoRollback || busyAction}
                          onClick={() => handleRollback(dep)}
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
                  onClick={() => setLogMode('container')}
                  className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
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

      {/* Environment Variables Section (RF05) */}
      <section className="rounded-xl surface-card overflow-hidden">
        <div className="px-5 py-4 border-b border-blue-950/75 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Variáveis de Ambiente (<span className="font-mono uppercase">{selectedEnv}</span>)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Segredos são cifrados com Fernet em repouso e jamais retornam em texto aberto nas
              listagens.
            </p>
          </div>
          <KeyRound size={16} className="text-blue-400 shrink-0" aria-hidden="true" />
        </div>

        {/* Add Variable Form */}
        {canEditThisEnv && (
          <form
            onSubmit={handleSaveEnvVar}
            className="p-5 bg-[#070d1b] border-b border-blue-950/75 space-y-3"
            noValidate
          >
            {envError && (
              <div role="alert" className="text-xs text-red-400 font-medium">
                {envError}
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-4">
                <label htmlFor="env-key" className="block text-xs font-medium text-slate-300 mb-1">
                  Chave (KEY)
                </label>
                <input
                  id="env-key"
                  type="text"
                  value={envKey}
                  onChange={(e) => setEnvKey(e.target.value.toUpperCase())}
                  placeholder="PIX_WEBHOOK_SECRET"
                  className="w-full px-3 py-2 text-xs font-mono input-dark rounded-lg"
                />
              </div>
              <div className="md:col-span-4">
                <label htmlFor="env-val" className="block text-xs font-medium text-slate-300 mb-1">
                  Valor
                </label>
                <input
                  id="env-val"
                  type={envSecret ? 'password' : 'text'}
                  value={envValue}
                  onChange={(e) => setEnvValue(e.target.value)}
                  placeholder={envSecret ? 'Valor secreto cifrado' : 'production'}
                  className="w-full px-3 py-2 text-xs font-mono input-dark rounded-lg"
                />
              </div>
              <div className="md:col-span-2 flex items-center h-9">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={envSecret}
                    onChange={(e) => setEnvSecret(e.target.checked)}
                    className="rounded border-blue-900 bg-[#060b16] text-blue-600 focus:ring-blue-500"
                  />
                  <span>Segredo</span>
                </label>
              </div>
              <div className="md:col-span-2">
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg shadow-[0_6px_18px_-6px_rgba(37,99,235,0.65)] transition-colors whitespace-nowrap"
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>Adicionar</span>
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Env Vars Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-blue-950/75 text-[11px] font-medium text-slate-400">
                <th className="py-2.5 px-5">Chave</th>
                <th className="py-2.5 px-4">Valor</th>
                <th className="py-2.5 px-4">Proteção</th>
                <th className="py-2.5 px-4">Atualizada em</th>
                <th className="py-2.5 px-5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-blue-950/50 text-xs">
              {envVars.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-5 text-center text-slate-400">
                    Nenhuma variável cadastrada para o ambiente {selectedEnv}.
                  </td>
                </tr>
              ) : (
                envVars.map((item) => (
                  <tr key={item.id} className="hover:bg-blue-950/20">
                    <td className="py-3 px-5 font-mono font-semibold text-white">{item.key}</td>
                    <td className="py-3 px-4 font-mono text-slate-300">
                      {item.isSecret ? '••••••••' : item.value}
                    </td>
                    <td className="py-3 px-4 text-slate-300">
                      {item.isSecret ? (
                        <span className="inline-flex items-center gap-1 text-blue-300 font-medium">
                          <Lock size={12} className="text-blue-400" aria-hidden="true" />
                          Cifrada
                        </span>
                      ) : (
                        <span className="text-slate-400">Pública</span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-400">
                      {item.updatedAt}
                    </td>
                    <td className="py-3 px-5 text-right">
                      {canEditThisEnv ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteEnvVar(item)}
                          aria-label={`Remover variável ${item.key}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-red-400 hover:text-red-300"
                        >
                          <Trash2 size={13} aria-hidden="true" />
                          <span>Remover</span>
                        </button>
                      ) : (
                        <span className="text-slate-500">Somente leitura</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal: Adicionar Ambiente */}
      {addEnvOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-env-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAddEnvOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-xl surface-modal">
            <div className="flex items-center justify-between px-6 py-4 border-b border-blue-950/80">
              <h2 id="add-env-title" className="font-display text-base font-semibold text-white">
                Adicionar Ambiente em {app.name}
              </h2>
              <button
                type="button"
                onClick={() => setAddEnvOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-slate-800/80"
                aria-label="Fechar novo ambiente"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAddEnvironment} className="p-6 space-y-4">
              {newEnvError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-lg border border-red-500/40 bg-red-950/40 text-xs text-red-200"
                >
                  {newEnvError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="new-env-name" className="block text-xs font-medium text-slate-300 mb-1">
                    Ambiente
                  </label>
                  <select
                    id="new-env-name"
                    value={newEnvName}
                    onChange={(e) => setNewEnvName(e.target.value as EnvironmentName)}
                    className="w-full px-3 py-2 text-sm font-mono input-dark rounded-lg"
                  >
                    {missingEnvs.map((e) => (
                      <option key={e} value={e}>
                        {e}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="new-env-branch" className="block text-xs font-medium text-slate-300 mb-1">
                    Branch
                  </label>
                  <input
                    id="new-env-branch"
                    type="text"
                    value={newEnvBranch}
                    onChange={(e) => setNewEnvBranch(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono input-dark rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="new-env-vps" className="block text-xs font-medium text-slate-300 mb-1">
                  VPS de destino
                </label>
                <select
                  id="new-env-vps"
                  value={newEnvServerId}
                  onChange={(e) => setNewEnvServerId(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono input-dark rounded-lg"
                >
                  {servers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.status})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label htmlFor="new-env-domain" className="block text-xs font-medium text-slate-300 mb-1">
                    Domínio
                  </label>
                  <input
                    id="new-env-domain"
                    type="text"
                    value={newEnvDomain}
                    onChange={(e) => setNewEnvDomain(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono input-dark rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="new-env-port" className="block text-xs font-medium text-slate-300 mb-1">
                    Porta
                  </label>
                  <input
                    id="new-env-port"
                    type="number"
                    value={newEnvPort}
                    onChange={(e) => setNewEnvPort(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums input-dark rounded-lg"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-blue-950/75">
                <button
                  type="button"
                  onClick={() => setAddEnvOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg shadow-[0_6px_20px_-6px_rgba(37,99,235,0.65)]"
                >
                  Criar ambiente
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
