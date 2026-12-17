import {
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  Rocket,
  RotateCcw,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ServerResources } from '../components/ServerResources';
import { StatusBadge } from '../components/StatusBadge';
import { platformService } from '../services/platformService';
import type {
  Application,
  Deployment,
  EnvironmentName,
  EnvVarItem,
  VpsServer,
} from '../types/domain';

type DetailTab = 'deploys' | 'envs' | 'logs';

export function AppDetailPage() {
  const { appId = '' } = useParams();
  const [app, setApp] = useState<Application | null>(null);
  const [servers, setServers] = useState<VpsServer[]>([]);
  const [selectedEnv, setSelectedEnv] = useState<EnvironmentName>('prod');
  const [tab, setTab] = useState<DetailTab>('deploys');
  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [envVars, setEnvVars] = useState<EnvVarItem[]>([]);
  const [selectedDepId, setSelectedDepId] = useState<string | null>(null);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [showDeployModal, setShowDeployModal] = useState(false);
  const [targetServerId, setTargetServerId] = useState('');

  const [newKey, setNewKey] = useState('');
  const [newValue, setNewValue] = useState('');
  const [newSecret, setNewSecret] = useState(true);

  const loadAll = useCallback(async () => {
    const [appData, srvList, depList] = await Promise.all([
      platformService.getApp(appId),
      platformService.listServers(),
      platformService.listDeployments(appId),
    ]);
    if (!appData) return;
    setApp(appData);
    setServers(srvList);
    setDeployments(depList);

    const activeEnv = appData.environments.some((e) => e.environment === selectedEnv)
      ? selectedEnv
      : (appData.environments[0]?.environment ?? 'prod');
    setSelectedEnv(activeEnv);

    const vars = await platformService.listEnvVars(appId, activeEnv);
    setEnvVars(vars);
    if (!selectedDepId && depList[0]) {
      setSelectedDepId(depList[0].id);
    }
  }, [appId, selectedEnv, selectedDepId]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      platformService.getApp(appId),
      platformService.listServers(),
      platformService.listDeployments(appId),
    ]).then(([appData, srvList, depList]) => {
      if (!active || !appData) return;
      setApp(appData);
      setServers(srvList);
      setDeployments(depList);

      const activeEnv = appData.environments.some((e) => e.environment === selectedEnv)
        ? selectedEnv
        : (appData.environments[0]?.environment ?? 'prod');
      if (activeEnv !== selectedEnv) {
        setSelectedEnv(activeEnv);
      }
      if (!selectedDepId && depList[0]) {
        setSelectedDepId(depList[0].id);
      }

      void platformService.listEnvVars(appId, activeEnv).then((vars) => {
        if (active) setEnvVars(vars);
      });
    });
    return () => {
      active = false;
    };
  }, [appId, selectedEnv, selectedDepId]);

  const openDeployModal = () => {
    const defaultSrv = currentEnvObj?.serverId ?? servers[0]?.id ?? '';
    setTargetServerId(defaultSrv);
    setShowDeployModal(true);
  };

  const handleConfirmDeploy = async () => {
    if (!app || !targetServerId) return;
    setBusy(true);
    const created = await platformService.triggerDeploy(app.id, selectedEnv, targetServerId);
    setSelectedDepId(created.id);
    setShowDeployModal(false);
    setTab('logs');
    await loadAll();
    setBusy(false);
  };

  const handleRollback = async (deploymentId: string) => {
    setBusy(true);
    const created = await platformService.rollbackDeployment(deploymentId);
    if (created) {
      setSelectedDepId(created.id);
      setTab('logs');
    }
    await loadAll();
    setBusy(false);
  };

  const handleAddEnvVar = async (e: FormEvent) => {
    e.preventDefault();
    if (!app || !newKey.trim() || !newValue.trim()) return;
    await platformService.saveEnvVar({
      appId: app.id,
      environment: selectedEnv,
      key: newKey.trim(),
      value: newValue.trim(),
      isSecret: newSecret,
    });
    setNewKey('');
    setNewValue('');
    await loadAll();
  };

  const handleDeleteEnvVar = async (envId: string) => {
    await platformService.deleteEnvVar(envId);
    await loadAll();
  };

  if (!app) {
    return (
      <div className="card">
        <p>Aplicação não encontrada.</p>
        <Link to="/apps" className="btn btn-secondary btn-sm" style={{ marginTop: '0.75rem' }}>
          Voltar para Aplicações
        </Link>
      </div>
    );
  }

  const currentEnvObj = app.environments.find((e) => e.environment === selectedEnv);
  const currentServer = servers.find((s) => s.id === currentEnvObj?.serverId);
  const envDeployments = deployments.filter((d) => d.environment === selectedEnv);
  const activeLogDeployment =
    deployments.find((d) => d.id === selectedDepId) ?? envDeployments[0] ?? deployments[0];

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <Link to="/apps" className="btn btn-secondary btn-sm">
          <ArrowLeft size={14} /> Aplicações
        </Link>
      </div>

      <div className="page-header">
        <div>
          <h1 className="page-title">{app.name}</h1>
          <p className="page-desc mono">
            {app.repoFullName} • {app.ghcrImage}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <select
            className="select mono"
            style={{ width: 140 }}
            value={selectedEnv}
            onChange={(e) => setSelectedEnv(e.target.value as EnvironmentName)}
          >
            {app.environments.map((env) => (
              <option key={env.environment} value={env.environment}>
                env: {env.environment}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn btn-primary"
            onClick={openDeployModal}
            disabled={busy}
          >
            <Rocket size={15} />
            {busy ? 'Executando...' : 'Deploy Agora'}
          </button>
        </div>
      </div>

      {currentEnvObj && (
        <div
          className="card"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '1rem',
          }}
        >
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>VPS Destino</div>
            <div className="mono" style={{ fontWeight: 600, marginTop: '0.2rem' }}>
              {currentServer?.name ?? currentEnvObj.serverId} ({currentServer?.host})
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Domínio / Porta</div>
            <div className="mono" style={{ fontWeight: 600, marginTop: '0.2rem' }}>
              {currentEnvObj.domain}:{currentEnvObj.port}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Versão Atual</div>
            <div className="mono" style={{ fontWeight: 600, marginTop: '0.2rem' }}>
              {currentEnvObj.currentVersion}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Health Check</div>
            <div style={{ marginTop: '0.25rem' }}>
              <StatusBadge status={currentEnvObj.healthStatus} />
            </div>
          </div>
        </div>
      )}

      <div className="tabs">
        <button
          type="button"
          className={`tab-btn ${tab === 'deploys' ? 'active' : ''}`}
          onClick={() => setTab('deploys')}
        >
          <RotateCcw size={15} />
          Deploys &amp; Rollback ({envDeployments.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'envs' ? 'active' : ''}`}
          onClick={() => setTab('envs')}
        >
          <KeyRound size={15} />
          Variáveis de Ambiente ({envVars.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'logs' ? 'active' : ''}`}
          onClick={() => setTab('logs')}
        >
          <Terminal size={15} />
          Logs de Deploy
        </button>
      </div>

      {tab === 'deploys' && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Versão / Commit</th>
                <th>Mensagem</th>
                <th>Status</th>
                <th>Health</th>
                <th>Autor</th>
                <th>Duração</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {envDeployments.map((dep, index) => (
                <tr key={dep.id}>
                  <td className="mono">
                    <strong>{dep.versionTag}</strong>{' '}
                    <span style={{ color: 'var(--text-muted)' }}>({dep.commitSha})</span>
                  </td>
                  <td style={{ color: 'var(--text-secondary)' }}>{dep.commitMessage}</td>
                  <td>
                    <StatusBadge status={dep.status} />
                  </td>
                  <td>
                    <StatusBadge status={dep.healthStatus} />
                  </td>
                  <td className="mono">{dep.triggeredBy}</td>
                  <td className="mono" style={{ color: 'var(--text-muted)' }}>
                    {dep.startedAt} ({dep.durationSeconds}s)
                  </td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'inline-flex', gap: '0.45rem' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setSelectedDepId(dep.id);
                          setTab('logs');
                        }}
                      >
                        Logs
                      </button>
                      {index > 0 && dep.status === 'success' && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => void handleRollback(dep.id)}
                          disabled={busy}
                        >
                          <RotateCcw size={13} />
                          Rollback
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {envDeployments.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    Nenhum deploy registrado neste ambiente ainda. Clique em &quot;Deploy Agora&quot;.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'envs' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <form
            className="card"
            onSubmit={(e) => void handleAddEnvVar(e)}
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1.5fr auto auto',
              gap: '0.75rem',
              alignItems: 'end',
            }}
          >
            <div className="field">
              <label>Chave</label>
              <input
                className="input mono"
                placeholder="EX: DATABASE_URL"
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>Valor</label>
              <input
                className="input mono"
                type={newSecret ? 'password' : 'text'}
                placeholder="Valor da variável"
                value={newValue}
                onChange={(e) => setNewValue(e.target.value)}
                required
              />
            </div>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                fontSize: '0.82rem',
                color: 'var(--text-secondary)',
                paddingBottom: '0.55rem',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={newSecret}
                onChange={(e) => setNewSecret(e.target.checked)}
              />
              Secreta
            </label>
            <button type="submit" className="btn btn-primary">
              <Plus size={15} />
              Adicionar
            </button>
          </form>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Chave</th>
                  <th>Valor ({selectedEnv})</th>
                  <th>Atualizado</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {envVars.map((item) => {
                  const isVisible = !item.isSecret || revealedIds[item.id];
                  return (
                    <tr key={item.id}>
                      <td className="mono">
                        <strong>{item.key}</strong>
                      </td>
                      <td className="mono" style={{ color: 'var(--text-secondary)' }}>
                        {isVisible ? item.value : '••••••••••••••••••••••••'}
                      </td>
                      <td style={{ color: 'var(--text-muted)' }}>{item.updatedAt}</td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '0.4rem' }}>
                          {item.isSecret && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() =>
                                setRevealedIds((prev) => ({
                                  ...prev,
                                  [item.id]: !prev[item.id],
                                }))
                              }
                            >
                              {revealedIds[item.id] ? <EyeOff size={13} /> : <Eye size={13} />}
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-danger-outline btn-sm"
                            onClick={() => void handleDeleteEnvVar(item.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {envVars.length === 0 && (
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                      Nenhuma variável cadastrada para {selectedEnv}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'logs' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Saída do deploy:{' '}
              <strong className="mono">
                {activeLogDeployment
                  ? `${activeLogDeployment.versionTag} (${activeLogDeployment.commitSha})`
                  : 'nenhum selecionado'}
              </strong>
            </span>
            {activeLogDeployment && <StatusBadge status={activeLogDeployment.status} />}
          </div>

          <div className="terminal">
            {(activeLogDeployment?.logs ?? ['Nenhum log disponível.']).map((line, i) => {
              const cls = line.includes('ERRO')
                ? 'terminal-line-err'
                : line.includes('sucesso') || line.includes('200 OK')
                  ? 'terminal-line-ok'
                  : '';
              return (
                <div key={`${i}-${line}`} className={cls}>
                  {line}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showDeployModal && (
        <div className="modal-backdrop">
          <div className="modal" style={{ maxWidth: 640 }}>
            <div className="modal-header">
              <div>
                <h2 style={{ fontSize: '1.05rem', fontWeight: 700 }}>
                  Confirmar Deploy — {app.name} ({selectedEnv})
                </h2>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  Escolha a VPS de destino considerando CPU, RAM e armazenamento disponível.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowDeployModal(false)}
              >
                <X size={15} />
              </button>
            </div>

            <div style={{ display: 'grid', gap: '0.75rem', maxHeight: '55vh', overflowY: 'auto' }}>
              {servers.map((srv) => {
                const selected = targetServerId === srv.id;
                const isOffline = srv.status === 'offline';
                return (
                  <div
                    key={srv.id}
                    onClick={() => {
                      if (!isOffline) setTargetServerId(srv.id);
                    }}
                    style={{
                      border: `1px solid ${selected ? 'var(--accent-cyan)' : 'var(--border-subtle)'}`,
                      background: selected ? 'var(--accent-cyan-dim)' : 'var(--bg-canvas)',
                      borderRadius: 'var(--radius-md)',
                      padding: '0.9rem',
                      cursor: isOffline ? 'not-allowed' : 'pointer',
                      opacity: isOffline ? 0.55 : 1,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.7rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <strong>{srv.name}</strong>{' '}
                        <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                          ({srv.host})
                        </span>
                      </div>
                      <StatusBadge status={srv.status} />
                    </div>
                    <ServerResources server={srv} />
                  </div>
                );
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowDeployModal(false)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleConfirmDeploy()}
                disabled={busy || !targetServerId}
              >
                <Rocket size={15} />
                {busy ? 'Disparando...' : 'Confirmar e Disparar Deploy'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
