import { useState } from 'react';
import { errorMessage } from '../services/apiClient';
import { platformService } from '../services/platformService';
import type { AppEnvironment, Application, EnvironmentName, VpsServer } from '../types/domain';
import { validateEnvironmentInput } from '../utils/filters';
import { Field, FormModal, inputClass } from './Modal';

interface EnvironmentFormModalProps {
  app: Application;
  /** Sem ambiente, cria um dos `available`. */
  environment?: AppEnvironment;
  available: EnvironmentName[];
  servers: VpsServer[];
  onSaved: (app: Application, environment: EnvironmentName) => void;
  onClose: () => void;
}

const defaultBranch = (environment: EnvironmentName) =>
  environment === 'prod' ? 'main' : environment === 'dev' ? 'develop' : environment;

export function EnvironmentFormModal({
  app,
  environment: current,
  available,
  servers,
  onSaved,
  onClose,
}: EnvironmentFormModalProps) {
  const [environment, setEnvironment] = useState(current?.environment ?? available[0] ?? 'dev');
  const [branch, setBranch] = useState(current?.branch ?? defaultBranch(environment));
  const [serverId, setServerId] = useState(
    current?.serverId ?? (servers.find((s) => s.status === 'online') ?? servers[0])?.id ?? '',
  );
  const [domain, setDomain] = useState(current?.domain ?? '');
  const [port, setPort] = useState(String(current?.port ?? app.environments[0]?.port ?? 3000));
  const [healthPath, setHealthPath] = useState(
    current?.healthPath ?? app.environments[0]?.healthPath ?? '/health',
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const changes = {
      branch: branch.trim(),
      domain: domain.trim(),
      port: Number(port),
      healthPath: healthPath.trim(),
    };
    const invalid = validateEnvironmentInput({ ...changes, serverId });
    if (invalid) {
      setError(invalid);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const updated = current
        ? await platformService.updateEnvironment(app.id, environment, changes)
        : await platformService.addEnvironment(app.id, { ...changes, environment, serverId });
      onSaved(updated, environment);
    } catch (err: unknown) {
      setError(errorMessage(err, 'Não foi possível salvar o ambiente.'));
      setBusy(false);
    }
  };

  return (
    <FormModal
      title={current ? `Editar ambiente ${environment}` : `Adicionar ambiente em ${app.name}`}
      submitLabel="Salvar ambiente"
      busy={busy}
      error={error}
      onSubmit={save}
      onClose={onClose}
    >
      {current ? (
        <p className="text-xs text-slate-400">
          As mudanças valem a partir do próximo deploy. A VPS é escolhida na hora do deploy.
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Ambiente">
            <select
              value={environment}
              onChange={(e) => {
                const next = e.target.value as EnvironmentName;
                setEnvironment(next);
                setBranch(defaultBranch(next));
              }}
              className={`${inputClass} font-mono`}
            >
              {available.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="VPS de destino">
            <select
              value={serverId}
              onChange={(e) => setServerId(e.target.value)}
              className={`${inputClass} font-mono`}
            >
              {servers.map((server) => (
                <option key={server.id} value={server.id}>
                  {server.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Branch">
          <input
            type="text"
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            className={`${inputClass} font-mono`}
          />
        </Field>
        <Field label="Porta do container">
          <input
            type="number"
            value={port}
            onChange={(e) => setPort(e.target.value)}
            className={`${inputClass} font-mono tabular-nums`}
          />
        </Field>
      </div>
      <Field label="Domínio">
        <input
          type="text"
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          placeholder={`${environment}-${app.name}.empresa.com.br`}
          className={`${inputClass} font-mono`}
        />
      </Field>
      <Field
        label="Rota de health check"
        hint="A versão nova só entra no ar se esta rota responder bem."
      >
        <input
          type="text"
          value={healthPath}
          onChange={(e) => setHealthPath(e.target.value)}
          className={`${inputClass} font-mono`}
        />
      </Field>
    </FormModal>
  );
}
