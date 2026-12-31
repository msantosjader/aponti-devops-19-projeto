import { GitBranch, KeyRound, ShieldAlert } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { FeedbackBanner, type Feedback } from '../components/FeedbackBanner';
import { StatusIndicator } from '../components/StatusIndicator';
import { errorMessage } from '../services/apiClient';
import { platformService } from '../services/platformService';
import type { AuthUser, GitHubIntegration, GitHubRepoOption } from '../types/domain';
import { formatDateTime } from '../utils/format';
import { canConfigureIntegrations, getRoleLabel } from '../utils/rbac';

interface IntegrationsPageProps {
  user: AuthUser;
}

export function IntegrationsPage({ user }: IntegrationsPageProps) {
  const [integration, setIntegration] = useState<GitHubIntegration | null>(null);
  const [repos, setRepos] = useState<GitHubRepoOption[]>([]);
  const [organization, setOrganization] = useState('');
  const [token, setToken] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const isAdmin = canConfigureIntegrations(user.role);

  useEffect(() => {
    if (!isAdmin) return;
    platformService
      .getGitHubIntegration()
      .then(async (gh) => {
        setIntegration(gh);
        setOrganization(gh.organization);
        if (gh.status === 'connected') setRepos(await platformService.listGitHubRepos());
      })
      .catch((err: unknown) =>
        setFeedback({ type: 'error', text: errorMessage(err, 'Erro ao carregar a integração.') }),
      );
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <div className="p-8 rounded-xl border border-amber-500/35 bg-amber-950/35 space-y-2 max-w-xl">
        <div className="flex items-center gap-2 text-amber-300 font-semibold text-sm">
          <ShieldAlert size={18} aria-hidden="true" />
          <span>Configuração exclusiva de gestores Admin (RF02)</span>
        </div>
        <p className="text-xs text-amber-200/80 leading-relaxed">
          Seu perfil ({getRoleLabel(user.role)}) não tem permissão para alterar credenciais do
          GitHub ou GHCR.
        </p>
      </div>
    );
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!organization.trim()) {
      setFeedback({ type: 'error', text: 'Informe o nome da organização ou conta GitHub.' });
      return;
    }
    if (!token.trim() || token.trim().length < 12) {
      setFeedback({
        type: 'error',
        text: 'Informe um Personal Access Token (PAT) válido com escopos repo e read:packages.',
      });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const updated = await platformService.saveGitHubIntegration({
        organization,
        token,
      });
      setIntegration(updated);
      setToken('');
      const refreshedRepos = await platformService.listGitHubRepos();
      setRepos(refreshedRepos);
      setFeedback({
        type: 'success',
        text: `Integração com github.com/${updated.organization} validada e PAT cifrado com sucesso.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: errorMessage(err, 'Erro ao salvar credencial GitHub.'),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-white">
          Integração GitHub & GHCR
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Credencial corporativa usada para listar repositórios/branches via GitHub API e autenticar{' '}
          <code className="font-mono text-xs text-blue-300">docker login ghcr.io</code> nas VPS.
        </p>
      </div>

      <FeedbackBanner feedback={feedback} />

      {/* Current Integration Card + Update Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 rounded-xl surface-card p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <KeyRound size={18} className="text-blue-400" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-white">Credencial Ativa</h2>
            </div>
            {integration && <StatusIndicator status={integration.status} compact />}
          </div>

          {integration?.status === 'disconnected' && (
            <p className="text-xs text-slate-400 border-t border-blue-950/75 pt-4">
              Nenhuma credencial salva. Sem ela não é possível cadastrar aplicações nem fazer
              deploy.
            </p>
          )}
          {integration?.status === 'connected' && (
            <dl className="space-y-3 text-xs border-t border-blue-950/75 pt-4">
              <div>
                <dt className="text-slate-400">Organização GitHub</dt>
                <dd className="mt-0.5 font-mono text-sm font-semibold text-white">
                  {integration.organization}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Token mascarado (nunca exposto em texto aberto)</dt>
                <dd className="mt-0.5 font-mono text-blue-300 break-all">
                  {integration.tokenMasked}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Escopos validados</dt>
                <dd className="mt-0.5 font-mono text-slate-300">
                  {integration.scopes.join(' · ')}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Última atualização</dt>
                <dd className="mt-0.5 font-mono text-slate-400 tabular-nums">
                  {formatDateTime(integration.updatedAt)} por {integration.updatedBy ?? '—'}
                </dd>
              </div>
            </dl>
          )}
        </section>

        <section className="lg:col-span-7 rounded-xl surface-card p-6">
          <h2 className="font-display text-base font-semibold text-white">
            Atualizar Organização ou Token do GitHub
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Use um token clássico (<code className="font-mono">ghp_</code>) com os escopos{' '}
            <code className="font-mono text-blue-300">repo</code> e{' '}
            <code className="font-mono text-blue-300">read:packages</code>. O GitHub não aceita
            tokens fine-grained para baixar imagens do GHCR.
          </p>

          <form onSubmit={handleSave} className="mt-5 space-y-4" noValidate>
            <div>
              <label htmlFor="gh-org" className="block text-xs font-medium text-slate-300 mb-1">
                Organização ou usuário GitHub
              </label>
              <input
                id="gh-org"
                type="text"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="terabits-software"
                className="w-full px-3 py-2 text-sm font-mono input-dark rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="gh-pat" className="block text-xs font-medium text-slate-300 mb-1">
                Novo Token de Acesso Pessoal (PAT)
              </label>
              <input
                id="gh-pat"
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="ghp_..."
                className="w-full px-3 py-2 text-sm font-mono input-dark rounded-lg"
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg shadow-[0_8px_24px_-6px_rgba(37,99,235,0.7)] transition-all"
              >
                {saving ? 'Validando e cifrando...' : 'Validar e salvar credencial'}
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Synced Repositories Table */}
      <section className="rounded-xl surface-card overflow-hidden">
        <div className="px-5 py-4 border-b border-blue-950/75">
          <h2 className="font-display text-base font-semibold text-white">
            Repositórios Acessíveis via GitHub API
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Disponíveis automaticamente ao cadastrar novas aplicações.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-blue-950/75 bg-[#070d1b] text-[11px] font-medium text-slate-400">
                <th className="py-2.5 px-5">Repositório</th>
                <th className="py-2.5 px-4">Branches</th>
                <th className="py-2.5 px-5">Imagem GHCR Sugerida</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-blue-950/50 text-xs font-mono">
              {repos.map((repo) => (
                <tr key={repo.fullName} className="hover:bg-blue-950/20">
                  <td className="py-3 px-5 font-semibold text-white">{repo.fullName}</td>
                  <td className="py-3 px-4 text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <GitBranch size={12} className="text-blue-400 shrink-0" aria-hidden="true" />
                      {repo.branches.join(' · ')}
                    </span>
                  </td>
                  <td className="py-3 px-5 text-blue-300/90">{repo.suggestedImage}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
