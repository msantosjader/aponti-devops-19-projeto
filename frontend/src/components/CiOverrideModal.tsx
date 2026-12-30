import { useState } from 'react';
import { errorMessage } from '../services/apiClient';
import type { CiCheck } from '../types/domain';
import { describeCi } from '../utils/ci';
import { Field, FormModal, inputClass } from './Modal';

const MIN_LENGTH = 5;
const MAX_LENGTH = 300;

interface CiOverrideModalProps {
  ci: CiCheck;
  onConfirm: (reason: string) => Promise<void>;
  onClose: () => void;
}

/** Pede o motivo para publicar em produção sem o CI ter passado. */
export function CiOverrideModal({ ci, onConfirm, onClose }: CiOverrideModalProps) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm(reason.trim());
    } catch (err: unknown) {
      setError(errorMessage(err, 'Erro ao disparar deploy.'));
      setBusy(false);
    }
  };

  return (
    <FormModal
      title="Publicar em produção sem o CI"
      submitLabel="Publicar mesmo assim"
      busy={busy}
      error={error}
      onSubmit={submit}
      onClose={onClose}
      danger
      submitDisabled={reason.trim().length < MIN_LENGTH}
    >
      <p className="text-sm text-slate-300 leading-relaxed">
        {describeCi(ci).text} (commit <span className="font-mono">{ci.commitSha}</span>). O motivo
        fica registrado na auditoria com o seu e-mail.
      </p>
      <Field label="Motivo">
        <input
          type="text"
          autoFocus
          autoComplete="off"
          maxLength={MAX_LENGTH}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className={inputClass}
        />
      </Field>
    </FormModal>
  );
}
