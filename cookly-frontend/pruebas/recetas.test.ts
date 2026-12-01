// @ts-nocheck
// Cómo se ordenan las recetas candidatas y cuándo hay una coincidencia buena.
// npx tsx --test pruebas/recetas.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  coincidenciaBuena,
  compararCandidatas,
  DESPENSA,
  encajaIntencion,
  faltantesVisibles,
  intencionDulce,
  puntuarCandidata,
} from '../lib/chatbot/recetas';
import { esRecetaDulce } from '../lib/sustitutos';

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

test('si usa todo lo dicho, es propuesta válida aunque falten varios de la receta', () => {
  const seco = puntuarCandidata(
    ['pollo', 'arroz'],
    ['pollo', 'arroz'],
    ['ajo', 'ají amarillo', 'arvejas', 'caldo', 'cebolla'],
    40,
  );
  assert.equal(seco.noUsa, 0);
  assert.equal(seco.faltaImp, 5);
  assert.equal(coincidenciaBuena(seco), true);
  const justa = puntuarCandidata(['vainilla', 'azúcar', 'clavo'], ['vainilla', 'azúcar', 'clavo'], ['huevo', 'leche'], 50);
  assert.equal(coincidenciaBuena(justa), true);
});

test('si no usa todo lo dicho, sigue siendo coincidencia débil', () => {
  const flan = puntuarCandidata(['azúcar'], ['vainilla', 'azúcar', 'clavo'], ['huevo', 'leche condensada', 'leche evaporada'], 70);
  assert.equal(flan.noUsa > 0, true);
  assert.equal(coincidenciaBuena(flan), false);
});

test('Arroz con leche es dulce; Seco de pollo no', () => {
  assert.equal(esRecetaDulce('Arroz con leche'), true);
  assert.equal(esRecetaDulce('Seco de pollo'), false);
  assert.equal(encajaIntencion('Arroz con leche', [], false), false);
  assert.equal(encajaIntencion('Seco de pollo', [], false), true);
  assert.equal(intencionDulce(['pollo', 'arroz']), false);
  assert.equal(intencionDulce(['vainilla', 'canela']), true);
});
