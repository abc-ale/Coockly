// @ts-nocheck
// Normalización de ingredientes: tipeos, plurales, tildes y listas sin "tengo".
// npx tsx --test pruebas/ingredientes.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claveIng, catalogoSustitutos, corregirIngrediente, resolverCorreccion, umbralTipeo } from '../lib/sustitutos';
import { ingredientesDe, pareceListaIngredientes } from '../lib/chatbot/ingredientes';

const catalogo = catalogoSustitutos();

function mismo(a: string, b: string): boolean {
  const x = claveIng(a);
  const y = claveIng(b);
  return x === y || x.split(' ').some((w) => claveIng(w) === y) || y.split(' ').some((w) => claveIng(w) === x);
}

test('clave de olof se lee como clavo de olor', () => {
  assert.equal(claveIng(corregirIngrediente('clave de olof', catalogo)), claveIng('clavo de olor'));
  assert.equal(claveIng(corregirIngrediente('clavo de olof', catalogo)), claveIng('clavo de olor'));
});

test('zanahorias, tildes y mayúsculas coinciden con zanahoria', () => {
  assert.equal(claveIng('Zanahorias'), claveIng('zanahoria'));
  assert.equal(claveIng('AZÚCAR'), claveIng('azúcar'));
  assert.equal(claveIng('azucar'), claveIng('azúcar'));
  assert.equal(corregirIngrediente('Zanahorias', catalogo).toLowerCase(), 'zanahoria');
});

test('papa y papas son el mismo ingrediente; carne cubre carne de res', () => {
  assert.equal(claveIng('papas'), claveIng('papa'));
  assert.equal(claveIng('Papa'), claveIng('papas'));
  assert.equal(mismo('carne', 'carne de res'), true);
  assert.equal(mismo('carne de res', 'CARNE'), true);
  assert.equal(claveIng('carne de res').endsWith('res'), true);
});

test('lentejas coincide con lenteja; frijoles con frijol; nueces con nuez', () => {
  assert.equal(claveIng('lentejas'), claveIng('lenteja'));
  assert.equal(claveIng('frijoles'), claveIng('frijol'));
  assert.equal(claveIng('nueces'), claveIng('nuez'));
  assert.equal(mismo('frijoles', 'frijol'), true);
  assert.equal(mismo('lentejas', 'lenteja'), true);
});

test('umbral: palabras cortas no aceptan distancia 2', () => {
  assert.equal(umbralTipeo(4), 1);
  assert.equal(umbralTipeo(5), 1);
  assert.equal(umbralTipeo(6), 2);
  assert.equal(corregirIngrediente('huexa', ['huevo', 'leche']), 'huexa');
  assert.equal(corregirIngrediente('zanahorla', ['zanahoria']).toLowerCase(), 'zanahoria');
});

test('si hay duda, no se corrige en silencio', () => {
  const r = resolverCorreccion('cato', ['gato', 'pato', 'canela']);
  assert.ok(r.ambiguos);
  assert.equal(r.texto, 'cato');
});

test('lista sin la palabra tengo: vainilla, azúcar, clave de olof', () => {
  assert.equal(pareceListaIngredientes('Vainilla, azúcar, clave de olof'), true);
  const ings = ingredientesDe('Vainilla, azúcar, clave de olof', catalogo);
  assert.equal(ings.length, 3);
  assert.equal(claveIng(ings[0]), claveIng('vainilla'));
  assert.equal(claveIng(ings[1]), claveIng('azúcar'));
  assert.equal(claveIng(ings[2]), claveIng('clavo de olor'));
});

test('un solo nombre no se toma como lista de nevera', () => {
  assert.equal(pareceListaIngredientes('Canela'), false);
  assert.deepEqual(ingredientesDe('Canela', catalogo), []);
  assert.ok(ingredientesDe('tengo canela', catalogo).length >= 1);
});

test('tengo pollo, arroz y zanahoria sigue funcionando', () => {
  const ings = ingredientesDe('Tengo pollo, arroz y zanahoria', catalogo);
  assert.equal(ings.length, 3);
  assert.ok(ings.some((n) => claveIng(n) === claveIng('pollo')));
  assert.ok(ings.some((n) => claveIng(n) === claveIng('arroz')));
  assert.ok(ings.some((n) => claveIng(n) === claveIng('zanahoria')));
});
