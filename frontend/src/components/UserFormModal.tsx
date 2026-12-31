import { useState } from 'react';
import { errorMessage } from '../services/apiClient';
import { platformService } from '../services/platformService';
import type { JobTitle, ManagedUser, UserRole } from '../types/domain';
import { validateEmail } from '../utils/filters';
import { getRoleDescription } from '../utils/rbac';
import { Field, FormModal, inputClass } from './Modal';

interface UserFormModalProps {
  /** Sem usuário, cadastra um novo. */
  user?: ManagedUser;
  isSelf?: boolean;
  jobTitles: JobTitle[];
  onSaved: (user: ManagedUser) => void;
  onClose: () => void;
}

export function UserFormModal({
  user,
  isSelf = false,
  jobTitles,
  onSaved,
  onClose,
}: UserFormModalProps) {
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [jobTitleId, setJobTitleId] = useState(user?.jobTitle?.id ?? '');
  const [role, setRole] = useState<UserRole>(user?.role ?? 'viewer');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const invalid = name.trim() ? validateEmail(email) : 'Informe o nome.';
    if (invalid) {
      setError(invalid);
      return;
    }
    const data = {
      name: name.trim(),
      phone: phone.trim() || null,
      jobTitleId: jobTitleId || null,
    };
    setBusy(true);
    setError(null);
    try {
      onSaved(
        user
          ? // O próprio perfil só muda pelas mãos de outro admin.
            await platformService.updateManagedUser(user.id, isSelf ? data : { ...data, role })
          : await platformService.createManagedUser({ ...data, email: email.trim(), role }),
      );
    } catch (err: unknown) {
      setError(errorMessage(err, 'Não foi possível salvar o usuário.'));
      setBusy(false);
    }
  };

  return (
    <FormModal
      title={user ? `Editar ${user.name}` : 'Novo usuário'}
      submitLabel="Salvar usuário"
      busy={busy}
      error={error}
      onSubmit={save}
      onClose={onClose}
    >
      <Field label="Nome completo">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
      </Field>
      <Field label="E-mail" hint={user && 'O e-mail identifica o acesso e não pode ser alterado.'}>
        <input
          type="email"
          value={email}
          disabled={user !== undefined}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="nome@empresa.com.br"
          className={`${inputClass} font-mono`}
        />
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Telefone (opcional)">
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="(81) 99999-9999"
            className={inputClass}
          />
        </Field>
        <Field label="Cargo (opcional)">
          <select
            value={jobTitleId}
            onChange={(e) => setJobTitleId(e.target.value)}
            className={inputClass}
          >
            <option value="">Sem cargo</option>
            {jobTitles.map((title) => (
              <option key={title.id} value={title.id}>
                {title.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field
        label="Perfil de acesso"
        hint={isSelf ? 'Peça a outro admin para alterar o seu perfil.' : getRoleDescription(role)}
      >
        <select
          value={role}
          disabled={isSelf}
          onChange={(e) => setRole(e.target.value as UserRole)}
          className={inputClass}
        >
          <option value="viewer">Viewer</option>
          <option value="developer">Developer</option>
          <option value="admin">Admin (Gestor)</option>
        </select>
      </Field>
    </FormModal>
  );
}
