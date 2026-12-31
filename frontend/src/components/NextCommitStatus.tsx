import { RefreshCw } from 'lucide-react';
import type { CiCheck } from '../types/domain';
import { describeCi, type CiTone } from '../utils/ci';

const TONE_CLASS: Record<CiTone, string> = {
  success: 'text-emerald-300',
  warning: 'text-amber-300',
  error: 'text-red-300',
};

interface NextCommitStatusProps {
  ci: CiCheck | null;
  error: string | null;
  loading: boolean;
  onRefresh: () => void;
}

/** O commit que o próximo deploy publica e o resultado do CI dele. */
export function NextCommitStatus({ ci, error, loading, onRefresh }: NextCommitStatusProps) {
  const result = ci && describeCi(ci);
  return (
    <div className="pt-4 border-t border-blue-950/70 flex items-start justify-between gap-3 text-xs">
      <div className="min-w-0 space-y-1" aria-live="polite">
        <p className="text-slate-400 break-words">
          Próximo deploy:{' '}
          {ci ? (
            <>
              <span className="font-mono text-white">{ci.commitSha}</span> {ci.commitMessage}
            </>
          ) : (
            (error ?? 'consultando o GitHub...')
          )}
        </p>
        {ci && result && (
          <p className={`break-words ${TONE_CLASS[result.tone]}`}>
            {result.text}
            {ci.blocksDeploy && '. Para publicar em produção, será preciso informar um motivo.'}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={onRefresh}
        disabled={loading}
        aria-label="Consultar o CI de novo"
        title="Consultar o CI de novo"
        className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800/80 disabled:opacity-50"
      >
        <RefreshCw size={13} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
      </button>
    </div>
  );
}
