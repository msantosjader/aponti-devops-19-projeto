import { CheckCircle2, KeyRound, RefreshCw, Shield } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { platformService } from '../services/platformService';
import type { GitHubIntegration } from '../types/domain';

export function IntegrationsPage() {
  const [integration, setIntegration] = useState<GitHubIntegration | null>(null);
  const [organization, setOrganization] = useState('');
  const [token, setToken] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    let active = true;
    void platformService.getGitHubIntegration().then((data) => {
      if (!active) return;
      setIntegration(data);
      setOrganization(data.organization);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!organization.trim() || !token.trim()) return;
    setSaving(true);
    setSavedNotice(false);
    const updated = await platformService.saveGitHubIntegration({
      organization: organization.trim(),
      token: token.trim(),
    });
    setIntegration(updated);
    setToken('');
    setSaving(false);
    setSavedNotice(true);
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Integrações GitHub &amp; GHCR (Admin)</h1>
          <p className="page-desc">
            Configure a chave (PAT / Fine-grained Token) usada pela plataforma para listar
            repositórios e autenticar pulls no GHCR.
          </p>
        </div>
      </div>

      <div className="card-grid">
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <div className="brand-icon">
                <KeyRound size={17} />
              </div>
              <div>
                <div style={{ fontWeight: 700 }}>Conexão GitHub (Organização)</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  Credencial central gerenciada pelo Admin
                </div>
              </div>
            </div>
            <span className="badge badge-success">
              <CheckCircle2 size={13} />
              {integration?.status === 'connected' ? 'Conectado' : 'Desconectado'}
            </span>
          </div>

          {integration && (
            <div
              style={{
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-sm)',
                padding: '0.85rem',
                display: 'grid',
                gap: '0.45rem',
                fontSize: '0.82rem',
              }}
            >
              <div>
                <span style={{ color: 'var(--text-muted)' }}>Organização:</span>{' '}
                <strong className="mono">{integration.organization}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)' }}>Token ativo:</span>{' '}
                <span className="mono">{integration.tokenMasked}</span>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)' }}>Escopos:</span>{' '}
                <span className="mono">{integration.scopes.join(', ')}</span>
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Atualizado {integration.updatedAt} por {integration.updatedBy}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            <Shield size={14} color="#38bdf8" />
            <span>A chave é cifrada no backend e nunca retorna em texto aberto após salva.</span>
          </div>
        </div>

        <div className="card">
          <h2 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '0.85rem' }}>
            Atualizar Chave GitHub
          </h2>

          <form className="form-grid" onSubmit={(e) => void handleSave(e)}>
            <div className="field">
              <label>Organização ou Usuário GitHub</label>
              <input
                className="input mono"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="terabits-software"
                required
              />
            </div>

            <div className="field">
              <label>Personal Access Token (PAT / Fine-grained)</label>
              <input
                className="input mono"
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="github_pat_..."
                required
              />
            </div>

            {savedNotice && (
              <div style={{ fontSize: '0.8rem', color: 'var(--success)' }}>
                Chave validada e salva com sucesso (simulação).
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                <RefreshCw size={14} />
                {saving ? 'Validando chave...' : 'Salvar e Testar Conexão'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}
