export const API_URL = (
  (import.meta.env?.VITE_API_URL as string | undefined) || 'http://127.0.0.1:8000/api/v1'
).replace(/\/+$/, '');

const TOKEN_KEY = 'aponti_jwt_token_v1';

/** `status` 0 quer dizer que a API não respondeu. */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

const expirationListeners = new Set<() => void>();

/** Avisa quando a API recusa a sessão. Devolve a função que cancela o aviso. */
export function onSessionExpired(listener: () => void): () => void {
  expirationListeners.add(listener);
  return () => void expirationListeners.delete(listener);
}

const FIELD_LABELS: Record<string, string> = {
  branch: 'branch',
  description: 'descrição',
  domain: 'domínio',
  email: 'e-mail',
  healthPath: 'rota de health check',
  host: 'IP ou hostname',
  key: 'chave',
  name: 'nome',
  organization: 'organização',
  phone: 'telefone',
  port: 'porta',
  repoFullName: 'repositório',
  sshPort: 'porta SSH',
  sshPrivateKey: 'chave privada SSH',
  sshUser: 'usuário SSH',
  stack: 'stack',
  token: 'token',
  value: 'valor',
};

interface ValidationIssue {
  type: string;
  loc: Array<string | number>;
  msg: string;
}

function describeIssue({ type, loc, msg }: ValidationIssue): string {
  // `value_error` traz a nossa mensagem; as outras são do Pydantic, em inglês.
  if (type === 'value_error' && msg.startsWith('Value error, ')) {
    return msg.slice('Value error, '.length);
  }
  const field = String(loc.at(-1) ?? '');
  return `Valor inválido no campo ${FIELD_LABELS[field] ?? field}.`;
}

async function readErrorMessage(response: Response): Promise<string> {
  const payload = (await response.json().catch(() => null)) as {
    detail?: string | ValidationIssue[];
  } | null;
  const detail = payload?.detail;
  if (Array.isArray(detail)) return detail.map(describeIssue).join(' ');
  if (detail) return detail;
  if (response.status === 401) return 'Sessão expirada. Entre novamente.';
  if (response.status === 403) return 'Seu perfil não tem permissão para esta ação.';
  return `Erro inesperado na API (HTTP ${response.status}).`;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Para o login: não envia a sessão atual, que nada tem a ver com o pedido. */
  anonymous?: boolean;
}

export async function apiRequest<T>(
  path: string,
  { method = 'GET', body, anonymous = false }: RequestOptions = {},
): Promise<T> {
  const token = anonymous ? null : getAuthToken();
  const headers = new Headers();
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, `Não foi possível conectar à API em ${API_URL}.`);
  }

  if (!response.ok) {
    // Só conta como sessão expirada se o token recusado ainda é o atual.
    if (response.status === 401 && token && token === getAuthToken()) {
      setAuthToken(null);
      expirationListeners.forEach((notify) => notify());
    }
    throw new ApiError(response.status, await readErrorMessage(response));
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}
