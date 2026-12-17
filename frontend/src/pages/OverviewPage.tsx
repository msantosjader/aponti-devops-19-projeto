import { ArrowRight, Box, CheckCircle2, Rocket, Server } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ServerResources } from '../components/ServerResources';
import { StatusBadge } from '../components/StatusBadge';
import { platformService } from '../services/platformService';
import type { Application, Deployment, VpsServer } from '../types/domain';

export function OverviewPage() {
  const [servers, setServers] = useState<VpsServer[]>([]);
  const [apps, setApps] = useState<Application[]>([]);
  const [deployments, setDeployments] = useState<Deployment[]>([]);

  useEffect(() => {
    void Promise.all([
      platformService.listServers(),
      platformService.listApps(),
      platformService.listDeployments(),
    ]).then(([srvList, appList, depList]) => {
      setServers(srvList);
      setApps(appList);
      setDeployments(depList);
    });
  }, []);

  const onlineServers = servers.filter((s) => s.status === 'online').length;
  const allEnvs = apps.flatMap((a) => a.environments);
  const healthyEnvs = allEnvs.filter((e) => e.healthStatus === 'healthy').length;
  const failedDeploys = deployments.filter((d) => d.status === 'failed').length;

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Visão Geral da Plataforma</h1>
          <p className="page-desc">
            Estado consolidado das VPS conectadas, aplicações e deploys recentes.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.6rem' }}>
          <Link to="/servers" className="btn btn-secondary">
            <Server size={15} />
            Gerenciar VPS
          </Link>
          <Link to="/apps" className="btn btn-primary">
            <Box size={15} />
            Ver Aplicações
          </Link>
        </div>
      </div>

      <section className="kpi-grid">
        <div className="card">
          <div className="kpi-label">
            <span>VPS Conectadas</span>
            <Server size={16} color="#38bdf8" />
          </div>
          <div className="kpi-value">
            {onlineServers} / {servers.length}
          </div>
          <div className="kpi-hint">Servidores online via SSH</div>
        </div>

        <div className="card">
          <div className="kpi-label">
            <span>Ambientes Saudáveis</span>
            <CheckCircle2 size={16} color="#10b981" />
          </div>
          <div className="kpi-value">
            {healthyEnvs} / {allEnvs.length}
          </div>
          <div className="kpi-hint">Health checks HTTP 200 OK</div>
        </div>

        <div className="card">
          <div className="kpi-label">
            <span>Aplicações Cadastradas</span>
            <Box size={16} color="#38bdf8" />
          </div>
          <div className="kpi-value">{apps.length}</div>
          <div className="kpi-hint">Integradas ao GitHub + GHCR</div>
        </div>

        <div className="card">
          <div className="kpi-label">
            <span>Deploys com Falha</span>
            <Rocket size={16} color={failedDeploys > 0 ? '#ef4444' : '#10b981'} />
          </div>
          <div className="kpi-value">{failedDeploys}</div>
          <div className="kpi-hint">Disponíveis para rollback em 1 clique</div>
        </div>
      </section>

      <section style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 style={{ fontSize: '1.05rem', fontWeight: 600 }}>Saúde e Recursos das VPS</h2>
          <Link
            to="/servers"
            style={{
              fontSize: '0.82rem',
              color: 'var(--accent-cyan)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
            }}
          >
            Gerenciar VPS <ArrowRight size={14} />
          </Link>
        </div>

        <div className="card-grid">
          {servers.map((srv) => (
            <div key={srv.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.96rem' }}>{srv.name}</div>
                  <div className="mono" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                    {srv.host} • {srv.os}
                  </div>
                </div>
                <StatusBadge status={srv.status} />
              </div>

              <ServerResources server={srv} />
            </div>
          ))}
        </div>
      </section>

      <section style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 style={{ fontSize: '1.05rem', fontWeight: 600 }}>Deploys Recentes</h2>
          <Link
            to="/apps"
            style={{
              fontSize: '0.82rem',
              color: 'var(--accent-cyan)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
            }}
          >
            Ir para Aplicações <ArrowRight size={14} />
          </Link>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Aplicação</th>
                <th>Ambiente</th>
                <th>VPS</th>
                <th>Versão</th>
                <th>Status</th>
                <th>Health</th>
                <th>Autor</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {deployments.slice(0, 5).map((dep) => (
                <tr key={dep.id}>
                  <td>
                    <strong>{dep.appName}</strong>
                  </td>
                  <td>
                    <span className="badge badge-neutral mono">{dep.environment}</span>
                  </td>
                  <td className="mono">{dep.serverName}</td>
                  <td className="mono">
                    {dep.versionTag} <span style={{ color: 'var(--text-muted)' }}>({dep.commitSha})</span>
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
                  <td style={{ textAlign: 'right' }}>
                    <Link to={`/apps/${dep.appId}`} className="btn btn-secondary btn-sm">
                      Gerenciar
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
