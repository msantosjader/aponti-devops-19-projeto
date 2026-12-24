import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Cpu,
  Plus,
  RefreshCw,
  ShieldAlert,
  Terminal,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ServerMetricsBar } from '../components/ServerMetricsBar';
import { StatusIndicator } from '../components/StatusIndicator';
import { TerminalLogViewer } from '../components/TerminalLogViewer';
import { platformService } from '../services/platformService';
import type { AuthUser, ProvisionResponse, VpsServer } from '../types/domain';
import { computeServerSummary, validateServerInput } from '../utils/filters';
import { canCreateServer, canProvisionInfra, canTestServer } from '../utils/rbac';

interface ServersPageProps {
  user: AuthUser;
}

const PROVIDER_LABELS: Record<VpsServer['provider'], string> = {
  vps_propria: 'VPS Própria',
  aws: 'AWS EC2',
  outro: 'Outro provedor',
};

type ServerFilter = 'all' | 'online' | 'offline' | 'alerts';

export function ServersPage({ user }: ServersPageProps) {
  const [servers, setServers] = useState<VpsServer[]>([]);
  const [loading, setLoading] = useState(true);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testingAll, setTestingAll] = useState(false);
  const [statusFilter, setStatusFilter] = useState<ServerFilter>('all');
  const [expandedSshIds, setExpandedSshIds] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Add VPS modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [formName, setFormName] = useState('');
  const [formHost, setFormHost] = useState('');
  const [formPort, setFormPort] = useState('22');
  const [formUser, setFormUser] = useState('deploy');
  const [formProvider, setFormProvider] = useState<VpsServer['provider']>('vps_propria');
  const [formKey, setFormKey] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [savingServer, setSavingServer] = useState(false);

  // Terraform / IaC Provisioning modal (POST /api/v1/provision)
  const [provisionOpen, setProvisionOpen] = useState(false);
  const [provisionProvider, setProvisionProvider] = useState<'vps' | 'aws'>('vps');
  const [provisionPrompt, setProvisionPrompt] = useState(
    'Provisionar VPS Ubuntu 24.04 LTS com Docker Engine, Docker Compose, Nginx reverse proxy, UFW (22, 80, 443) e usuário deploy.',
  );
  const [provisionResult, setProvisionResult] = useState<ProvisionResponse | null>(null);
  const [provisionError, setProvisionError] = useState<string | null>(null);
  const [provisioning, setProvisioning] = useState(false);

  const loadServers = useCallback(
    () =>
      platformService
        .listServers()
        .then(setServers)
        .catch((err: unknown) => {
          setFeedback({
            type: 'error',
            text: err instanceof Error ? err.message : 'Erro ao listar servidores VPS.',
          });
        })
        .finally(() => setLoading(false)),
    [],
  );

  useEffect(() => {
    void loadServers();
  }, [loadServers]);

  const handleTestSsh = async (server: VpsServer) => {
    setTestingId(server.id);
    setFeedback(null);
    setServers((prev) =>
      prev.map((s) => (s.id === server.id ? { ...s, status: 'checking' } : s)),
    );
    try {
      const updated = await platformService.testServerConnection(server.id);
      setServers((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setFeedback({
        type: 'success',
        text: `SSH validado em ${updated.name} (${updated.host}) — Docker ${updated.dockerVersion} operacional.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : `Falha ao testar SSH em ${server.name}.`,
      });
      await loadServers();
    } finally {
      setTestingId(null);
    }
  };

  const handleTestAll = async () => {
    if (!canTestServer(user.role) || testingAll) return;
    setTestingAll(true);
    setFeedback(null);
    setServers((prev) => prev.map((s) => ({ ...s, status: 'checking' })));
    try {
      const updatedList = await Promise.all(
        servers.map((s) => platformService.testServerConnection(s.id)),
      );
      setServers(updatedList);
      setFeedback({
        type: 'success',
        text: `Verificação SSH em lote concluída: ${updatedList.length} servidores validados.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro na verificação em lote.',
      });
      await loadServers();
    } finally {
      setTestingAll(false);
    }
  };

  const handleAddServer = async (e: FormEvent) => {
    e.preventDefault();
    const parsedPort = Number(formPort);
    const validationErr = validateServerInput({
      name: formName,
      host: formHost,
      sshPort: parsedPort,
      sshUser: formUser,
      sshPrivateKey: formKey,
    });
    if (validationErr) {
      setFormError(validationErr);
      return;
    }

    setFormError(null);
    setSavingServer(true);
    try {
      const created = await platformService.addServer({
        name: formName,
        host: formHost,
        sshPort: parsedPort,
        sshUser: formUser,
        provider: formProvider,
        sshPrivateKey: formKey,
      });
      setServers((prev) => [created, ...prev]);
      setAddModalOpen(false);
      setFormName('');
      setFormHost('');
      setFormPort('22');
      setFormUser('deploy');
      setFormKey('');
      setFeedback({
        type: 'success',
        text: `Servidor ${created.name} cadastrado com chave SSH cifrada em repouso.`,
      });
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Erro ao cadastrar servidor VPS.');
    } finally {
      setSavingServer(false);
    }
  };

  const handleGeneratePlan = async (e: FormEvent) => {
    e.preventDefault();
    if (provisionPrompt.trim().length < 10) {
      setProvisionError('Descreva a infraestrutura com pelo menos 10 caracteres.');
      return;
    }
    setProvisionError(null);
    setProvisioning(true);
    try {
      const res = await platformService.requestProvision({
        prompt: provisionPrompt.trim(),
        provider: provisionProvider,
      });
      setProvisionResult(res);
    } catch (err: unknown) {
      setProvisionError(
        err instanceof Error ? err.message : 'Erro ao consultar endpoint /api/v1/provision.',
      );
    } finally {
      setProvisioning(false);
    }
  };

  const summary = computeServerSummary(servers);

  const visibleServers = servers.filter((srv) => {
    if (statusFilter === 'online') return srv.status === 'online';
    if (statusFilter === 'offline') return srv.status === 'offline';
    if (statusFilter === 'alerts') return srv.rebootRequired || srv.securityUpdates > 0;
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white">
            Servidores VPS & Telemetria SSH
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            <span className="font-mono tabular-nums text-blue-300">{summary.online}</span> de{' '}
            <span className="font-mono tabular-nums text-slate-300">{summary.total}</span>{' '}
            servidores online · Coleta direta via SSH em Ubuntu 24.04 LTS sem agente instalado.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {canTestServer(user.role) && servers.length > 0 && (
            <button
              type="button"
              disabled={testingAll}
              onClick={handleTestAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-blue-300 bg-[#0d172b] border border-blue-800/70 hover:bg-blue-950/70 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw size={14} className={testingAll ? 'animate-spin' : ''} aria-hidden="true" />
              <span>{testingAll ? 'Validando frota...' : 'Testar todas'}</span>
            </button>
          )}
          {canProvisionInfra(user.role) && (
            <button
              type="button"
              onClick={() => {
                setProvisionResult(null);
                setProvisionError(null);
                setProvisionOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-200 bg-[#0d172b] border border-blue-950/80 hover:border-blue-500/40 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Terminal size={15} className="text-blue-400" aria-hidden="true" />
              <span>Plano IaC / Terraform</span>
            </button>
          )}
          {canCreateServer(user.role) && (
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setAddModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg shadow-[0_8px_24px_-6px_rgba(37,99,235,0.7)] transition-all whitespace-nowrap shrink-0"
            >
              <Plus size={15} aria-hidden="true" />
              <span>Cadastrar VPS</span>
            </button>
          )}
        </div>
      </div>

      {/* Fleet Filter Controls */}
      <div
        className="inline-flex p-1 bg-[#090f1f] border border-blue-950/80 rounded-lg gap-1"
        role="group"
        aria-label="Filtrar servidores VPS"
      >
        {(
          [
            { id: 'all', label: `Todas (${servers.length})` },
            { id: 'online', label: `Online (${summary.online})` },
            { id: 'offline', label: `Offline (${summary.offline})` },
            { id: 'alerts', label: 'Com alertas' },
          ] as const
        ).map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setStatusFilter(opt.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              statusFilter === opt.id
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            {opt.label}
          </button>
        ))}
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

      {/* Server List */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-44 rounded-xl surface-card animate-pulse" />
          ))}
        </div>
      ) : visibleServers.length === 0 ? (
        <div className="p-12 text-center rounded-xl surface-card">
          <p className="text-sm font-medium text-white">Nenhuma VPS neste filtro</p>
          <p className="mt-1 text-xs text-slate-400">
            Altere o filtro acima ou cadastre um novo servidor Linux com acesso SSH.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleServers.map((srv) => {
            const sshExpanded = Boolean(expandedSshIds[srv.id]);
            return (
              <article
                key={srv.id}
                className="rounded-xl surface-card p-5 sm:p-6 space-y-5 transition-colors hover:border-blue-500/35"
              >
                {/* Top Row */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-3 flex-wrap">
                      <h2 className="font-mono text-base font-bold text-white">{srv.name}</h2>
                      <StatusIndicator status={srv.status} compact />
                      <span className="text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs text-slate-400">
                        {PROVIDER_LABELS[srv.provider]}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-xs text-slate-400 font-mono flex-wrap">
                      <span className="text-blue-300/90">
                        {srv.sshUser}@{srv.host}:{srv.sshPort}
                      </span>
                      <span className="text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span>{srv.os}</span>
                      <span className="text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span>Última checagem: {srv.lastCheckedAt}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedSshIds((prev) => ({ ...prev, [srv.id]: !prev[srv.id] }))
                      }
                      aria-expanded={sshExpanded}
                      aria-label={`Ver saída SSH de ${srv.name}`}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 bg-[#070d1a] border border-blue-950/80 hover:border-blue-500/40 hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <Terminal size={13} className="text-blue-400" aria-hidden="true" />
                      <span>Saída SSH</span>
                      {sshExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    </button>

                    <button
                      type="button"
                      disabled={!canTestServer(user.role) || testingId === srv.id}
                      onClick={() => handleTestSsh(srv)}
                      title={
                        canTestServer(user.role)
                          ? `Executar coleta SSH em ${srv.name}`
                          : 'Perfil Viewer possui acesso somente leitura'
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg shadow-[0_6px_18px_-6px_rgba(37,99,235,0.65)] transition-colors whitespace-nowrap shrink-0"
                      aria-label={`Testar conexão SSH em ${srv.name}`}
                    >
                      <RefreshCw
                        size={13}
                        className={testingId === srv.id ? 'animate-spin' : ''}
                        aria-hidden="true"
                      />
                      <span>{testingId === srv.id ? 'Coletando...' : 'Testar SSH'}</span>
                    </button>
                  </div>
                </div>

                {/* Resource Meters */}
                <ServerMetricsBar server={srv} />

                {/* Expandable Live SSH Diagnostic Terminal */}
                {sshExpanded && (
                  <TerminalLogViewer
                    title={`ssh ${srv.sshUser}@${srv.host}`}
                    subtitle={`porta ${srv.sshPort}`}
                    logs={platformService.getServerDiagnosticLogs(srv)}
                    isRunning={testingId === srv.id}
                    maxHeightClass="max-h-56"
                  />
                )}

                {/* Footer System Metadata */}
                <div className="pt-4 border-t border-blue-950/70 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                  <div>
                    <div className="text-slate-400">Runtime Docker</div>
                    <div className="mt-0.5 font-mono text-slate-200 tabular-nums">
                      Engine {srv.dockerVersion} / Compose {srv.composeVersion}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Uptime & Boot</div>
                    <div className="mt-0.5 font-mono text-slate-200 tabular-nums">
                      {srv.uptime} · {srv.lastBootAt}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Atualizações (apt-check)</div>
                    <div className="mt-0.5 font-mono text-slate-200 tabular-nums flex items-center gap-1.5">
                      {srv.securityUpdates > 0 && (
                        <ShieldAlert
                          size={13}
                          className="text-amber-400 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span>
                        {srv.pendingUpdates} pendentes ({srv.securityUpdates} segurança)
                      </span>
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Reinicialização</div>
                    <div
                      className={`mt-0.5 font-medium flex items-center gap-1.5 ${
                        srv.rebootRequired ? 'text-amber-400' : 'text-slate-300'
                      }`}
                    >
                      {srv.rebootRequired && (
                        <AlertTriangle size={13} className="shrink-0" aria-hidden="true" />
                      )}
                      <span>{srv.rebootRequired ? 'Reboot recomendado' : 'Sem pendência'}</span>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal: Cadastrar VPS */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-vps-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAddModalOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-xl surface-modal max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-blue-950/80">
              <h2 id="add-vps-title" className="font-display text-base font-semibold text-white">
                Cadastrar Novo Servidor VPS
              </h2>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-slate-800/80"
                aria-label="Fechar cadastro de servidor"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAddServer} className="p-6 space-y-4" noValidate>
              {formError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-lg border border-red-500/40 bg-red-950/40 text-xs text-red-200"
                >
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="vps-name" className="block text-xs font-medium text-slate-300 mb-1">
                    Nome identificador
                  </label>
                  <input
                    id="vps-name"
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="vps-prod-02"
                    className="w-full px-3 py-2 text-sm font-mono input-dark rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="vps-provider" className="block text-xs font-medium text-slate-300 mb-1">
                    Provedor
                  </label>
                  <select
                    id="vps-provider"
                    value={formProvider}
                    onChange={(e) => setFormProvider(e.target.value as VpsServer['provider'])}
                    className="w-full px-3 py-2 text-sm input-dark rounded-lg"
                  >
                    <option value="vps_propria">VPS Própria</option>
                    <option value="aws">AWS EC2</option>
                    <option value="outro">Outro provedor</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="vps-host" className="block text-xs font-medium text-slate-300 mb-1">
                    IP ou Hostname
                  </label>
                  <input
                    id="vps-host"
                    type="text"
                    value={formHost}
                    onChange={(e) => setFormHost(e.target.value)}
                    placeholder="177.54.142.90"
                    className="w-full px-3 py-2 text-sm font-mono input-dark rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="vps-port" className="block text-xs font-medium text-slate-300 mb-1">
                    Porta SSH
                  </label>
                  <input
                    id="vps-port"
                    type="number"
                    value={formPort}
                    onChange={(e) => setFormPort(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums input-dark rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="vps-user" className="block text-xs font-medium text-slate-300 mb-1">
                  Usuário SSH (grupo docker)
                </label>
                <input
                  id="vps-user"
                  type="text"
                  value={formUser}
                  onChange={(e) => setFormUser(e.target.value)}
                  placeholder="deploy"
                  className="w-full px-3 py-2 text-sm font-mono input-dark rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="vps-key" className="block text-xs font-medium text-slate-300 mb-1">
                  Chave Privada SSH (ED25519 / RSA)
                </label>
                <textarea
                  id="vps-key"
                  rows={4}
                  value={formKey}
                  onChange={(e) => setFormKey(e.target.value)}
                  placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"
                  className="w-full px-3 py-2 text-xs font-mono input-dark rounded-lg"
                />
                <p className="mt-1 text-xs text-slate-400">
                  Cifrada com Fernet no backend e nunca exposta novamente após salva (RNF01).
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-blue-950/75">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-800/80 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingServer}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg shadow-[0_6px_20px_-6px_rgba(37,99,235,0.65)]"
                >
                  {savingServer ? 'Salvando...' : 'Salvar servidor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Provisionamento IaC / Terraform */}
      {provisionOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="provision-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setProvisionOpen(false);
          }}
        >
          <div className="w-full max-w-2xl rounded-xl surface-modal max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-blue-950/80">
              <div className="flex items-center gap-2.5">
                <Cpu size={18} className="text-blue-400" aria-hidden="true" />
                <h2 id="provision-title" className="font-display text-base font-semibold text-white">
                  Provisionamento IaC / Bootstrap Terraform (RNF03)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setProvisionOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-slate-800/80"
                aria-label="Fechar gerador de plano Terraform"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleGeneratePlan} className="p-6 space-y-4">
              <p className="text-xs text-slate-400 leading-relaxed">
                Integrado ao endpoint{' '}
                <code className="font-mono text-blue-300">POST /api/v1/provision</code> do backend
                FastAPI para gerar planos de bootstrap Ubuntu 24.04 LTS (Docker, Compose, Nginx, UFW
                e usuário deploy).
              </p>

              {provisionError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-lg border border-red-500/40 bg-red-950/40 text-xs text-red-200"
                >
                  {provisionError}
                </div>
              )}

              <div>
                <span className="block text-xs font-medium text-slate-300 mb-1.5">
                  Provedor de destino
                </span>
                <div className="inline-flex p-1 bg-[#050810] border border-blue-950/80 rounded-lg gap-1">
                  <button
                    type="button"
                    onClick={() => setProvisionProvider('vps')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      provisionProvider === 'vps'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    VPS Própria (Linux)
                  </button>
                  <button
                    type="button"
                    onClick={() => setProvisionProvider('aws')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      provisionProvider === 'aws'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    AWS (EC2)
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="provision-prompt"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Especificação da infraestrutura
                </label>
                <textarea
                  id="provision-prompt"
                  rows={3}
                  value={provisionPrompt}
                  onChange={(e) => setProvisionPrompt(e.target.value)}
                  className="w-full px-3 py-2 text-sm input-dark rounded-lg"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={provisioning}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg shadow-[0_6px_20px_-6px_rgba(37,99,235,0.65)]"
                >
                  {provisioning ? 'Gerando plano...' : 'Gerar plano de execução'}
                </button>
              </div>

              {provisionResult && (
                <div className="mt-4 pt-4 border-t border-blue-950/75 space-y-3">
                  <div className="text-sm font-semibold text-emerald-400">
                    {provisionResult.message}
                  </div>
                  {provisionResult.plan && (
                    <>
                      <div className="text-xs text-slate-400">
                        Recursos previstos ({provisionResult.plan.resources.length}):{' '}
                        <span className="font-mono text-blue-300">
                          {provisionResult.plan.resources.join(', ')}
                        </span>
                      </div>
                      {provisionResult.plan.terraformSnippet && (
                        <pre className="p-4 rounded-lg bg-[#04070e] border border-blue-950/80 text-slate-200 font-mono text-xs overflow-x-auto leading-6">
                          {provisionResult.plan.terraformSnippet}
                        </pre>
                      )}
                    </>
                  )}
                </div>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
