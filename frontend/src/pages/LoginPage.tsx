import {
  Activity,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  GitBranch,
  KeyRound,
  Loader2,
  Mail,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import apontiMark from '../assets/aponti-mark.svg';
import { ThemeToggle } from '../components/ThemeToggle';
import { errorMessage } from '../services/apiClient';
import { platformService } from '../services/platformService';
import type { AuthUser } from '../types/domain';
import { validateEmail } from '../utils/filters';

interface LoginPageProps {
  onAuthenticated: (user: AuthUser) => void;
  initialToken: string | null;
  sessionExpired: boolean;
}

const CAPABILITIES = [
  {
    icon: ShieldCheck,
    title: 'Segredos cifrados e permissões',
    description:
      'Chaves SSH, tokens e variáveis nunca voltam em texto aberto. Acesso separado por perfil (Admin, Dev e Leitor).',
  },
  {
    icon: Activity,
    title: 'Monitoramento via SSH',
    description:
      'CPU, RAM, disco, uptime e versão do Docker lidos direto da sua VPS Linux, sem instalar agentes pesados.',
  },
  {
    icon: RotateCcw,
    title: 'Deploy e rollback em 1 clique',
    description:
      'Logs em tempo real, health check HTTP após subir e reversão imediata para qualquer versão anterior saudável.',
  },
  {
    icon: ClipboardList,
    title: 'Trilha de auditoria',
    description:
      'Histórico de quem subiu, reverteu ou alterou configurações, servidores e variáveis em cada ambiente.',
  },
] as const;

const CI_GATES = [
  {
    label: 'Testes',
    detail: 'pytest (SQLite + PostgreSQL 17) e tsx --test',
  },
  {
    label: 'Segurança',
    detail: 'Gitleaks, Bandit, Semgrep (OWASP) e pip-audit',
  },
  {
    label: 'Infra (opcional)',
    detail: 'OpenTofu validate e ShellCheck para bootstrap de VPS',
  },
  {
    label: 'Produção testada',
    detail: 'Subida, backup e restauração automatizados',
  },
] as const;

export function LoginPage({ onAuthenticated, initialToken, sessionExpired }: LoginPageProps) {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [verifying, setVerifying] = useState(initialToken !== null);
  const [sentMessage, setSentMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!initialToken) return;
    let active = true;
    platformService
      .verifyMagicToken(initialToken)
      .then((user) => {
        if (active) onAuthenticated(user);
      })
      .catch((err: unknown) => {
        if (active) {
          // O token já foi gasto: recarregar a página não deve tentar usá-lo de novo.
          window.history.replaceState({}, '', '/');
          setError(errorMessage(err, 'Falha ao validar link de acesso.'));
          setVerifying(false);
        }
      });
    return () => {
      active = false;
    };
  }, [initialToken, onAuthenticated]);

  const handleRequestLink = async (e: FormEvent) => {
    e.preventDefault();
    const validationError = validateEmail(email);
    if (validationError) {
      setError(validationError);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const { message } = await platformService.requestMagicLink(email.trim());
      setSentMessage(message);
    } catch (err: unknown) {
      setError(errorMessage(err, 'Não foi possível gerar o link de acesso.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#050810] text-slate-100">
      {/* Left: Passwordless Magic Link Auth */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-16 bg-[#070c18] border-r border-blue-950/80 shadow-[12px_0_40px_-14px_rgba(0,0,0,0.9)]">
        <div className="w-full max-w-md mx-auto">
          <div className="flex items-center justify-between gap-3 mb-10">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={apontiMark}
                alt=""
                aria-hidden="true"
                className="w-9 h-9 rounded-lg shrink-0 shadow-[0_8px_20px_-4px_rgba(37,99,235,0.7)]"
              />
              <div className="min-w-0">
                <div className="font-display text-base font-bold tracking-tight text-white">
                  Trilho
                </div>
                <div className="text-xs text-slate-400">
                  Aponti DevOps · Turma 19 · Cliente: Terabits
                </div>
              </div>
            </div>
            <ThemeToggle />
          </div>

          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Acesso corporativo sem senha
          </h1>
          <p className="mt-2 text-sm text-slate-400 leading-relaxed">
            Informe seu e-mail cadastrado para receber um link de acesso temporário.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-6 px-4 py-3 rounded-lg border border-red-500/40 bg-red-950/40 text-sm text-red-300"
            >
              {error}
            </div>
          )}

          {sessionExpired && !error && (
            <div
              role="status"
              className="mt-6 px-4 py-3 rounded-lg border border-amber-500/40 bg-amber-950/40 text-sm text-amber-200"
            >
              Sua sessão expirou. Entre novamente.
            </div>
          )}

          {verifying ? (
            <div role="status" className="mt-7 inline-flex items-center gap-2.5 text-sm text-slate-300">
              <Loader2 size={16} className="animate-spin text-blue-400" aria-hidden="true" />
              <span>Validando o link de acesso...</span>
            </div>
          ) : sentMessage === null ? (
            <form onSubmit={handleRequestLink} className="mt-7 space-y-4" noValidate>
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-sm font-medium text-slate-300 mb-1.5"
                >
                  E-mail corporativo
                </label>
                <div className="relative">
                  <Mail
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError(null);
                    }}
                    onBlur={() => {
                      if (email.trim()) {
                        const validationError = validateEmail(email);
                        if (validationError) setError(validationError);
                      }
                    }}
                    placeholder="nome@terabits.com.br"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm input-dark rounded-lg"
                    aria-describedby="login-email-hint"
                  />
                </div>
                <p id="login-email-hint" className="mt-1.5 text-xs text-slate-500">
                  Use o e-mail liberado pelo administrador. O link expira em poucos minutos.
                </p>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg shadow-[0_8px_24px_-6px_rgba(37,99,235,0.75)] transition-all"
              >
                <span>{submitting ? 'Enviando...' : 'Enviar link de acesso'}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </form>
          ) : (
            <div className="mt-7 p-5 rounded-xl surface-card space-y-4">
              <div className="flex items-start gap-3">
                <KeyRound size={18} className="text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-white">Verifique seu e-mail</p>
                  <p className="mt-1 text-xs text-slate-300 leading-relaxed">{sentMessage}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSentMessage(null)}
                className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white border border-blue-950/80 bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
              >
                Usar outro e-mail
              </button>
            </div>
          )}
          {/* Resumo compacto em telas pequenas */}
          <div className="lg:hidden mt-10 pt-6 border-t border-blue-950/70 space-y-2.5 text-xs text-slate-400">
            <p className="font-medium text-slate-300">
              Deploy centralizado nas suas próprias VPS Linux, sem depender de plataformas pagas por
              serviço.
            </p>
            <div className="flex items-center gap-2 text-blue-400 font-mono">
              <GitBranch size={13} aria-hidden="true" />
              <span>CI/CD: testes, SAST, secret scan e backup validados</span>
            </div>
          </div>
        </div>
      </div>

      {/* Right: Product & CI/CD Overview */}
      <div className="hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between p-8 xl:p-14 bg-[radial-gradient(ellipse_at_top_right,rgba(37,99,235,0.22),transparent_58%),linear-gradient(180deg,#050810_0%,#03050b_100%)]">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-blue-500/30 bg-blue-950/40 text-xs font-medium text-blue-300">
            <GitBranch size={13} aria-hidden="true" />
            <span>Deploy Docker em VPS Linux · CI/CD e segurança integrados</span>
          </div>

          <h2 className="mt-4 font-display text-3xl xl:text-4xl font-bold tracking-tight text-white leading-tight">
            Suba suas aplicações nas suas próprias VPS Linux, sem pagar por PaaS.
          </h2>
          <p className="mt-3 text-sm text-slate-300 leading-relaxed max-w-xl">
            Em vez de pagar por container, tráfego ou usuário em serviços como Render, Heroku ou
            Vercel, você gerencia tudo nas suas VPS com monitoramento SSH, segredos cifrados e
            rollback em 1 clique. O preparo inicial da VPS via OpenTofu (open source) é opcional.
          </p>

          <dl className="mt-6 grid grid-cols-2 gap-3">
            {CAPABILITIES.map(({ icon: Icon, title, description }) => (
              <div key={title} className="p-3.5 rounded-xl surface-card">
                <dt className="text-sm font-semibold text-white flex items-center gap-2">
                  <Icon size={16} className="text-blue-400 shrink-0" aria-hidden="true" />
                  <span>{title}</span>
                </dt>
                <dd className="mt-1 text-xs text-slate-400 leading-relaxed">{description}</dd>
              </div>
            ))}
          </dl>

          <section
            aria-label="Qualidade da plataforma"
            className="mt-5 p-4 rounded-xl border border-emerald-500/20 bg-emerald-950/15"
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <CheckCircle2 size={16} className="text-emerald-400 shrink-0" aria-hidden="true" />
                <span>Qualidade da plataforma</span>
              </h3>
              <span className="text-[11px] font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 rounded-full">
                GitHub Actions
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-400">
              Verificações do próprio Trilho. Os repositórios das suas aplicações não são alterados
              automaticamente.
            </p>

            <ul className="mt-4 grid grid-cols-2 gap-x-5 gap-y-2.5">
              {CI_GATES.map((gate) => (
                <li key={gate.label} className="text-xs leading-relaxed">
                  <span className="font-semibold text-slate-200">{gate.label}:</span>{' '}
                  <span className="text-slate-400">{gate.detail}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <div className="pt-6 border-t border-blue-950/70 flex items-center justify-between gap-4 text-xs text-slate-500 font-mono">
          <span>Aponti DevOps — Turma 19 · Cliente: Terabits</span>
          <a
            href="https://github.com/msantosjader/aponti-devops-19-projeto/tree/develop/infra/terraform#readme"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-slate-400 hover:text-blue-300 transition-colors"
          >
            <span>Guia OpenTofu / VPS</span>
            <ExternalLink size={12} aria-hidden="true" />
          </a>
        </div>
      </div>
    </div>
  );
}
