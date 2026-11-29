// @ts-nocheck
// Estado de conversación del chef: qué espera y cómo se lee el siguiente mensaje.
// npx tsx --test pruebas/pendiente.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  esAfirmacion,
  esMismaPregunta,
  esNegacion,
  esPedidoIdeas,
  extraerPorciones,
  interpretarRespuestaPendiente,
  nuevoTema,
  pendienteCaduco,
  pideOtroIngrediente,
  reformular,
} from '../lib/chatbot/conversacion';

test('sí / ok / dale son afirmaciones, no charla suelta', () => {
  assert.equal(esAfirmacion('Sí'), true);
  assert.equal(esAfirmacion('si'), true);
  assert.equal(esAfirmacion('ok'), true);
  assert.equal(esAfirmacion('dale'), true);
  assert.equal(esAfirmacion('Canela'), false);
});

test('Quitarlo y no son negaciones', () => {
  assert.equal(esNegacion('Quitarlo'), true);
  assert.equal(esNegacion('no'), true);
  assert.equal(esNegacion('Quitarlo sin reemplazo'), true);
  assert.equal(esNegacion('clavo de olor'), false);
});

test('Sugerir sustituto, por cuál y ideas se leen como pedido de ideas', () => {
  assert.equal(esPedidoIdeas('Sugerir sustituto'), true);
  assert.equal(esPedidoIdeas('Por cuál lo sustituirías'), true);
  assert.equal(esPedidoIdeas('Quiero que me des ideas'), true);
  assert.equal(esPedidoIdeas('Canela'), false);
});

test('Tengo otro pide que el usuario nombre el reemplazo', () => {
  assert.equal(pideOtroIngrediente('Tengo otro'), true);
  assert.equal(pideOtroIngrediente('papa'), false);
});

test('flujo Canela: el nombre es texto, no una afirmación', () => {
  const p = nuevoTema('ingrediente_a_cambiar');
  const r = interpretarRespuestaPendiente(p, 'Canela');
  assert.deepEqual(r, { clase: 'texto', valor: 'Canela' });
});

test('flujo sustituto: Sí aplica, ideas pide chips, papa es el reemplazo', () => {
  const p = nuevoTema('sustituto_de', { ingrediente: 'canela', sugerencias: ['clavo de olor', 'nuez moscada'] });
  assert.equal(interpretarRespuestaPendiente(p, 'Sí')?.clase, 'afirmar');
  assert.equal(interpretarRespuestaPendiente(p, 'Quiero que me des ideas')?.clase, 'ideas');
  assert.deepEqual(interpretarRespuestaPendiente(p, 'papa'), { clase: 'texto', valor: 'papa' });
  assert.equal(interpretarRespuestaPendiente(p, 'Quitarlo')?.clase, 'negar');
});

test('porciones: un número suelto solo cuenta si se está preguntando porciones', () => {
  const p = nuevoTema('porciones');
  assert.deepEqual(interpretarRespuestaPendiente(p, '4'), { clase: 'numero', valor: 4 });
  assert.deepEqual(interpretarRespuestaPendiente(p, 'para 8 personas'), { clase: 'numero', valor: 8 });
  const otro = nuevoTema('sustituto_de', { ingrediente: 'canela' });
  assert.deepEqual(interpretarRespuestaPendiente(otro, '4'), { clase: 'texto', valor: '4' });
});

test('ideas fuera de un cambio no se confunden con un sustituto', () => {
  const p = nuevoTema('ingredientes_nevera');
  assert.equal(interpretarRespuestaPendiente(p, 'Quiero que me des ideas')?.clase, 'ideas');
  assert.deepEqual(interpretarRespuestaPendiente(p, 'vainilla, azúcar'), { clase: 'texto', valor: 'vainilla, azúcar' });
});

test('pendiente caduca a los 5 minutos o a los 4 turnos', () => {
  const p = nuevoTema('sustituto_de', { ingrediente: 'canela' });
  assert.equal(pendienteCaduco(p, p.desde + 1000), false);
  assert.equal(pendienteCaduco(p, p.desde + 5 * 60 * 1000 + 1), true);
  const viejo = { ...p, turnos: 4 };
  assert.equal(pendienteCaduco(viejo, p.desde + 1000), true);
  assert.equal(interpretarRespuestaPendiente(p, 'Sí', p.desde + 6 * 60 * 1000)?.clase, 'caduco');
});

test('no se considera la misma pregunta si cambia el ejemplo', () => {
  const a = '¿Lo quito o lo sustituyo por otro? Elige una opción para canela.';
  assert.equal(esMismaPregunta(a, a), true);
  assert.equal(esMismaPregunta(a, '¿Lo quito o lo sustituyo por otro? Elige una opción para canela.'), true);
  assert.equal(esMismaPregunta(null, a), false);
  const otra = reformular(a, 'Toca "Sugerir sustituto" o escribe "clavo de olor".');
  assert.match(otra, /No te seguí/);
  assert.equal(esMismaPregunta(a, otra), false);
});

test('extraerPorciones no se come una lista de ingredientes', () => {
  assert.equal(extraerPorciones('4'), 4);
  assert.equal(extraerPorciones('para 6'), 6);
  assert.equal(extraerPorciones('Canela'), null);
  assert.equal(extraerPorciones('vainilla, azúcar y clavo'), null);
});
