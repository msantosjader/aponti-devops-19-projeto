import { Plus, ShieldAlert } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { FeedbackBanner, type Feedback } from '../components/FeedbackBanner';
import { JobTitlesSection } from '../components/JobTitlesSection';
import { StatusIndicator } from '../components/StatusIndicator';
import { UserFormModal } from '../components/UserFormModal';
import { errorMessage } from '../services/apiClient';
import { platformService } from '../services/platformService';
import type { AuthUser, JobTitle, ManagedUser } from '../types/domain';
import { formatDateTime, formatPhone } from '../utils/format';
import { canManageUsers, getRoleDescription, getRoleLabel } from '../utils/rbac';

interface UsersPageProps {
  user: AuthUser;
}

const RBAC_MATRIX_ROWS = [
  { resource: 'Gerenciar usuários e níveis de acesso', admin: true, dev: false, viewer: false },
  { resource: 'Configurar chave GitHub / GHCR', admin: true, dev: false, viewer: false },
  { resource: 'Cadastrar, editar e excluir VPS', admin: true, dev: false, viewer: false },
  { resource: 'Testar conexão SSH em VPS', admin: true, dev: true, viewer: false },
  {
    resource: 'Criar apps e editar env vars (dev / staging)',
    admin: true,
    dev: true,
    viewer: false,
  },
  { resource: 'Editar env vars e deploy/rollback em prod', admin: true, dev: false, viewer: false },
  {
    resource: 'Disparar deploy / rollback em dev / staging',
    admin: true,
    dev: true,
    viewer: false,
  },
  { resource: 'Consultar logs e trilha de auditoria', admin: true, dev: true, viewer: true },
];

export function UsersPage({ user }: UsersPageProps) {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const isAdmin = canManageUsers(user.role);
  const [loading, setLoading] = useState(isAdmin);
  const [jobTitles, setJobTitles] = useState<JobTitle[]>([]);
  const [editing, setEditing] = useState<ManagedUser | 'new' | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const load = useCallback(
    () =>
      Promise.all([platformService.listManagedUsers(), platformService.listJobTitles()])
        .then(([userList, titleList]) => {
          setUsers(userList);
          setJobTitles(titleList);
        })
        .catch((err: unknown) =>
          setFeedback({ type: 'error', text: errorMessage(err, 'Erro ao listar usuários.') }),
        )
        .finally(() => setLoading(false)),
    [],
  );

  useEffect(() => {
    if (isAdmin) void load();
  }, [isAdmin, load]);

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

  const handleSaved = (saved: ManagedUser) => {
    const isNew = editing === 'new';
    setUsers((prev) =>
      isNew ? [saved, ...prev] : prev.map((u) => (u.id === saved.id ? saved : u)),
    );
    setEditing(null);
    setFeedback({
      type: 'success',
      text: isNew
        ? `${saved.name} já pode pedir o link de acesso com ${saved.email}.`
        : `Dados de ${saved.name} salvos.`,
    });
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
        text: errorMessage(err, 'Erro ao alterar status.'),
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
            Só quem está ativo nesta lista recebe o link de acesso.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setEditing('new')}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg shadow-[0_8px_24px_-6px_rgba(37,99,235,0.7)] transition-all whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus size={15} aria-hidden="true" />
          <span>Novo usuário</span>
        </button>
      </div>

      <FeedbackBanner feedback={feedback} />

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
                  <th className="py-3 px-4">Contato</th>
                  <th className="py-3 px-4">Cargo</th>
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
                      <td className="py-3.5 px-4">
                        <div className="font-mono text-slate-300">{u.email}</div>
                        {u.phone && (
                          <div className="mt-0.5 text-slate-400">{formatPhone(u.phone)}</div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-slate-300">{u.jobTitle?.name ?? '—'}</td>
                      <td className="py-3.5 px-4 text-slate-300 whitespace-nowrap">
                        {getRoleLabel(u.role)}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusIndicator status={u.active ? 'active' : 'revoked'} compact />
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-400">
                        {formatDateTime(u.lastLoginAt, 'nunca')}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setEditing(u)}
                          aria-label={`Editar ${u.name}`}
                          className="mr-4 text-xs font-medium text-blue-400 hover:text-blue-300"
                        >
                          Editar
                        </button>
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

      <JobTitlesSection jobTitles={jobTitles} onChanged={load} />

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

      {editing && (
        <UserFormModal
          user={editing === 'new' ? undefined : editing}
          isSelf={editing !== 'new' && editing.email === user.email}
          jobTitles={jobTitles}
          onSaved={handleSaved}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
