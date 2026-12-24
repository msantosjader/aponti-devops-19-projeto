import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { stubFetch } from '../test/browser';
import { getAuthToken, setAuthToken } from './apiClient';
import { platformService } from './platformService';

const API = 'http://127.0.0.1:8000/api/v1';
const USER = { email: 'ana@example.com', name: 'Ana', role: 'admin' };

beforeEach(() => localStorage.clear());

test('troca o token do link pela sessão, com o token no corpo', async () => {
  const sent = stubFetch({ body: { access_token: 'jwt', user: USER } });

  assert.deepEqual(await platformService.verifyMagicToken('tok'), USER);

  assert.equal(sent[0]?.url, `${API}/auth/verify`);
  assert.equal(sent[0]?.method, 'POST');
  assert.deepEqual(sent[0]?.body, { token: 'tok' });
  assert.equal(getAuthToken(), 'jwt');
  assert.deepEqual(platformService.getCurrentUser(), USER);
});

test('usa o link uma única vez, mesmo se a tela pedir duas', async () => {
  // O StrictMode do React executa os efeitos duas vezes; o link só vale uma.
  const sent = stubFetch({ body: { access_token: 'jwt', user: USER } }, { status: 401 });
  const [first, second] = await Promise.all([
    platformService.verifyMagicToken('unico'),
    platformService.verifyMagicToken('unico'),
  ]);
  assert.equal(sent.length, 1);
  assert.deepEqual(first, second);
});

test('um link recusado não derruba a sessão que já estava aberta', async () => {
  setAuthToken('sessao-atual');
  const sent = stubFetch({ status: 401, body: { detail: 'Link inválido.' } });
  await assert.rejects(platformService.verifyMagicToken('gasto'), /Link inválido/);
  assert.equal(sent[0]?.headers.has('Authorization'), false);
  assert.equal(getAuthToken(), 'sessao-atual');
});

test('sem token não há usuário, e sair apaga os dois', async () => {
  stubFetch({ body: { access_token: 'jwt', user: USER } });
  await platformService.verifyMagicToken('outro');
  platformService.logout();
  assert.equal(platformService.getCurrentUser(), null);
  assert.equal(getAuthToken(), null);
});

test('envia os dados da VPS com os nomes que a API espera', async () => {
  const sent = stubFetch({ status: 201 });
  const server = {
    name: 'vps',
    host: '203.0.113.10',
    sshPort: 22,
    sshUser: 'deploy',
    provider: 'aws' as const,
    sshPrivateKey: 'chave',
  };
  await platformService.addServer(server);
  assert.deepEqual(sent[0]?.body, server);
});

test('variáveis e deploy usam as rotas do ambiente', async () => {
  const sent = stubFetch({});
  await platformService.saveEnvVar('a1', 'dev', { key: 'K', value: 'v', isSecret: true });
  await platformService.triggerDeploy('a1', 'dev', 's1');
  await platformService.getContainerLogs('d1');
  await platformService.deleteApp('a1', true);
  await platformService.deleteEnvironment('a1', 'dev');

  assert.deepEqual(
    sent.map((request) => `${request.method} ${request.url.replace(API, '')}`),
    [
      'POST /apps/a1/envs/dev/vars',
      'POST /apps/a1/deploy',
      'GET /deployments/d1/logs?container=true',
      'DELETE /apps/a1?force=true',
      'DELETE /apps/a1/envs/dev',
    ],
  );
  assert.deepEqual(sent[1]?.body, { environment: 'dev', serverId: 's1' });
});

test('consulta o CI e envia o motivo só quando a produção é liberada', async () => {
  const sent = stubFetch({});
  await platformService.getCi('a1', 'prod');
  await platformService.triggerDeploy('a1', 'prod', 's1', 'Correção urgente');
  assert.equal(sent[0]?.url, `${API}/apps/a1/envs/prod/ci`);
  assert.deepEqual(sent[1]?.body, {
    environment: 'prod',
    serverId: 's1',
    ciOverrideReason: 'Correção urgente',
  });
});
