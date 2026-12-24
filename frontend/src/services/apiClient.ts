import type { ApiSettings } from '../types/domain';

const DEFAULT_API_URL =
  (import.meta.env.VITE_API_URL as string | undefined) || 'http://127.0.0.1:8000/api/v1';

const SETTINGS_KEY = 'aponti_api_settings_v1';
const TOKEN_KEY = 'aponti_jwt_token_v1';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function getApiSettings(): ApiSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ApiSettings>;
      return {
        mode: parsed.mode === 'api' ? 'api' : 'local',
        baseUrl: parsed.baseUrl || DEFAULT_API_URL,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    mode: 'local',
    baseUrl: DEFAULT_API_URL,
  };
}

export function saveApiSettings(settings: ApiSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

function mapHttpErrorMessage(status: number, detail?: string): string {
  if (detail) return detail;
  switch (status) {
    case 401:
      return 'Sessão expirada ou não autenticada. Faça login novamente.';
    case 403:
      return 'Permissão negada (RBAC): seu perfil não tem autorização para esta ação.';
    case 404:
      return 'Recurso não encontrado na API.';
    case 422:
      return 'Dados inválidos enviados na requisição. Verifique os campos preenchidos.';
    case 502:
      return 'Falha de comunicação com serviço externo (GitHub/SSH).';
    default:
      return `Erro inesperado na API FastAPI (HTTP ${status}).`;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  onUnauthorized?: () => void,
): Promise<T> {
  const { baseUrl } = getApiSettings();
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const token = getAuthToken();

  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${normalizedBase}${normalizedPath}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(
      0,
      `Não foi possível conectar ao backend FastAPI em ${normalizedBase}. Verifique se o servidor está ativo ou use o Modo Local.`,
    );
  }

  if (response.status === 401) {
    setAuthToken(null);
    onUnauthorized?.();
  }

  if (!response.ok) {
    let detail: string | undefined;
    try {
      const payload = (await response.json()) as { detail?: string; message?: string };
      detail = payload.detail || payload.message;
    } catch {
      // non-json error response
    }
    throw new ApiError(response.status, mapHttpErrorMessage(response.status, detail));
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export async function checkFastApiHealth(
  baseUrl: string,
): Promise<{ ok: boolean; statusText: string; latencyMs: number }> {
  const healthUrl = baseUrl.replace(/\/api\/v1\/?$/, '').replace(/\/+$/, '') + '/health';
  const started = performance.now();
  try {
    const res = await fetch(healthUrl, { method: 'GET' });
    const latencyMs = Math.round(performance.now() - started);
    if (!res.ok) {
      return { ok: false, statusText: `HTTP ${res.status}`, latencyMs };
    }
    const body = (await res.json()) as { status?: string };
    return {
      ok: body.status === 'ok',
      statusText: body.status === 'ok' ? 'Conectado (status: ok)' : 'Resposta inesperada',
      latencyMs,
    };
  } catch {
    const latencyMs = Math.round(performance.now() - started);
    return {
      ok: false,
      statusText: 'Inacessível (CORS ou servidor offline)',
      latencyMs,
    };
  }
}
