import { ArrowRight, KeyRound, Mail, ShieldCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import apontiMark from '../assets/aponti-mark.svg';
import { platformService } from '../services/platformService';
import type { AuthUser } from '../types/domain';
import { validateEmail } from '../utils/filters';

interface LoginPageProps {
  onAuthenticated: (user: AuthUser) => void;
  initialToken?: string | null;
}

const QUICK_PROFILES = [
  {
    name: 'Jader Santos',
    email: 'jader@terabits.com.br',
    roleLabel: 'Admin (Gestor)',
    scope: 'Acesso total, produção e configurações',
  },
  {
    name: 'Walisson Oliveira',
    email: 'walisson@terabits.com.br',
    roleLabel: 'Developer',
    scope: 'Deploy dev/staging e testes SSH',
  },
  {
    name: 'Suporte Terabits',
    email: 'suporte@terabits.com.br',
    roleLabel: 'Viewer',
    scope: 'Leitura de logs, VPS e auditoria',
  },
];

export function LoginPage({ onAuthenticated, initialToken }: LoginPageProps) {
  const [email, setEmail] = useState('jader@terabits.com.br');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [magicStep, setMagicStep] = useState<{
    message: string;
    token?: string;
    email: string;
  } | null>(null);

  useEffect(() => {
    if (!initialToken) return;
    let active = true;
    setSubmitting(true);
    platformService
      .verifyMagicToken(initialToken)
      .then((user) => {
        if (active) onAuthenticated(user);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Falha ao validar link de acesso.');
          setSubmitting(false);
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
      const res = await platformService.requestMagicLink(email);
      setMagicStep({
        message: res.message,
        token: res.devMagicToken,
        email: email.trim().toLowerCase(),
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Não foi possível gerar o link de acesso.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyDevToken = async () => {
    if (!magicStep) return;
    setError(null);
    setSubmitting(true);
    try {
      const user = await platformService.verifyMagicToken(
        magicStep.token ?? 'dev-token',
        magicStep.email,
      );
      onAuthenticated(user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Token expirado ou inválido.');
      setSubmitting(false);
    }
  };

  const handleQuickProfile = async (profileEmail: string) => {
    setError(null);
    setSubmitting(true);
    try {
      const user = await platformService.loginQuickProfile(profileEmail);
      onAuthenticated(user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao iniciar sessão.');
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#050810] text-slate-100">
      {/* Left: Passwordless Magic Link Auth */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-16 bg-[#070c18] border-r border-blue-950/80 shadow-[12px_0_40px_-14px_rgba(0,0,0,0.9)]">
        <div className="w-full max-w-md mx-auto">
          <div className="flex items-center gap-3 mb-10">
            <img
              src={apontiMark}
              alt=""
              aria-hidden="true"
              className="w-9 h-9 rounded-lg shrink-0 shadow-[0_8px_20px_-4px_rgba(37,99,235,0.7)]"
            />
            <div>
              <div className="font-display text-base font-bold tracking-tight text-white">
                Aponti Deploy
              </div>
              <div className="text-xs text-slate-400">Terabits Soluções em Tecnologia</div>
            </div>
          </div>

          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Acesso corporativo sem senha
          </h1>
          <p className="mt-2 text-sm text-slate-400 leading-relaxed">
            Informe seu e-mail corporativo autorizado para receber um Magic Link temporário com
            emissão de sessão JWT e permissões RBAC.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-6 px-4 py-3 rounded-lg border border-red-500/40 bg-red-950/40 text-sm text-red-300"
            >
              {error}
            </div>
          )}

          {!magicStep ? (
            <form onSubmit={handleRequestLink} className="mt-7 space-y-4" noValidate>
              <div>
                <label htmlFor="login-email" className="block text-sm font-medium text-slate-300 mb-1.5">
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
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nome@terabits.com.br"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm input-dark rounded-lg"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg shadow-[0_8px_24px_-6px_rgba(37,99,235,0.75)] transition-all"
              >
                <span>{submitting ? 'Gerando Magic Link...' : 'Enviar link de acesso'}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </form>
          ) : (
            <div className="mt-7 p-5 rounded-xl surface-card space-y-4">
              <div className="flex items-start gap-3">
                <KeyRound size={18} className="text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-white">Magic Link pronto</p>
                  <p className="mt-1 text-xs text-slate-300 leading-relaxed">{magicStep.message}</p>
                </div>
              </div>

              {magicStep.token && (
                <div className="p-3 rounded-lg bg-[#04070e] border border-blue-950/80 text-blue-300 font-mono text-xs break-all">
                  /auth/verify?token={magicStep.token}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={handleVerifyDevToken}
                  disabled={submitting}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg shadow-[0_6px_20px_-6px_rgba(37,99,235,0.65)] transition-colors whitespace-nowrap"
                >
                  <span>{submitting ? 'Validando JWT...' : 'Confirmar link e entrar'}</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMagicStep(null);
                    setError(null);
                  }}
                  className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white border border-blue-950/80 bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  Trocar e-mail
                </button>
              </div>
            </div>
          )}

          {/* Quick RBAC Profile Switcher */}
          <div className="mt-10 pt-6 border-t border-blue-950/75">
            <div className="text-xs font-medium text-slate-400 mb-3">
              Acesso rápido por perfil RBAC (ambiente local)
            </div>
            <div className="space-y-2.5">
              {QUICK_PROFILES.map((profile) => (
                <button
                  key={profile.email}
                  type="button"
                  disabled={submitting}
                  onClick={() => handleQuickProfile(profile.email)}
                  className="w-full text-left px-4 py-3 rounded-xl surface-card-interactive flex items-center justify-between gap-3 disabled:opacity-60"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-100 truncate">
                      {profile.name}{' '}
                      <span className="text-slate-600 font-normal" aria-hidden="true">
                        ·
                      </span>{' '}
                      <span className="text-blue-400 font-medium">{profile.roleLabel}</span>
                    </div>
                    <div className="text-xs text-slate-400 truncate mt-0.5">{profile.scope}</div>
                  </div>
                  <ArrowRight size={15} className="text-blue-400 shrink-0" aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Right: Architectural Overview */}
      <div className="hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between p-12 xl:p-16 bg-[radial-gradient(ellipse_at_top_right,rgba(37,99,235,0.22),transparent_58%),linear-gradient(180deg,#050810_0%,#03050b_100%)]">
        <div className="max-w-xl">
          <div className="text-xs font-mono text-blue-400">
            aponti-devops-19-projeto · FastAPI + Docker + GHCR + Terraform
          </div>
          <h2 className="mt-4 font-display text-3xl xl:text-4xl font-bold tracking-tight text-white leading-tight">
            Deploy automatizado em múltiplas VPS Ubuntu sem custo de nuvem proprietária.
          </h2>
          <p className="mt-4 text-sm text-slate-300 leading-relaxed">
            Centralize aplicações conteinerizadas, telemetria SSH sem agente, variáveis cifradas em
            repouso e rollback em 1 clique com trilha completa de auditoria.
          </p>

          <dl className="mt-10 grid grid-cols-1 gap-4">
            <div className="p-5 rounded-xl surface-card">
              <dt className="text-sm font-semibold text-white flex items-center gap-2">
                <ShieldCheck size={16} className="text-blue-400" aria-hidden="true" />
                <span>Segredos cifrados & RBAC granular</span>
              </dt>
              <dd className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                Chaves SSH, PAT GitHub/GHCR e variáveis secretas nunca retornam em texto aberto.
                Produção protegida exclusivamente para gestores Admin.
              </dd>
            </div>
            <div className="p-5 rounded-xl surface-card">
              <dt className="text-sm font-semibold text-white">
                01. Telemetria SSH direta em Ubuntu 24.04 LTS
              </dt>
              <dd className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                Monitoramento de CPU, RAM, disco, uptime, atualizações de segurança e versões Docker
                Engine / Compose sem instalar agentes pesados.
              </dd>
            </div>
            <div className="p-5 rounded-xl surface-card">
              <dt className="text-sm font-semibold text-white">
                02. Deploy assíncrono com validação de Health Check
              </dt>
              <dd className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                Acompanhamento de logs em tempo real via polling e reversão imediata para qualquer
                release anterior com HTTP 200 OK.
              </dd>
            </div>
          </dl>
        </div>

        <div className="pt-8 border-t border-blue-950/70 flex items-center justify-between text-xs text-slate-500 font-mono">
          <span>Terabits Soluções em Tecnologia</span>
          <span>React + TypeScript · FastAPI /api/v1</span>
        </div>
      </div>
    </div>
  );
}
