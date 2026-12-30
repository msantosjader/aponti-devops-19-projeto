import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { test } from 'node:test';

import { createApp } from './server.js';

async function request(path, env = {}) {
  const server = createApp(env).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`);
    return { status: response.status, body: await response.json() };
  } finally {
    server.close();
  }
}

test('GET /health responde 200', async () => {
  assert.deepEqual(await request('/health'), { status: 200, body: { status: 'ok' } });
});

test('FAIL_HEALTH=true simula uma versão com defeito', async () => {
  const { status } = await request('/health', { FAIL_HEALTH: 'true' });
  assert.equal(status, 503);
});

test('GET / mostra a versão e a mensagem, sem expor outras variáveis', async () => {
  const env = { APP_VERSION: 'abc123', MESSAGE: 'Olá', API_KEY: 'segredo' };
  assert.deepEqual(await request('/', env), {
    status: 200,
    body: { app: 'reference-app', version: 'abc123', message: 'Olá' },
  });
});

test('rota desconhecida responde 404', async () => {
  assert.equal((await request('/nao-existe')).status, 404);
});

test('encerra sozinho ao receber SIGTERM', { timeout: 5000 }, async () => {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: import.meta.dirname,
    env: { PORT: '0' },
  });
  await once(child.stdout, 'data');
  child.kill('SIGTERM');
  const [code] = await once(child, 'exit');
  assert.equal(code, 0);
});
