// @ts-nocheck
// Cómo se ordenan las recetas candidatas y cuándo hay una coincidencia buena.
// npx tsx --test pruebas/recetas.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  coincidenciaBuena,
  compararCandidatas,
  DESPENSA,
  faltantesVisibles,
  puntuarCandidata,
} from '../lib/chatbot/recetas';

test('el azúcar de la despensa no se lista como faltante, salvo que la persona lo haya dicho', () => {
  assert.equal(DESPENSA.has('azucar'), true);
  assert.deepEqual(faltantesVisibles(['azúcar', 'huevo'], ['vainilla']), ['huevo']);
  assert.deepEqual(faltantesVisibles(['azúcar', 'huevo'], ['azúcar', 'vainilla']).sort(), ['azúcar', 'huevo'].sort());
});

test('se ordena por usados, luego por pocos faltantes, luego por coincidencia', () => {
  const a = puntuarCandidata(['vainilla', 'azúcar'], ['vainilla', 'azúcar', 'clavo'], ['huevo', 'leche'], 90);
  const b = puntuarCandidata(['vainilla', 'azúcar', 'clavo'], ['vainilla', 'azúcar', 'clavo'], ['huevo'], 40);
  const c = puntuarCandidata(['vainilla', 'azúcar', 'clavo'], ['vainilla', 'azúcar', 'clavo'], ['sal'], 10);
  const orden = [a, b, c].sort(compararCandidatas);
  assert.equal(orden[0], c);
  assert.equal(orden[1], b);
});

test('si no usa todo lo dicho o faltan más de 2 importantes, no es coincidencia buena', () => {
  const flan = puntuarCandidata(['azúcar'], ['vainilla', 'azúcar', 'clavo'], ['huevo', 'leche condensada', 'leche evaporada'], 70);
  assert.equal(coincidenciaBuena(flan), false);
  const justa = puntuarCandidata(['vainilla', 'azúcar', 'clavo'], ['vainilla', 'azúcar', 'clavo'], ['huevo', 'leche'], 50);
  assert.equal(coincidenciaBuena(justa), true);
  const muchosFaltantes = puntuarCandidata(['vainilla', 'azúcar', 'clavo'], ['vainilla', 'azúcar', 'clavo'], ['huevo', 'leche', 'canela'], 50);
  assert.equal(coincidenciaBuena(muchosFaltantes), false);
});
