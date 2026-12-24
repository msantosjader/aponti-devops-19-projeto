import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatDateTime, formatDuration, formatNumber, formatPhone } from './format';

test('datas no horário local, com texto próprio para o que ainda não aconteceu', () => {
  assert.match(formatDateTime('2026-12-23T15:04:05Z'), /^2[34]\/12\/2026,? \d{2}:\d{2}$/);
  assert.equal(formatDateTime(null), '—');
  assert.equal(formatDateTime(null, 'nunca'), 'nunca');
});

test('duração', () => {
  assert.equal(formatDuration(0), '0s');
  assert.equal(formatDuration(59), '59s');
  assert.equal(formatDuration(65), '1min 05s');
  assert.equal(formatDuration(null), 'em andamento');
});

test('números que a VPS pode não informar', () => {
  assert.equal(formatNumber(null), '—');
  assert.equal(formatNumber(0), '0');
  assert.equal(formatNumber(7.62), '7,6');
});

test('telefone', () => {
  assert.equal(formatPhone('81999998888'), '(81) 99999-8888');
  assert.equal(formatPhone('8133334444'), '(81) 3333-4444');
  assert.equal(formatPhone('+5581999998888'), '+5581999998888');
  assert.equal(formatPhone(null), '—');
});
