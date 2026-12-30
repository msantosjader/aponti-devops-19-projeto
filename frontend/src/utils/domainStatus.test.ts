import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getDomainNotice } from './domainStatus';

const env = {
  domain: 'app.exemplo.com',
  currentVersion: 'v1 (1111111)',
  publishedDomain: 'app.exemplo.com',
  domainError: null,
};

test('domínio publicado não precisa de aviso', () => {
  assert.equal(getDomainNotice(env), null);
});

test('antes do primeiro deploy, o endereço ainda não abre', () => {
  const notice = getDomainNotice({ ...env, currentVersion: null, publishedDomain: null });
  assert.equal(notice?.type, 'info');
  assert.match(notice?.text ?? '', /primeiro deploy/);
});

test('falha mostra o motivo', () => {
  const notice = getDomainNotice({ ...env, publishedDomain: null, domainError: 'Sem DNS.' });
  assert.equal(notice?.type, 'error');
  assert.match(notice?.text ?? '', /Sem DNS\./);
  assert.doesNotMatch(notice?.text ?? '', /continua no ar/);
});

test('falha na troca diz qual endereço continua no ar', () => {
  const notice = getDomainNotice({ ...env, domain: 'novo.exemplo.com', domainError: 'Sem DNS.' });
  assert.equal(notice?.type, 'error');
  assert.match(notice?.text ?? '', /https:\/\/app\.exemplo\.com continua no ar/);
});

test('domínio editado espera o próximo deploy', () => {
  const notice = getDomainNotice({ ...env, domain: 'novo.exemplo.com' });
  assert.equal(notice?.type, 'info');
  assert.match(notice?.text ?? '', /próximo deploy.*https:\/\/app\.exemplo\.com/);
});

test('versão no ar de antes da publicação de domínios', () => {
  const notice = getDomainNotice({ ...env, publishedDomain: null });
  assert.equal(notice?.type, 'info');
  assert.match(notice?.text ?? '', /próximo deploy/);
});
