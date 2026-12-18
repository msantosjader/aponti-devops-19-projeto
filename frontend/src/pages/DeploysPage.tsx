import { RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { StatusBadge } from '../components/StatusBadge';
import { platformService } from '../services/platformService';
import type { Deployment } from '../types/domain';

export function DeploysPage() {
  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void platformService.listDeployments().then((list) => {
      if (active) setDeployments(list);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleRollback = async (dep: Deployment) => {
    setBusyId(dep.id);
    setFeedback(null);
    const created = await platformService.rollbackDeployment(dep.id);
    const updatedList = await platformService.listDeployments();
    setDeployments(updatedList);
    if (created) {
      setFeedback(
        `Rollback de ${dep.appName} (${dep.environment}) para ${dep.versionTag} (${dep.commitSha}) concluído.`,
      );
    }
    setBusyId(null);
  };

  const filtered =
    statusFilter === 'all'
      ? deployments
      : deployments.filter((d) => d.status === statusFilter);

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Deploys &amp; Rollback (RF06 / RF07)</h1>
          <p className="page-desc">
            Visão centralizada de todos os deploys com reversão em 1 clique para versões estáveis.
          </p>
        </div>

        <select
          className="select"
          style={{ width: 210 }}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">Todos os status</option>
          <option value="success">Sucesso</option>
          <option value="failed">Falha (requer atenção)</option>
          <option value="rolled_back">Rollback</option>
        </select>
      </div>

      {feedback && (
        <div
          className="card"
          style={{
            borderColor: 'rgba(16, 185, 129, 0.35)',
            background: 'var(--success-dim)',
            color: 'var(--success)',
            fontSize: '0.86rem',
            fontWeight: 600,
          }}
        >
          {feedback}
        </div>
      )}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Aplicação</th>
              <th>Ambiente</th>
              <th>VPS</th>
              <th>Versão / Commit</th>
              <th>Status</th>
              <th>Health</th>
              <th>Autor</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((dep) => (
              <tr key={dep.id}>
                <td>
                  <Link to={`/apps/${dep.appId}`} style={{ fontWeight: 700 }}>
                    {dep.appName}
                  </Link>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {dep.commitMessage}
                  </div>
                </td>
                <td>
                  <span className="badge badge-neutral mono">{dep.environment}</span>
                </td>
                <td className="mono">{dep.serverName}</td>
                <td className="mono">
                  <strong>{dep.versionTag}</strong>{' '}
                  <span style={{ color: 'var(--text-muted)' }}>({dep.commitSha})</span>
                </td>
                <td>
                  <StatusBadge status={dep.status} />
                </td>
                <td>
                  <StatusBadge status={dep.healthStatus} />
                </td>
                <td className="mono" style={{ color: 'var(--text-secondary)' }}>
                  {dep.triggeredBy}
                </td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  <div style={{ display: 'inline-flex', gap: '0.45rem' }}>
                    <Link to={`/apps/${dep.appId}`} className="btn btn-secondary btn-sm">
                      Logs
                    </Link>
                    {dep.status === 'success' && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void handleRollback(dep)}
                        disabled={busyId === dep.id}
                      >
                        <RotateCcw size={13} />
                        {busyId === dep.id ? 'Revertendo...' : 'Rollback'}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
