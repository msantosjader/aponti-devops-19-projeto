import { useState } from 'react';
import { errorMessage } from '../services/apiClient';
import { platformService } from '../services/platformService';
import type { VpsServer } from '../types/domain';
import { validateServerInput } from '../utils/filters';
import { Field, FormModal, inputClass } from './Modal';

interface ServerFormModalProps {
  /** Sem servidor, cadastra um novo. */
  server?: VpsServer;
  onSaved: (server: VpsServer) => void;
  onClose: () => void;
}

export function ServerFormModal({ server, onSaved, onClose }: ServerFormModalProps) {
  const [name, setName] = useState(server?.name ?? '');
  const [host, setHost] = useState(server?.host ?? '');
  const [port, setPort] = useState(String(server?.sshPort ?? 22));
  const [sshUser, setSshUser] = useState(server?.sshUser ?? 'deploy');
  const [provider, setProvider] = useState(server?.provider ?? 'vps_propria');
  const [privateKey, setPrivateKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const data = {
      name: name.trim(),
      host: host.trim(),
      sshPort: Number(port),
      sshUser: sshUser.trim(),
      provider,
    };
    const keepsKey = server !== undefined && !privateKey.trim();
    const invalid = validateServerInput({
      ...data,
      sshPrivateKey: privateKey,
      keepsKey,
    });
    if (invalid) {
      setError(invalid);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = server
        ? await platformService.updateServer(
            server.id,
            keepsKey ? data : { ...data, sshPrivateKey: privateKey },
          )
        : await platformService.addServer({ ...data, sshPrivateKey: privateKey });
      onSaved(saved);
    } catch (err: unknown) {
      setError(errorMessage(err, 'Não foi possível salvar o servidor.'));
      setBusy(false);
    }
  };

  return (
    <FormModal
      title={server ? `Editar ${server.name}` : 'Cadastrar novo servidor VPS'}
      submitLabel="Salvar servidor"
      busy={busy}
      error={error}
      onSubmit={save}
      onClose={onClose}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Nome identificador">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="vps-prod-02"
            className={`${inputClass} font-mono`}
          />
        </Field>
        <Field label="Provedor">
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value as VpsServer['provider'])}
            className={inputClass}
          >
            <option value="vps_propria">VPS Própria</option>
            <option value="aws">AWS EC2</option>
            <option value="outro">Outro provedor</option>
          </select>
        </Field>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Field label="IP ou hostname" className="sm:col-span-2">
          <input
            type="text"
            value={host}
            onChange={(e) => setHost(e.target.value)}
            placeholder="203.0.113.10"
            className={`${inputClass} font-mono`}
          />
        </Field>
        <Field label="Porta SSH">
          <input
            type="number"
            value={port}
            onChange={(e) => setPort(e.target.value)}
            className={`${inputClass} font-mono tabular-nums`}
          />
        </Field>
      </div>

      <Field label="Usuário SSH (grupo docker)">
        <input
          type="text"
          value={sshUser}
          onChange={(e) => setSshUser(e.target.value)}
          placeholder="deploy"
          className={`${inputClass} font-mono`}
        />
      </Field>

      <Field
        label="Chave privada SSH (ED25519 / RSA)"
        hint={
          server
            ? 'Deixe em branco para manter a chave atual.'
            : 'Guardada cifrada. Depois de salva, não é mostrada de novo.'
        }
      >
        <textarea
          rows={4}
          value={privateKey}
          onChange={(e) => setPrivateKey(e.target.value)}
          placeholder="Cole o conteúdo do arquivo da chave privada"
          className="w-full px-3 py-2 text-xs font-mono input-dark rounded-lg"
        />
      </Field>
    </FormModal>
  );
}
