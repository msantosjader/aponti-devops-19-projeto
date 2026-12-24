import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CiStatus } from '../types/domain';
import { describeCi } from './ci';

test('cada resultado do CI tem tom e texto próprios', () => {
  const cases: [CiStatus, string, RegExp][] = [
    ['passed', 'success', /passou/],
    ['failed', 'error', /falhou: lint, testes/],
    ['running', 'warning', /em andamento/],
    ['missing', 'warning', /sem resultado/],
    ['unknown', 'warning', /não foi possível consultar/],
  ];
  for (const [status, tone, text] of cases) {
    const failedChecks = status === 'failed' ? ['lint', 'testes'] : [];
    const result = describeCi({ status, failedChecks });
    assert.equal(result.tone, tone, status);
    assert.match(result.text, text);
  }
});
