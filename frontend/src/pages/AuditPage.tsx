import { useEffect, useState } from 'react';
import { platformService } from '../services/platformService';
import type { AuditLog } from '../types/domain';

export function AuditPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [filter, setFilter] = useState<string>('all');

  useEffect(() => {
    void platformService.listAuditLogs().then(setLogs);
  }, []);

  const filtered = filter === 'all' ? logs : logs.filter((l) => l.action === filter);

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Trilha de Auditoria (RF07)</h1>
          <p className="page-desc">
            Registro imutável de quem executou deploys, rollbacks, alterações de segredos e testes de VPS.
          </p>
        </div>

        <select
          className="select"
          style={{ width: 220 }}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">Todas as ações</option>
          <option value="deploy">Deploy</option>
          <option value="rollback">Rollback</option>
          <option value="env_update">Variáveis de Ambiente</option>
          <option value="server_test">Teste de VPS</option>
          <option value="server_create">Cadastro de VPS</option>
          <option value="login">Login GitHub</option>
        </select>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Quando</th>
              <th>Ator (GitHub)</th>
              <th>Ação</th>
              <th>Alvo</th>
              <th>Detalhes</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((item) => (
              <tr key={item.id}>
                <td className="mono" style={{ color: 'var(--text-muted)' }}>
                  {item.timestamp}
                </td>
                <td className="mono">{item.actor}</td>
                <td>
                  <span className="badge badge-info mono">{item.action}</span>
                </td>
                <td>
                  <strong>{item.target}</strong>
                </td>
                <td style={{ color: 'var(--text-secondary)' }}>{item.details}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
