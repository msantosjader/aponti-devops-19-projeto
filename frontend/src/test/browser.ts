/** O mínimo do navegador para testar os serviços no Node. */

const values = new Map<string, string>();

globalThis.localStorage = {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => void values.set(key, value),
  removeItem: (key: string) => void values.delete(key),
  clear: () => values.clear(),
  key: (index: number) => [...values.keys()][index] ?? null,
  get length() {
    return values.size;
  },
};

export interface SentRequest {
  url: string;
  method: string;
  headers: Headers;
  body: unknown;
}

/** Troca o `fetch` por respostas prontas e devolve a lista das requisições feitas. */
export function stubFetch(...responses: Array<{ status?: number; body?: unknown } | Error>) {
  const sent: SentRequest[] = [];
  globalThis.fetch = async (url, init = {}) => {
    sent.push({
      url: String(url),
      method: init.method ?? 'GET',
      headers: new Headers(init.headers),
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    });
    const next = responses.length > 1 ? responses.shift() : responses[0];
    if (next instanceof Error) throw next;
    const status = next?.status ?? 200;
    return new Response(status === 204 ? null : JSON.stringify(next?.body ?? {}), { status });
  };
  return sent;
}
