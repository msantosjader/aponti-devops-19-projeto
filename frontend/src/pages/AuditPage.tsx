import { Download, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FeedbackBanner } from '../components/FeedbackBanner';
import { errorMessage } from '../services/apiClient';
import { platformService } from '../services/platformService';
import type { AuditAction, AuditLog } from '../types/domain';
import { filterAuditLogs, formatAuditCsv } from '../utils/filters';
import { formatDateTime } from '../utils/format';

const ACTION_LABELS: Record<AuditAction, string> = {
  login: 'Login',
  user_create: 'Novo usuário',
  user_update: 'Edição de usuário',
  job_title_create: 'Novo cargo',
  job_title_update: 'Edição de cargo',
  job_title_delete: 'Exclusão de cargo',
  integration_update: 'Integração GitHub',
  server_create: 'Nova VPS',
  server_update: 'Edição de VPS',
  server_delete: 'Exclusão de VPS',
  server_test: 'Teste SSH',
  server_host_key_reset: 'Nova identidade da VPS',
  app_create: 'Nova aplicação',
  app_update: 'Edição de aplicação',
  app_delete: 'Exclusão de aplicação',
  app_env_create: 'Novo ambiente',
  app_env_update: 'Edição de ambiente',
  app_env_delete: 'Exclusão de ambiente',
  env_update: 'Variáveis',
  deploy: 'Deploy',
  rollback: 'Rollback',
};

export function AuditPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [actionFilter, setActionFilter] = useState<AuditAction | 'all'>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    platformService
      .listAuditLogs()
      .then(setLogs)
      .catch((err: unknown) => setError(errorMessage(err, 'Erro ao carregar a auditoria.')))
      .finally(() => setLoading(false));
  }, []);

  const filtered = filterAuditLogs(logs, { action: actionFilter, query });

  const handleExportCsv = () => {
    const csv = formatAuditCsv(filtered);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trilho-auditoria-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white">
            Trilha de Auditoria
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Registro imutável de acessos, alterações de segredos, testes SSH, deploys e rollbacks.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filtered.length === 0}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-200 bg-[#0d172b] border border-blue-800/70 hover:bg-blue-950/70 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Download size={14} className="text-blue-400" aria-hidden="true" />
          <span>Exportar CSV ({filtered.length})</span>
        </button>
      </div>

      <FeedbackBanner feedback={error ? { type: 'error', text: error } : null} />

      {/* Filters */}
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
            placeholder="Filtrar por ator, alvo ou detalhe..."
            aria-label="Filtrar trilha de auditoria"
            className="w-full pl-9 pr-3 py-2 text-xs input-dark rounded-lg"
          />
        </div>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value as AuditAction | 'all')}
          aria-label="Filtrar por tipo de ação"
          className="px-3 py-2 text-xs input-dark rounded-lg"
        >
          <option value="all">Todas as ações</option>
          {(Object.keys(ACTION_LABELS) as AuditAction[]).map((key) => (
            <option key={key} value={key}>
              {ACTION_LABELS[key]}
            </option>
          ))}
        </select>
      </div>

      {/* Audit Table */}
      <section className="rounded-xl surface-card overflow-hidden">
        {loading ? (
          <div className="h-64 animate-pulse" />
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3 text-xs text-slate-400">
            <p>Nenhum evento de auditoria encontrado para os filtros selecionados.</p>
            {(query.trim() !== '' || actionFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setActionFilter('all');
                }}
                className="px-3 py-1.5 text-xs font-medium text-blue-300 bg-blue-950/50 hover:bg-blue-900/60 border border-blue-800/70 rounded-lg transition-colors"
              >
                Limpar filtros
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-blue-950/75 bg-[#070d1b] text-[11px] font-medium text-slate-400">
                  <th className="py-3 px-5">Data / Hora</th>
                  <th className="py-3 px-4">Ator</th>
                  <th className="py-3 px-4">Ação</th>
                  <th className="py-3 px-4">Alvo</th>
                  <th className="py-3 px-5">Detalhes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-blue-950/50 text-xs">
                {filtered.map((entry) => (
                  <tr key={entry.id} className="hover:bg-blue-950/20 transition-colors">
                    <td className="py-3 px-5 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {formatDateTime(entry.timestamp)}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-200 whitespace-nowrap">
                      {entry.actor}
                    </td>
                    <td className="py-3 px-4 font-medium text-blue-300 whitespace-nowrap">
                      {ACTION_LABELS[entry.action] ?? entry.action}
                    </td>
                    <td className="py-3 px-4 font-mono text-white whitespace-nowrap">
                      {entry.target}
                    </td>
                    <td className="py-3 px-5 text-slate-300">{entry.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
