import { CheckCircle2, Lock, Mail, Send, ShieldCheck, Terminal } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { platformService } from '../services/platformService';

interface LoginPageProps {
  onLogin: (email: string) => Promise<void>;
}

export function LoginPage({ onLogin }: LoginPageProps) {
  const [email, setEmail] = useState('jader@terabits.com.br');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleRequestLink = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setLoading(true);
    try {
      const res = await platformService.requestMagicLink(email.trim());
      setSentTo(res.sentTo);
    } finally {
      setLoading(false);
    }
  };

  const handleSimulateClick = async () => {
    if (!sentTo) return;
    setLoading(true);
    try {
      await onLogin(sentTo);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
          <div className="brand-icon" style={{ width: 42, height: 42 }}>
            <Terminal size={22} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Aponti Deploy</h1>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Plataforma de Deploy &amp; Rollback — Terabits
            </p>
          </div>
        </div>

        {!sentTo ? (
          <form className="form-grid" onSubmit={(e) => void handleRequestLink(e)}>
            <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
              Informe seu e-mail autorizado para receber um <strong>Magic Link</strong> de acesso
              sem senha.
            </p>

            <div className="field">
              <label>E-mail corporativo</label>
              <input
                className="input"
                type="email"
                placeholder="nome@terabits.com.br"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: '100%', padding: '0.72rem 1rem' }}
              disabled={loading}
            >
              <Send size={16} />
              {loading ? 'Enviando Magic Link...' : 'Enviar Magic Link'}
            </button>
          </form>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div
              style={{
                background: 'var(--success-dim)',
                border: '1px solid rgba(16, 185, 129, 0.3)',
                borderRadius: 'var(--radius-sm)',
                padding: '0.85rem',
                fontSize: '0.85rem',
                display: 'flex',
                gap: '0.6rem',
                alignItems: 'flex-start',
              }}
            >
              <CheckCircle2 size={18} color="#10b981" style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>Magic Link enviado!</strong>
                <div style={{ color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                  Enviamos um link de acesso único (expira em 15 min) para{' '}
                  <span className="mono">{sentTo}</span>.
                </div>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', padding: '0.72rem 1rem' }}
              onClick={() => void handleSimulateClick()}
              disabled={loading}
            >
              <Mail size={16} />
              {loading ? 'Validando token...' : 'Simular abertura do Magic Link'}
            </button>

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setSentTo(null)}
            >
              Usar outro e-mail
            </button>
          </div>
        )}

        <div
          style={{
            borderTop: '1px solid var(--border-subtle)',
            paddingTop: '1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.45rem',
            fontSize: '0.78rem',
            color: 'var(--text-muted)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <ShieldCheck size={14} color="#10b981" />
            <span>Acesso sem senha via Magic Link + whitelist de e-mails (RF01)</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Lock size={14} color="#38bdf8" />
            <span>Conexão com GitHub/GHCR gerenciada pelo Admin após o login</span>
          </div>
        </div>
      </div>
    </div>
  );
}
