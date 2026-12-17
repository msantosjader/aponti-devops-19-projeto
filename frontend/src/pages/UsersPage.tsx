import { Plus, Shield, UserCheck, UserX, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { platformService } from '../services/platformService';
import type { ManagedUser, UserRole } from '../types/domain';

const roleLabels: Record<UserRole, string> = {
  admin: 'Gestor / Admin',
  developer: 'Desenvolvedor',
  viewer: 'Visualizador',
};

export function UsersPage() {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('developer');

  const refresh = async () => {
    const list = await platformService.listUsers();
    setUsers(list);
  };

  useEffect(() => {
    let active = true;
    void platformService.listUsers().then((list) => {
      if (active) setUsers(list);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    await platformService.createUser({ name, email, role });
    setName('');
    setEmail('');
    setRole('developer');
    setShowModal(false);
    await refresh();
  };

  const handleRoleChange = async (userId: string, nextRole: UserRole) => {
    await platformService.updateUserRole(userId, nextRole);
    await refresh();
  };

  const handleToggleActive = async (userId: string) => {
    await platformService.toggleUserActive(userId);
    await refresh();
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Usuários &amp; Níveis de Acesso (Admin)</h1>
          <p className="page-desc">
            Cadastre quem pode acessar o painel via Magic Link e defina o nível de permissão.
          </p>
        </div>

        <button type="button" className="btn btn-primary" onClick={() => setShowModal(true)}>
          <Plus size={16} />
          Novo Usuário
        </button>
      </div>

      <div className="kpi-grid">
        <div className="card">
          <div className="kpi-label">
            <span>Gestor / Admin</span>
            <Shield size={15} color="#38bdf8" />
          </div>
          <div className="kpi-hint" style={{ marginTop: '0.45rem' }}>
            Gerencia usuários, chaves GitHub/GHCR, VPS, variáveis e deploys em produção.
          </div>
        </div>
        <div className="card">
          <div className="kpi-label">
            <span>Desenvolvedor</span>
            <Shield size={15} color="#10b981" />
          </div>
          <div className="kpi-hint" style={{ marginTop: '0.45rem' }}>
            Executa deploys, rollbacks, consulta logs e edita variáveis em dev/staging.
          </div>
        </div>
        <div className="card">
          <div className="kpi-label">
            <span>Visualizador</span>
            <Shield size={15} color="#94a3b8" />
          </div>
          <div className="kpi-hint" style={{ marginTop: '0.45rem' }}>
            Acesso somente leitura ao status de VPS, aplicações, deploys e logs.
          </div>
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Nome</th>
              <th>E-mail (Magic Link)</th>
              <th>Nível de Acesso</th>
              <th>Status</th>
              <th>Último Acesso</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {users.map((usr) => (
              <tr key={usr.id}>
                <td>
                  <strong>{usr.name}</strong>
                </td>
                <td className="mono" style={{ color: 'var(--text-secondary)' }}>
                  {usr.email}
                </td>
                <td>
                  <select
                    className="select"
                    style={{ width: 175, padding: '0.35rem 0.55rem', fontSize: '0.8rem' }}
                    value={usr.role}
                    onChange={(e) => void handleRoleChange(usr.id, e.target.value as UserRole)}
                  >
                    <option value="admin">{roleLabels.admin}</option>
                    <option value="developer">{roleLabels.developer}</option>
                    <option value="viewer">{roleLabels.viewer}</option>
                  </select>
                </td>
                <td>
                  {usr.active ? (
                    <span className="badge badge-success">Ativo</span>
                  ) : (
                    <span className="badge badge-danger">Bloqueado</span>
                  )}
                </td>
                <td className="mono" style={{ color: 'var(--text-muted)' }}>
                  {usr.lastLoginAt}
                </td>
                <td style={{ textAlign: 'right' }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${usr.active ? 'btn-danger-outline' : 'btn-secondary'}`}
                    onClick={() => void handleToggleActive(usr.id)}
                  >
                    {usr.active ? <UserX size={13} /> : <UserCheck size={13} />}
                    {usr.active ? 'Revogar' : 'Reativar'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="modal-backdrop">
          <div className="modal">
            <div className="modal-header">
              <h2 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Cadastrar Usuário</h2>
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
                <label>Nome completo</label>
                <input
                  className="input"
                  placeholder="ex: Maria Silva"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label>E-mail autorizado para Magic Link</label>
                <input
                  className="input"
                  type="email"
                  placeholder="maria@terabits.com.br"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label>Nível de Acesso</label>
                <select
                  className="select"
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                >
                  <option value="admin">Gestor / Admin</option>
                  <option value="developer">Desenvolvedor</option>
                  <option value="viewer">Visualizador</option>
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowModal(false)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary">
                  Criar Usuário
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
