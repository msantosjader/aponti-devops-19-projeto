import { useState, type ReactNode } from 'react';
import { ApiError, errorMessage } from '../services/apiClient';
import { Field, FormModal, inputClass } from './Modal';

interface ConfirmDialogProps {
  title: string;
  confirmLabel: string;
  children: ReactNode;
  /** Se informado, é preciso digitar este texto para confirmar. */
  typeToConfirm?: string;
  /** Oferecido quando a VPS não responde (502). Sem ele, só resta tentar de novo. */
  forceLabel?: string;
  onConfirm: (force: boolean) => Promise<void>;
  onClose: () => void;
}

export function ConfirmDialog({
  title,
  confirmLabel,
  children,
  typeToConfirm,
  forceLabel,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canForce, setCanForce] = useState(false);
  const [force, setForce] = useState(false);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm(force);
    } catch (err: unknown) {
      setError(errorMessage(err, 'Não foi possível concluir.'));
      setCanForce(Boolean(forceLabel) && err instanceof ApiError && err.status === 502);
      setBusy(false);
    }
  };

  return (
    <FormModal
      title={title}
      submitLabel={confirmLabel}
      busy={busy}
      error={error}
      onSubmit={confirm}
      onClose={onClose}
      danger
      submitDisabled={typeToConfirm !== undefined && typed !== typeToConfirm}
    >
      <div className="text-sm text-slate-300 leading-relaxed space-y-2">{children}</div>
      {typeToConfirm !== undefined && (
        <Field label={`Digite ${typeToConfirm} para confirmar`}>
          <input
            type="text"
            autoFocus
            autoComplete="off"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            className={`${inputClass} font-mono`}
          />
        </Field>
      )}
      {canForce && (
        <label className="flex items-start gap-2 text-xs text-amber-200">
          <input
            type="checkbox"
            checked={force}
            onChange={(e) => setForce(e.target.checked)}
            className="mt-0.5"
          />
          <span>{forceLabel}</span>
        </label>
      )}
    </FormModal>
  );
}
