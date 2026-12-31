import { AlertTriangle, Pencil, Plus, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FeedbackBanner, type Feedback } from '../components/FeedbackBanner';
import { ServerFormModal } from '../components/ServerFormModal';
import { ServerMetricsBar } from '../components/ServerMetricsBar';
import { StatusIndicator } from '../components/StatusIndicator';
import { errorMessage } from '../services/apiClient';
import { platformService } from '../services/platformService';
import type { AuthUser, VpsServer } from '../types/domain';
import { computeServerSummary, getServerIndicator } from '../utils/filters';
import { formatDateTime, formatNumber } from '../utils/format';
import { canCreateServer, canTestServer } from '../utils/rbac';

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
  const [testingProgress, setTestingProgress] = useState<{ done: number; total: number } | null>(
    null,
  );
  const [statusFilter, setStatusFilter] = useState<ServerFilter>('all');
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const [editing, setEditing] = useState<VpsServer | 'new' | null>(null);
  const [deleting, setDeleting] = useState<VpsServer | null>(null);
  const [resettingKey, setResettingKey] = useState<VpsServer | null>(null);

  const loadServers = useCallback(
    () =>
      platformService
        .listServers()
        .then(setServers)
        .catch((err: unknown) => {
          setFeedback({
            type: 'error',
            text: errorMessage(err, 'Erro ao listar servidores VPS.'),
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
    try {
      const updated = await platformService.testServerConnection(server.id);
      setServers((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setFeedback(
        updated.status === 'online'
          ? { type: 'success', text: `Conexão SSH com ${updated.name} funcionando.` }
          : { type: 'error', text: `${updated.name}: ${updated.lastError ?? 'sem conexão.'}` },
      );
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: errorMessage(err, `Falha ao testar SSH em ${server.name}.`),
      });
    } finally {
      setTestingId(null);
    }
  };

  const handleTestAll = async () => {
    setTestingAll(true);
    setTestingProgress({ done: 0, total: servers.length });
    setFeedback(null);
    let done = 0;
    const results = await Promise.allSettled(
      servers.map((s) =>
        platformService.testServerConnection(s.id).finally(() => {
          done += 1;
          setTestingProgress({ done, total: servers.length });
        }),
      ),
    );
    const online = results.filter((r) => r.status === 'fulfilled' && r.value.status === 'online');
    await loadServers();
    setFeedback({
      type: online.length === results.length ? 'success' : 'error',
      text: `${online.length} de ${results.length} servidores responderam ao teste SSH.`,
    });
    setTestingAll(false);
    setTestingProgress(null);
  };

  const handleSaved = (saved: VpsServer) => {
    const isNew = editing === 'new';
    setServers((prev) =>
      isNew ? [saved, ...prev] : prev.map((s) => (s.id === saved.id ? saved : s)),
    );
    setEditing(null);
    setFeedback({
      type: 'success',
      text: `Servidor ${saved.name} salvo. Teste a conexão SSH para confirmar o acesso.`,
    });
  };

  const summary = computeServerSummary(servers);

  const visibleServers = servers.filter((srv) => {
    if (statusFilter === 'online') return srv.status === 'online';
    if (statusFilter === 'offline') return getServerIndicator(srv) === 'offline';
    if (statusFilter === 'alerts') return srv.rebootRequired || (srv.securityUpdates ?? 0) > 0;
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
            servidores online · Coleta direta via SSH em VPS Linux sem agente instalado.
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
              <RefreshCw
                size={14}
                className={testingAll ? 'animate-spin' : ''}
                aria-hidden="true"
              />
              <span>
                {testingAll
                  ? testingProgress
                    ? `Testando ${testingProgress.done}/${testingProgress.total}...`
                    : 'Validando frota...'
                  : 'Testar todas'}
              </span>
            </button>
          )}
          {canCreateServer(user.role) && (
            <button
              type="button"
              onClick={() => setEditing('new')}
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

      <FeedbackBanner feedback={feedback} />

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
                      <StatusIndicator
                        status={
                          testingId === srv.id || testingAll ? 'checking' : getServerIndicator(srv)
                        }
                        compact
                      />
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
                      <span>{srv.os ?? 'sistema ainda não identificado'}</span>
                      <span className="text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span>Última checagem: {formatDateTime(srv.lastCheckedAt, 'nunca')}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      disabled={!canTestServer(user.role) || testingId === srv.id || testingAll}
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
                    {canCreateServer(user.role) && (
                      <>
                        <button
                          type="button"
                          onClick={() => setEditing(srv)}
                          aria-label={`Editar ${srv.name}`}
                          className="p-2 text-slate-300 bg-[#070d1a] border border-blue-950/80 hover:border-blue-500/40 hover:text-white rounded-lg"
                        >
                          <Pencil size={14} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleting(srv)}
                          aria-label={`Excluir ${srv.name}`}
                          className="p-2 text-red-400 bg-[#070d1a] border border-blue-950/80 hover:border-red-500/50 hover:text-red-300 rounded-lg"
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Resource Meters */}
                <ServerMetricsBar server={srv} />

                {srv.lastError && (
                  <p role="alert" className="text-xs text-red-300">
                    Último erro: {srv.lastError}
                  </p>
                )}

                {/* Footer System Metadata */}
                <div className="pt-4 border-t border-blue-950/70 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                  <div>
                    <div className="text-slate-400">Runtime Docker</div>
                    <div className="mt-0.5 font-mono text-slate-200 tabular-nums">
                      Engine {srv.dockerVersion ?? '—'} / Compose {srv.composeVersion ?? '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Uptime & Boot</div>
                    <div className="mt-0.5 font-mono text-slate-200 tabular-nums">
                      {srv.uptime ?? '—'} · {formatDateTime(srv.lastBootAt)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Atualizações (apt-check)</div>
                    <div className="mt-0.5 font-mono text-slate-200 tabular-nums flex items-center gap-1.5">
                      {(srv.securityUpdates ?? 0) > 0 && (
                        <ShieldAlert
                          size={13}
                          className="text-amber-400 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span>
                        {formatNumber(srv.pendingUpdates)} pendentes (
                        {formatNumber(srv.securityUpdates)} segurança)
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
                      <span>
                        {srv.rebootRequired === null
                          ? '—'
                          : srv.rebootRequired
                            ? 'Reboot recomendado'
                            : 'Sem pendência'}
                      </span>
                    </div>
                  </div>
                </div>
                {srv.hostKeyFingerprint && (
                  <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>
                      Identidade da VPS:{' '}
                      <span className="font-mono text-slate-300 break-all">
                        {srv.hostKeyFingerprint}
                      </span>
                    </span>
                    {canCreateServer(user.role) && (
                      <button
                        type="button"
                        onClick={() => setResettingKey(srv)}
                        className="font-medium text-blue-400 hover:text-blue-300"
                      >
                        A VPS foi reinstalada?
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {editing && (
        <ServerFormModal
          server={editing === 'new' ? undefined : editing}
          onSaved={handleSaved}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="Excluir servidor"
          confirmLabel="Excluir servidor"
          onConfirm={async () => {
            await platformService.deleteServer(deleting.id);
            setServers((prev) => prev.filter((s) => s.id !== deleting.id));
            setFeedback({ type: 'success', text: `Servidor ${deleting.name} excluído.` });
            setDeleting(null);
          }}
          onClose={() => setDeleting(null)}
        >
          <p>
            Excluir <strong className="text-white">{deleting.name}</strong> da plataforma? A VPS em
            si não é alterada. Servidores em uso por uma aplicação não podem ser excluídos.
          </p>
        </ConfirmDialog>
      )}
      {resettingKey && (
        <ConfirmDialog
          title="Aceitar nova identidade"
          confirmLabel="Aceitar no próximo teste"
          onConfirm={async () => {
            await platformService.resetHostKey(resettingKey.id);
            await loadServers();
            setFeedback({
              type: 'success',
              text: `Teste a conexão de ${resettingKey.name} para registrar a nova identidade.`,
            });
            setResettingKey(null);
          }}
          onClose={() => setResettingKey(null)}
        >
          <p>
            A identidade garante que a plataforma está falando com a VPS certa. Só continue se{' '}
            <strong className="text-white">{resettingKey.name}</strong> foi mesmo reinstalada: uma
            mudança inesperada pode ser alguém se passando por ela.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
