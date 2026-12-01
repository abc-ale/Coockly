// @ts-nocheck  (archivo de pruebas de Node: el editor no trae los tipos de "node:test")
// Pruebas del diccionario de sustitutos y de la corrección de tipeo.
// Ejecutar desde cookly-frontend:  npx tsx --test lib/sustitutos.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SUSTITUTOS,
  catalogoSustitutos,
  corregirIngrediente,
  resolverCorreccion,
  sugerirSustitutos,
  esRecetaDulce,
} from './sustitutos';

const catalogo = catalogoSustitutos();

test('el diccionario tiene al menos 60 ingredientes', () => {
  assert.ok(Object.keys(SUSTITUTOS).length >= 60, `solo ${Object.keys(SUSTITUTOS).length}`);
});

test('corrección de tipeo: casos obligatorios', () => {
  assert.equal(corregirIngrediente('clave de olof', catalogo).toLowerCase(), 'clavo de olor');
  assert.equal(corregirIngrediente('clavo de olof', catalogo).toLowerCase(), 'clavo de olor');
  assert.equal(corregirIngrediente('canella', catalogo).toLowerCase(), 'canela');
  assert.equal(corregirIngrediente('azucar', catalogo).toLowerCase().normalize('NFD').replace(/\p{M}/gu, ''), 'azucar');
  assert.equal(corregirIngrediente('zanaoria', catalogo).toLowerCase(), 'zanahoria');
});

test('corrección: una palabra que ya está en el catálogo no se cambia', () => {
  assert.equal(corregirIngrediente('pollo', catalogo).toLowerCase(), 'pollo');
  assert.equal(corregirIngrediente('papa', catalogo).toLowerCase(), 'papa');
});

test('corrección: palabras de menos de 4 letras no se tocan', () => {
  assert.equal(corregirIngrediente('sal', catalogo), 'sal');
  assert.equal(corregirIngrediente('ajo', catalogo).toLowerCase(), 'ajo');
});

test('corrección: si hay dos candidatos igual de cercanos, devuelve ambiguos', () => {
  const r = resolverCorreccion('cato', ['gato', 'pato', 'canela']);
  assert.ok(r.ambiguos);
  assert.equal(r.ambiguos[0].toLowerCase() === 'gato' || r.ambiguos[1].toLowerCase() === 'gato', true);
  assert.equal(r.ambiguos[0].toLowerCase() === 'pato' || r.ambiguos[1].toLowerCase() === 'pato', true);
});

test('filtrado: no sugiere lo que la receta ya lleva', () => {
  const s = sugerirSustitutos('canela', ['clavo de olor', 'leche'], []);
  assert.ok(!s.some((x) => x.toLowerCase().includes('clavo')));
  assert.ok(s.length <= 3);
});

test('filtrado: no sugiere ingredientes excluidos', () => {
  const s = sugerirSustitutos('canela', [], ['nuez moscada', 'anís']);
  assert.ok(!s.some((x) => /nuez|an[ií]s/i.test(x)));
});

test('una receta dulce no recibe sustitutos salados (arroz → papa)', () => {
  const s = sugerirSustitutos('arroz', [], [], { nombre: 'Arroz con leche' });
  assert.ok(!s.some((x) => x.toLowerCase() === 'papa'));
  assert.ok(esRecetaDulce('Arroz con leche') === true);
  assert.ok(esRecetaDulce('Seco de pollo') === false);
});

test('leche en un postre sugiere lácteos, no caldo', () => {
  const s = sugerirSustitutos('leche', [], [], { nombre: 'Mazamorra morada', etiquetas: ['Postres'] });
  assert.ok(s.length > 0);
  assert.ok(!s.some((x) => /caldo|pescado|cebolla/i.test(x)));
});
