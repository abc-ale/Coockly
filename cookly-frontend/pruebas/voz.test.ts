// @ts-nocheck
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { idiomaVoz } from '../lib/chatbot/voz';

test('si el teléfono está en español, se usa ese locale; si no, es-PE', () => {
  assert.equal(idiomaVoz('es-MX'), 'es-MX');
  assert.equal(idiomaVoz('es_AR'), 'es-AR');
  assert.equal(idiomaVoz('es'), 'es');
  assert.equal(idiomaVoz('en-US'), 'es-PE');
  assert.equal(idiomaVoz(''), 'es-PE');
});
