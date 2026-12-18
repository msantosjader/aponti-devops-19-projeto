import { Plus, RefreshCw, Server, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ServerResources } from '../components/ServerResources';
import { StatusBadge } from '../components/StatusBadge';
import { platformService } from '../services/platformService';
import type { VpsServer } from '../types/domain';

export function ServersPage() {
  const [servers, setServers] = useState<VpsServer[]>([]);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);

  const [name, setName] = useState('');
  const [host, setHost] = useState('');
  const [sshPort, setSshPort] = useState('22');
  const [sshUser, setSshUser] = useState('deploy');
  const [provider, setProvider] = useState<'vps_propria' | 'aws' | 'outro'>('vps_propria');

  const loadServers = async () => {
    const list = await platformService.listServers();
    setServers(list);
  };

  useEffect(() => {
    let active = true;
    void platformService.listServers().then((list) => {
      if (active) setServers(list);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleTest = async (serverId: string) => {
    setTestingId(serverId);
    await platformService.testServerConnection(serverId);
    await loadServers();
    setTestingId(null);
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !host.trim()) return;
    await platformService.createServer({
      name: name.trim(),
      host: host.trim(),
      sshPort: Number(sshPort) || 22,
      sshUser: sshUser.trim() || 'deploy',
      provider,
    });
    setName('');
    setHost('');
    setSshPort('22');
    setSshUser('deploy');
    setShowModal(false);
    await loadServers();
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Servidores VPS (RF02)</h1>
          <p className="page-desc">
            Gerencie múltiplas VPS Linux (Ubuntu 24.04) conectadas via SSH e valide Docker/Compose.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setShowModal(true)}>
          <Plus size={16} />
          Conectar Nova VPS
        </button>
      </div>

      <div className="card-grid">
        {servers.map((srv) => (
          <div key={srv.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <div className="brand-icon">
                    <Server size={17} />
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '1rem' }}>{srv.name}</div>
                    <div className="mono" style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      {srv.sshUser}@{srv.host}:{srv.sshPort}
                    </div>
                  </div>
                </div>
                <StatusBadge status={testingId === srv.id ? 'checking' : srv.status} />
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '0.5rem',
                  fontSize: '0.78rem',
                  color: 'var(--text-secondary)',
                  background: 'var(--bg-canvas)',
                  padding: '0.65rem 0.75rem',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>SO:</span> {srv.os}
                </div>
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Provedor:</span> {srv.provider}
                </div>
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Docker:</span>{' '}
                  <span className="mono">{srv.dockerVersion}</span>
                </div>
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Compose:</span>{' '}
                  <span className="mono">{srv.composeVersion}</span>
                </div>
              </div>

              <ServerResources server={srv} />

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  borderTop: '1px solid var(--border-subtle)',
                  paddingTop: '0.75rem',
                }}
              >
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  Última checagem: {srv.lastCheckedAt}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void handleTest(srv.id)}
                  disabled={testingId === srv.id}
                >
                  <RefreshCw size={13} />
                  {testingId === srv.id ? 'Testando...' : 'Testar Conexão SSH'}
                </button>
              </div>
            </div>
        ))}
      </div>

      {showModal && (
        <div className="modal-backdrop">
          <div className="modal">
            <div className="modal-header">
              <h2 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Conectar Nova VPS</h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowModal(false)}
              >
                <X size={15} />
              </button>
            </div>

            <form className="form-grid" onSubmit={(e) => void handleCreate(e)}>
              <div className="field">
                <label>Nome identificador</label>
                <input
                  className="input"
                  placeholder="ex: vps-prod-02"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.75rem' }}>
                <div className="field">
                  <label>Host / IP</label>
                  <input
                    className="input mono"
                    placeholder="177.54.142.90"
                    value={host}
                    onChange={(e) => setHost(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label>Porta SSH</label>
                  <input
                    className="input mono"
                    value={sshPort}
                    onChange={(e) => setSshPort(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div className="field">
                  <label>Usuário SSH</label>
                  <input
                    className="input mono"
                    value={sshUser}
                    onChange={(e) => setSshUser(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Provedor</label>
                  <select
                    className="select"
                    value={provider}
                    onChange={(e) =>
                      setProvider(e.target.value as 'vps_propria' | 'aws' | 'outro')
                    }
                  >
                    <option value="vps_propria">VPS Própria</option>
                    <option value="aws">AWS</option>
                    <option value="outro">Outro Provedor</option>
                  </select>
                </div>
              </div>

              <div className="field">
                <label>Chave Privada SSH (será cifrada no backend)</label>
                <input
                  className="input mono"
                  type="password"
                  placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"
                  defaultValue="wireframe-ssh-key-placeholder"
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.4rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowModal(false)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary">
                  Salvar e Validar VPS
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
