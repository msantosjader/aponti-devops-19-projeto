import { KeyRound, Lock, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { errorMessage } from '../services/apiClient';
import { platformService } from '../services/platformService';
import type { EnvVarItem, EnvironmentName } from '../types/domain';
import { validateEnvVarInput } from '../utils/filters';
import { formatDateTime } from '../utils/format';
import { ConfirmDialog } from './ConfirmDialog';

interface EnvVarsSectionProps {
  appId: string;
  environment: EnvironmentName;
  canEdit: boolean;
}

export function EnvVarsSection({ appId, environment, canEdit }: EnvVarsSectionProps) {
  const [envVars, setEnvVars] = useState<EnvVarItem[] | null>(null);
  const [envKey, setEnvKey] = useState('');
  const [envValue, setEnvValue] = useState('');
  const [envSecret, setEnvSecret] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<EnvVarItem | null>(null);

  useEffect(() => {
    let active = true;
    platformService.listEnvVars(appId, environment).then(
      (list) => active && setEnvVars(list),
      (err: unknown) => active && setError(errorMessage(err, 'Erro ao listar as variáveis.')),
    );
    return () => {
      active = false;
    };
  }, [appId, environment]);

  const handleSaveEnvVar = async (e: FormEvent) => {
    e.preventDefault();
    const invalid = validateEnvVarInput(envKey, envValue);
    if (invalid) {
      setError(invalid);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const saved = await platformService.saveEnvVar(appId, environment, {
        key: envKey.trim(),
        value: envValue,
        isSecret: envSecret,
      });
      setEnvVars((prev) => [saved, ...(prev ?? []).filter((v) => v.key !== saved.key)]);
      setEnvKey('');
      setEnvValue('');
      setEnvSecret(true);
    } catch (err: unknown) {
      setError(errorMessage(err, 'Erro ao salvar variável.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-xl surface-card overflow-hidden">
      <div className="px-5 py-4 border-b border-blue-950/75 flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-white">
            Variáveis de Ambiente (<span className="font-mono uppercase">{environment}</span>)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Valem a partir do próximo deploy. Para trocar um valor, salve de novo com a mesma chave.
          </p>
        </div>
        <KeyRound size={16} className="text-blue-400 shrink-0" aria-hidden="true" />
      </div>

      {/* Add Variable Form */}
      {canEdit && (
        <form
          onSubmit={handleSaveEnvVar}
          className="p-5 bg-[#070d1b] border-b border-blue-950/75 space-y-3"
          noValidate
        >
          {error && (
            <div role="alert" className="text-xs text-red-400 font-medium">
              {error}
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-4">
              <label htmlFor="env-key" className="block text-xs font-medium text-slate-300 mb-1">
                Chave (KEY)
              </label>
              <input
                id="env-key"
                type="text"
                value={envKey}
                onChange={(e) => setEnvKey(e.target.value.toUpperCase())}
                placeholder="PIX_WEBHOOK_SECRET"
                className="w-full px-3 py-2 text-xs font-mono input-dark rounded-lg"
              />
            </div>
            <div className="md:col-span-4">
              <label htmlFor="env-val" className="block text-xs font-medium text-slate-300 mb-1">
                Valor
              </label>
              <input
                id="env-val"
                type={envSecret ? 'password' : 'text'}
                value={envValue}
                onChange={(e) => setEnvValue(e.target.value)}
                placeholder={envSecret ? 'Valor secreto cifrado' : 'production'}
                className="w-full px-3 py-2 text-xs font-mono input-dark rounded-lg"
              />
            </div>
            <div className="md:col-span-2 flex items-center h-9">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={envSecret}
                  onChange={(e) => setEnvSecret(e.target.checked)}
                  className="rounded border-blue-900 bg-[#060b16] text-blue-600 focus:ring-blue-500"
                />
                <span>Segredo</span>
              </label>
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg shadow-[0_6px_18px_-6px_rgba(37,99,235,0.65)] transition-colors whitespace-nowrap"
              >
                <Plus size={14} aria-hidden="true" />
                <span>Salvar</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Env Vars Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-blue-950/75 text-[11px] font-medium text-slate-400">
              <th className="py-2.5 px-5">Chave</th>
              <th className="py-2.5 px-4">Valor</th>
              <th className="py-2.5 px-4">Proteção</th>
              <th className="py-2.5 px-4">Atualizada em</th>
              <th className="py-2.5 px-5 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-blue-950/50 text-xs">
            {envVars === null ? (
              <tr>
                <td colSpan={5} className="py-8 px-5 text-center text-slate-400">
                  {error ?? 'Carregando...'}
                </td>
              </tr>
            ) : envVars.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 px-5 text-center text-slate-400">
                  Nenhuma variável cadastrada para o ambiente {environment}.
                </td>
              </tr>
            ) : (
              envVars.map((item) => (
                <tr key={item.id} className="hover:bg-blue-950/20">
                  <td className="py-3 px-5 font-mono font-semibold text-white">{item.key}</td>
                  <td className="py-3 px-4 font-mono text-slate-300">
                    {item.isSecret ? '••••••••' : item.value}
                  </td>
                  <td className="py-3 px-4 text-slate-300">
                    {item.isSecret ? (
                      <span className="inline-flex items-center gap-1 text-blue-300 font-medium">
                        <Lock size={12} className="text-blue-400" aria-hidden="true" />
                        Cifrada
                      </span>
                    ) : (
                      <span className="text-slate-400">Pública</span>
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-400">
                    {formatDateTime(item.updatedAt)}
                  </td>
                  <td className="py-3 px-5 text-right">
                    {canEdit ? (
                      <button
                        type="button"
                        onClick={() => setDeleting(item)}
                        aria-label={`Remover variável ${item.key}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-red-400 hover:text-red-300"
                      >
                        <Trash2 size={13} aria-hidden="true" />
                        <span>Remover</span>
                      </button>
                    ) : (
                      <span className="text-slate-500">Somente leitura</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {deleting && (
        <ConfirmDialog
          title="Remover variável"
          confirmLabel="Remover variável"
          onConfirm={async () => {
            await platformService.deleteEnvVar(appId, environment, deleting.id);
            setEnvVars((prev) => (prev ?? []).filter((v) => v.id !== deleting.id));
            setDeleting(null);
          }}
          onClose={() => setDeleting(null)}
        >
          <p>
            Remover <strong className="font-mono text-white">{deleting.key}</strong> do ambiente{' '}
            {environment}? A aplicação deixa de recebê-la no próximo deploy.
          </p>
        </ConfirmDialog>
      )}
    </section>
  );
}
