import { createServer } from 'node:http';

export function createApp(env) {
  const routes = {
    '/health': () =>
      env.FAIL_HEALTH === 'true' ? [503, { status: 'error' }] : [200, { status: 'ok' }],
    '/': () => [
      200,
      {
        app: 'reference-app',
        version: env.APP_VERSION ?? 'dev',
        message: env.MESSAGE ?? 'Defina a variável MESSAGE no painel.',
      },
    ],
  };

  return createServer((request, response) => {
    const path = request.url.split('?')[0];
    const route = Object.hasOwn(routes, path) ? routes[path] : () => [404, { error: 'not found' }];
    const [status, body] = route();
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify(body));
  });
}

if (import.meta.main) {
  const server = createApp(process.env).listen(Number(process.env.PORT ?? 3000), () => {
    console.log(`Ouvindo na porta ${server.address().port}`);
  });
  // Sem isto, o Docker esperaria 10 segundos e mataria o processo a cada deploy.
  process.on('SIGTERM', () => {
    server.close();
    server.closeIdleConnections();
  });
}
