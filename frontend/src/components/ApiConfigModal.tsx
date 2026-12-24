import { CheckCircle2, RefreshCw, Server, X, XCircle } from 'lucide-react';
import { useState } from 'react';
import { checkFastApiHealth, getApiSettings, saveApiSettings } from '../services/apiClient';
import { platformService } from '../services/platformService';
import type { ConnectionMode } from '../types/domain';

interface ApiConfigModalProps {
  open: boolean;
  onClose: () => void;
  onSettingsChanged: () => void;
}

export function ApiConfigModal({ open, onClose, onSettingsChanged }: ApiConfigModalProps) {
  const initial = getApiSettings();
  const [mode, setMode] = useState<ConnectionMode>(initial.mode);
  const [baseUrl, setBaseUrl] = useState(initial.baseUrl);
  const [checking, setChecking] = useState(false);
  const [healthResult, setHealthResult] = useState<{
    ok: boolean;
    statusText: string;
    latencyMs: number;
  } | null>(null);
  const [resetDone, setResetDone] = useState(false);

  if (!open) return null;

  const handleTestHealth = async () => {
    setChecking(true);
    setHealthResult(null);
    const res = await checkFastApiHealth(baseUrl);
    setHealthResult(res);
    setChecking(false);
  };

  const handleSave = () => {
    saveApiSettings({ mode, baseUrl: baseUrl.trim() || 'http://127.0.0.1:8000/api/v1' });
    onSettingsChanged();
    onClose();
  };

  const handleResetDemo = () => {
    platformService.resetDemoState();
    setResetDone(true);
    onSettingsChanged();
    window.setTimeout(() => setResetDone(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="api-config-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-xl surface-modal">
        <div className="flex items-center justify-between px-6 py-4 border-b border-blue-950/80">
          <div className="flex items-center gap-2.5">
            <Server size={18} className="text-blue-400" aria-hidden="true" />
            <h2 id="api-config-title" className="text-base font-semibold text-slate-100">
              Conexão com Backend FastAPI
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-slate-800/80 transition-colors"
            aria-label="Fechar configuração de API"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div>
            <span className="block text-sm font-medium text-slate-200 mb-2">
              Fonte de dados do painel
            </span>
            <div className="grid grid-cols-2 gap-2 p-1 bg-[#050810] border border-blue-950/70 rounded-lg">
              <button
                type="button"
                onClick={() => setMode('local')}
                className={`px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'local'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                Modo Local (Seed)
              </button>
              <button
                type="button"
                onClick={() => setMode('api')}
                className={`px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'api'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                API FastAPI Real
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-400 leading-relaxed">
              {mode === 'local'
                ? 'Opera localmente com persistência em navegador para validar todos os fluxos RF01–RF08 sem exigir o servidor FastAPI ativo.'
                : 'Envia todas as requisições autenticadas (Bearer JWT) para a API FastAPI do repositório aponti-devops-19-projeto.'}
            </p>
          </div>

          <div>
            <label htmlFor="fastapi-url" className="block text-sm font-medium text-slate-200 mb-1.5">
              URL Base da API (VITE_API_URL)
            </label>
            <div className="flex gap-2">
              <input
                id="fastapi-url"
                type="url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="http://127.0.0.1:8000/api/v1"
                className="flex-1 px-3 py-2 text-sm font-mono input-dark rounded-lg"
              />
              <button
                type="button"
                onClick={handleTestHealth}
                disabled={checking}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-200 bg-slate-900 border border-blue-950/80 rounded-lg hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <RefreshCw size={14} className={checking ? 'animate-spin' : ''} />
                <span>Testar /health</span>
              </button>
            </div>
            {healthResult && (
              <div
                className={`mt-2.5 flex items-center gap-2 text-xs font-medium ${
                  healthResult.ok ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {healthResult.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                <span>
                  {healthResult.statusText} ·{' '}
                  <span className="font-mono tabular-nums">{healthResult.latencyMs}ms</span>
                </span>
              </div>
            )}
          </div>

          {mode === 'local' && (
            <div className="pt-4 border-t border-blue-950/70 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-200">Restaurar dados iniciais</p>
                <p className="text-xs text-slate-400">
                  Recarrega servidores, aplicações e histórico padrão da Terabits.
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetDemo}
                className="px-3 py-1.5 text-xs font-medium text-slate-200 border border-blue-950/80 bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0"
              >
                {resetDone ? 'Restaurado' : 'Restaurar seed'}
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-6 py-4 bg-[#060b16] border-t border-blue-950/70 rounded-b-xl">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white rounded-lg hover:bg-slate-800/80 transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg shadow-[0_6px_20px_-6px_rgba(37,99,235,0.65)] transition-colors"
          >
            Salvar configuração
          </button>
        </div>
      </div>
    </div>
  );
}
