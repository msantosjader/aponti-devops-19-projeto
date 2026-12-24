import { X } from 'lucide-react';
import { useId, type FormEvent, type ReactNode } from 'react';
import { useKeyboardShortcut } from '../hooks/useKeyboardShortcut';

interface FormModalProps {
  title: string;
  submitLabel: string;
  busy: boolean;
  error: string | null;
  onSubmit: () => void;
  onClose: () => void;
  danger?: boolean;
  submitDisabled?: boolean;
  children: ReactNode;
}

/** Janela com formulário: título, erro, campos e os botões de cancelar e enviar. */
export function FormModal({
  title,
  submitLabel,
  busy,
  error,
  onSubmit,
  onClose,
  danger = false,
  submitDisabled = false,
  children,
}: FormModalProps) {
  const titleId = useId();
  useKeyboardShortcut({ key: 'Escape', ctrlOrMeta: false, enabled: !busy }, onClose);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy && !submitDisabled) onSubmit();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className="w-full max-w-lg rounded-xl surface-modal max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-blue-950/80">
          <h2 id={titleId} className="font-display text-base font-semibold text-white">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-slate-800/80"
            aria-label="Fechar"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4" noValidate>
          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-lg border border-red-500/40 bg-red-950/40 text-xs text-red-200"
            >
              {error}
            </div>
          )}

          {children}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-blue-950/75">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-800/80 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy || submitDisabled}
              className={`px-4 py-2 text-sm font-medium text-white disabled:opacity-50 disabled:cursor-not-allowed rounded-lg ${
                danger ? 'bg-red-700 hover:bg-red-600' : 'bg-blue-600 hover:bg-blue-500'
              }`}
            >
              {busy ? 'Aguarde...' : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export const inputClass = 'w-full px-3 py-2 text-sm input-dark rounded-lg disabled:opacity-60';

interface FieldProps {
  label: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}

export function Field({ label, hint, className, children }: FieldProps) {
  return (
    <label className={`block ${className ?? ''}`}>
      <span className="block text-xs font-medium text-slate-300 mb-1">{label}</span>
      {children}
      {hint && <span className="block mt-1 text-xs text-slate-400">{hint}</span>}
    </label>
  );
}
