import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { errorMessage } from '../services/apiClient';
import { platformService } from '../services/platformService';
import type { JobTitle } from '../types/domain';
import { ConfirmDialog } from './ConfirmDialog';
import { Field, FormModal, inputClass } from './Modal';

interface JobTitlesSectionProps {
  jobTitles: JobTitle[];
  /** Chamado depois de qualquer alteração, para recarregar a lista. */
  onChanged: () => Promise<void>;
}

export function JobTitlesSection({ jobTitles, onChanged }: JobTitlesSectionProps) {
  const [editing, setEditing] = useState<JobTitle | 'new' | null>(null);
  const [deleting, setDeleting] = useState<JobTitle | null>(null);

  return (
    <section className="rounded-xl surface-card overflow-hidden">
      <div className="px-5 py-4 border-b border-blue-950/75 flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-white">Cargos e funções</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Informativos: o que cada pessoa pode fazer depende do perfil de acesso.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing('new')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-300 bg-[#0d172b] border border-blue-800/60 hover:bg-blue-950/70 rounded-lg whitespace-nowrap shrink-0"
        >
          <Plus size={13} aria-hidden="true" />
          <span>Novo cargo</span>
        </button>
      </div>

      {jobTitles.length === 0 ? (
        <p className="p-8 text-center text-xs text-slate-400">Nenhum cargo cadastrado.</p>
      ) : (
        <ul className="divide-y divide-blue-950/50">
          {jobTitles.map((title) => (
            <li key={title.id} className="px-5 py-3 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-white">{title.name}</div>
                {title.description && (
                  <div className="text-xs text-slate-400 mt-0.5">{title.description}</div>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setEditing(title)}
                  aria-label={`Editar cargo ${title.name}`}
                  className="p-2 text-slate-400 hover:text-white rounded-md hover:bg-slate-800/80"
                >
                  <Pencil size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleting(title)}
                  aria-label={`Excluir cargo ${title.name}`}
                  className="p-2 text-red-400 hover:text-red-300 rounded-md hover:bg-slate-800/80"
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <JobTitleFormModal
          jobTitle={editing === 'new' ? undefined : editing}
          onSaved={async () => {
            await onChanged();
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="Excluir cargo"
          confirmLabel="Excluir cargo"
          onConfirm={async () => {
            await platformService.deleteJobTitle(deleting.id);
            await onChanged();
            setDeleting(null);
          }}
          onClose={() => setDeleting(null)}
        >
          <p>
            Excluir o cargo <strong className="text-white">{deleting.name}</strong>? Só é possível
            se ninguém estiver com ele.
          </p>
        </ConfirmDialog>
      )}
    </section>
  );
}

interface JobTitleFormModalProps {
  jobTitle?: JobTitle;
  onSaved: () => Promise<void>;
  onClose: () => void;
}

function JobTitleFormModal({ jobTitle, onSaved, onClose }: JobTitleFormModalProps) {
  const [name, setName] = useState(jobTitle?.name ?? '');
  const [description, setDescription] = useState(jobTitle?.description ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!name.trim()) {
      setError('Informe o nome do cargo.');
      return;
    }
    const data = { name: name.trim(), description: description.trim() };
    setBusy(true);
    setError(null);
    try {
      if (jobTitle) await platformService.updateJobTitle(jobTitle.id, data);
      else await platformService.createJobTitle(data);
      await onSaved();
    } catch (err: unknown) {
      setError(errorMessage(err, 'Não foi possível salvar o cargo.'));
      setBusy(false);
    }
  };

  return (
    <FormModal
      title={jobTitle ? `Editar ${jobTitle.name}` : 'Novo cargo'}
      submitLabel="Salvar cargo"
      busy={busy}
      error={error}
      onSubmit={save}
      onClose={onClose}
    >
      <Field label="Nome">
        <input
          type="text"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Analista de Infraestrutura"
          className={inputClass}
        />
      </Field>
      <Field label="Descrição (opcional)">
        <textarea
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className={inputClass}
        />
      </Field>
    </FormModal>
  );
}
