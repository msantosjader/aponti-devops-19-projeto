import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { stubFetch } from '../test/browser';
import { ApiError, apiRequest, getAuthToken, onSessionExpired, setAuthToken } from './apiClient';

beforeEach(() => localStorage.clear());

const messageOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof ApiError);
    return error.message;
  }
  return assert.fail('a requisição deveria falhar');
};

test('envia o token da sessão e o corpo em JSON', async () => {
  setAuthToken('jwt');
  const sent = stubFetch({ body: { ok: true } });

  assert.deepEqual(await apiRequest('/apps', { method: 'POST', body: { name: 'x' } }), {
    ok: true,
  });

  assert.equal(sent[0]?.url, 'http://127.0.0.1:8000/api/v1/apps');
  assert.equal(sent[0]?.headers.get('Authorization'), 'Bearer jwt');
  assert.equal(sent[0]?.headers.get('Content-Type'), 'application/json');
  assert.deepEqual(sent[0]?.body, { name: 'x' });
});

test('aceita resposta sem conteúdo', async () => {
  stubFetch({ status: 204 });
  assert.equal(await apiRequest('/apps/1', { method: 'DELETE' }), undefined);
});

test('um 401 encerra a sessão e avisa a tela', async () => {
  setAuthToken('vencido');
  stubFetch({ status: 401, body: { detail: 'Sessão inválida.' } });
  let warnings = 0;
  const unsubscribe = onSessionExpired(() => warnings++);

  assert.equal(await messageOf(apiRequest('/apps')), 'Sessão inválida.');

  assert.equal(getAuthToken(), null);
  assert.equal(warnings, 1);
  unsubscribe();
});

test('um link de login recusado não conta como sessão expirada', async () => {
  stubFetch({ status: 401, body: { detail: 'Link inválido.' } });
  let warnings = 0;
  const unsubscribe = onSessionExpired(() => warnings++);

  await messageOf(apiRequest('/auth/verify', { method: 'POST', body: { token: 'x' } }));

  assert.equal(warnings, 0);
  unsubscribe();
});

test('a resposta atrasada de uma sessão antiga não derruba a nova', async () => {
  setAuthToken('antigo');
  stubFetch({ status: 401 });
  const pending = messageOf(apiRequest('/apps'));
  setAuthToken('novo');
  await pending;
  assert.equal(getAuthToken(), 'novo');
});

test('mostra a mensagem do backend', async () => {
  stubFetch({ status: 409, body: { detail: 'Este domínio já é usado por outro ambiente.' } });
  assert.equal(await messageOf(apiRequest('/apps')), 'Este domínio já é usado por outro ambiente.');
});

test('traduz os erros de validação (422) do FastAPI', async () => {
  stubFetch({
    status: 422,
    body: {
      detail: [
        { type: 'string_pattern_mismatch', loc: ['body', 'domain'], msg: 'String should match…' },
        { type: 'value_error', loc: ['body', 'phone'], msg: 'Value error, Telefone inválido.' },
      ],
    },
  });
  assert.equal(
    await messageOf(apiRequest('/apps')),
    'Valor inválido no campo domínio. Telefone inválido.',
  );
});

test('explica quando a API não responde ou falha sem JSON', async () => {
  stubFetch(new TypeError('fetch failed'));
  assert.match(await messageOf(apiRequest('/apps')), /Não foi possível conectar/);

  globalThis.fetch = async () => new Response('<html>', { status: 500 });
  assert.match(await messageOf(apiRequest('/apps')), /HTTP 500/);
});
