import { Plus, ShieldAlert, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { StatusIndicator } from '../components/StatusIndicator';
import { platformService } from '../services/platformService';
import type { AuthUser, ManagedUser, UserRole } from '../types/domain';
import { validateEmail } from '../utils/filters';
import { canManageUsers, getRoleDescription, getRoleLabel } from '../utils/rbac';

interface UsersPageProps {
  user: AuthUser;
}

const RBAC_MATRIX_ROWS = [
  { resource: 'Gerenciar usuários e níveis de acesso', admin: true, dev: false, viewer: false },
  { resource: 'Configurar chave GitHub / GHCR', admin: true, dev: false, viewer: false },
  { resource: 'Cadastrar VPS e gerar planos Terraform', admin: true, dev: false, viewer: false },
  { resource: 'Testar conexão SSH em VPS', admin: true, dev: true, viewer: false },
  { resource: 'Criar apps e editar env vars (dev / staging)', admin: true, dev: true, viewer: false },
  { resource: 'Editar env vars e deploy/rollback em prod', admin: true, dev: false, viewer: false },
  { resource: 'Disparar deploy / rollback em dev / staging', admin: true, dev: true, viewer: false },
  { resource: 'Consultar logs e trilha de auditoria', admin: true, dev: true, viewer: true },
];

export function UsersPage({ user }: UsersPageProps) {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('developer');
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const isAdmin = canManageUsers(user.role);

  useEffect(() => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    platformService
      .listManagedUsers()
      .then(setUsers)
      .finally(() => setLoading(false));
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <div className="p-8 rounded-xl border border-amber-500/35 bg-amber-950/35 space-y-2 max-w-xl">
        <div className="flex items-center gap-2 text-amber-300 font-semibold text-sm">
          <ShieldAlert size={18} aria-hidden="true" />
          <span>Acesso restrito a administradores (RBAC)</span>
        </div>
        <p className="text-xs text-amber-200/80 leading-relaxed">
          Seu perfil atual ({getRoleLabel(user.role)}) não possui permissão para gerenciar contas
          corporativas ou permissões de acesso.
        </p>
      </div>
    );
  }

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || name.trim().length < 2) {
      setFormError('Informe o nome completo do colaborador.');
      return;
    }
    const emailErr = validateEmail(email);
    if (emailErr) {
      setFormError(emailErr);
      return;
    }

    setFormError(null);
    try {
      const created = await platformService.createManagedUser({ name, email, role });
      setUsers((prev) => [created, ...prev]);
      setModalOpen(false);
      setName('');
      setEmail('');
      setRole('developer');
      setFeedback({
        type: 'success',
        text: `Usuário ${created.name} (${created.email}) autorizado com perfil ${getRoleLabel(created.role)}.`,
      });
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Erro ao cadastrar usuário.');
    }
  };

  const handleRoleChange = async (target: ManagedUser, nextRole: UserRole) => {
    try {
      const updated = await platformService.updateManagedUser(target.id, { role: nextRole });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setFeedback({
        type: 'success',
        text: `Perfil de ${updated.name} atualizado para ${getRoleLabel(updated.role)}.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao atualizar perfil.',
      });
    }
  };

  const handleToggleActive = async (target: ManagedUser) => {
    try {
      const updated = await platformService.updateManagedUser(target.id, {
        active: !target.active,
      });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setFeedback({
        type: 'success',
        text: updated.active
          ? `Acesso de ${updated.email} reativado.`
          : `Acesso de ${updated.email} revogado imediatamente.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao alterar status.',
      });
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white">
            Usuários & Controle de Acesso (RBAC)
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Apenas e-mails corporativos ativos desta lista conseguem receber Magic Link de acesso.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setFormError(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg shadow-[0_8px_24px_-6px_rgba(37,99,235,0.7)] transition-all whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus size={15} aria-hidden="true" />
          <span>Novo Usuário</span>
        </button>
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

      {/* Users Table */}
      <section className="rounded-xl surface-card overflow-hidden">
        {loading ? (
          <div className="h-56 animate-pulse" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-blue-950/75 bg-[#070d1b] text-[11px] font-medium text-slate-400">
                  <th className="py-3 px-5">Colaborador</th>
                  <th className="py-3 px-4">E-mail Corporativo</th>
                  <th className="py-3 px-4">Perfil RBAC</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Último Login</th>
                  <th className="py-3 px-5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-blue-950/50 text-xs">
                {users.map((u) => {
                  const isSelf = u.email.toLowerCase() === user.email.toLowerCase();
                  return (
                    <tr key={u.id} className="hover:bg-blue-950/20 transition-colors">
                      <td className="py-3.5 px-5 font-semibold text-white">
                        {u.name}
                        {isSelf && <span className="ml-2 text-blue-400 font-normal">(você)</span>}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-300">{u.email}</td>
                      <td className="py-3.5 px-4">
                        <select
                          aria-label={`Perfil de ${u.name}`}
                          value={u.role}
                          disabled={isSelf}
                          onChange={(e) => handleRoleChange(u, e.target.value as UserRole)}
                          className="px-2.5 py-1 text-xs input-dark rounded-md disabled:opacity-50"
                        >
                          <option value="admin">Admin (Gestor)</option>
                          <option value="developer">Developer</option>
                          <option value="viewer">Viewer</option>
                        </select>
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusIndicator status={u.active ? 'active' : 'revoked'} compact />
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-400">
                        {u.lastLoginAt}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => handleToggleActive(u)}
                          className={`text-xs font-medium disabled:opacity-40 disabled:cursor-not-allowed ${
                            u.active
                              ? 'text-red-400 hover:text-red-300'
                              : 'text-blue-400 hover:text-blue-300'
                          }`}
                        >
                          {u.active ? 'Revogar acesso' : 'Reativar'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* RBAC Reference Matrix */}
      <section className="rounded-xl surface-card overflow-hidden">
        <div className="px-5 py-4 border-b border-blue-950/75">
          <h2 className="font-display text-base font-semibold text-white">
            Matriz de Permissões Aplicada (RF01)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">{getRoleDescription('admin')}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-blue-950/75 bg-[#070d1b] text-[11px] font-medium text-slate-400">
                <th className="py-2.5 px-5">Recurso / Ação</th>
                <th className="py-2.5 px-4 text-center">Admin</th>
                <th className="py-2.5 px-4 text-center">Developer</th>
                <th className="py-2.5 px-5 text-center">Viewer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-blue-950/50 text-xs">
              {RBAC_MATRIX_ROWS.map((row) => (
                <tr key={row.resource} className="hover:bg-blue-950/15">
                  <td className="py-3 px-5 text-slate-200">{row.resource}</td>
                  <td className="py-3 px-4 text-center font-medium text-emerald-400">
                    {row.admin ? 'Permitido' : 'Bloqueado'}
                  </td>
                  <td
                    className={`py-3 px-4 text-center font-medium ${
                      row.dev ? 'text-emerald-400' : 'text-slate-600'
                    }`}
                  >
                    {row.dev ? 'Permitido' : 'Bloqueado'}
                  </td>
                  <td
                    className={`py-3 px-5 text-center font-medium ${
                      row.viewer ? 'text-emerald-400' : 'text-slate-600'
                    }`}
                  >
                    {row.viewer ? 'Permitido' : 'Bloqueado'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal: Novo Usuário */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-user-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-xl surface-modal">
            <div className="flex items-center justify-between px-6 py-4 border-b border-blue-950/80">
              <h2 id="new-user-title" className="font-display text-base font-semibold text-white">
                Autorizar Novo Colaborador
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-slate-800/80"
                aria-label="Fechar cadastro de usuário"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="p-6 space-y-4" noValidate>
              {formError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-lg border border-red-500/40 bg-red-950/40 text-xs text-red-200"
                >
                  {formError}
                </div>
              )}

              <div>
                <label htmlFor="usr-name" className="block text-xs font-medium text-slate-300 mb-1">
                  Nome completo
                </label>
                <input
                  id="usr-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ana Carolina"
                  className="w-full px-3 py-2 text-sm input-dark rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="usr-email" className="block text-xs font-medium text-slate-300 mb-1">
                  E-mail corporativo
                </label>
                <input
                  id="usr-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ana@terabits.com.br"
                  className="w-full px-3 py-2 text-sm font-mono input-dark rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="usr-role" className="block text-xs font-medium text-slate-300 mb-1">
                  Perfil de acesso (RBAC)
                </label>
                <select
                  id="usr-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 text-sm input-dark rounded-lg"
                >
                  <option value="admin">Admin (Gestor)</option>
                  <option value="developer">Developer</option>
                  <option value="viewer">Viewer</option>
                </select>
                <p className="mt-1 text-xs text-slate-400">{getRoleDescription(role)}</p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-blue-950/75">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg shadow-[0_6px_20px_-6px_rgba(37,99,235,0.65)]"
                >
                  Autorizar usuário
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
