// lib/chatbot/conversacion.ts
// Qué está esperando el chef y cómo interpretar un "sí", un "no" o unas ideas.

export type TipoPendiente = 'ingrediente_a_cambiar' | 'sustituto_de' | 'porciones' | 'ingredientes_nevera';

export type TemaPendiente = {
  tipo: TipoPendiente;
  ingrediente?: string;
  sugerencias?: string[];
  desde: number;
  turnos: number;
};

const RE_AFIRMA = /^(s[ií]|claro|dale|ok+|okay|ya|vale|bueno|por favor)([.!¡?¿\s]|$)/i;
const RE_NIEGA = /\b(sin reemplazo|d[eé]jalo as[ií]|solo qu[ií]talo|qu[ií]talo( sin)?|quitarlo|no (lo )?(reemplac|sustitu|cambies))\b/i;
const RE_NIEGA_CORTA = /^(no|nop)([.!¡?¿\s]|$)/i;
const RE_IDEAS = /\b(sugi[eé]reme|suger(ir|encia)?|sugerir sustituto|ideas?|dame ideas|quiero ideas|quiero que me (des|de) ideas|cu[aá]l me recomiendas?|por cu[aá]l|sustituir[ií]as|cambiar[ií]as)\b/i;
const RE_TENGO_OTRO = /\b(tengo otro|otro ingrediente|en su lugar)\b/i;

export function esAfirmacion(texto: string): boolean {
  return RE_AFIRMA.test(texto.trim());
}

export function esNegacion(texto: string): boolean {
  const t = texto.trim();
  return RE_NIEGA.test(t) || RE_NIEGA_CORTA.test(t);
}

export function esPedidoIdeas(texto: string): boolean {
  return RE_IDEAS.test(texto.trim());
}

export function pideOtroIngrediente(texto: string): boolean {
  return RE_TENGO_OTRO.test(texto.trim());
}

export function pendienteCaduco(p: TemaPendiente | null, ahora = Date.now()): boolean {
  if (!p) return true;
  return ahora - p.desde > 5 * 60 * 1000 || p.turnos >= 4;
}

export function nuevoTema(tipo: TipoPendiente, extra: Partial<TemaPendiente> = {}): TemaPendiente {
  return { tipo, desde: Date.now(), turnos: 0, ...extra };
}

/** Si la pregunta nueva es casi la misma que la anterior, hay que reformular. */
export function esMismaPregunta(anterior: string | null | undefined, siguiente: string): boolean {
  if (!anterior) return false;
  const a = anterior.toLowerCase().replace(/[^a-záéíóúñü\s]/g, '').trim();
  const b = siguiente.toLowerCase().replace(/[^a-záéíóúñü\s]/g, '').trim();
  if (a === b) return true;
  const palabrasA = new Set(a.split(/\s+/).filter((w) => w.length > 3));
  const palabrasB = b.split(/\s+/).filter((w) => w.length > 3);
  if (palabrasB.length === 0) return false;
  const comunes = palabrasB.filter((w) => palabrasA.has(w)).length;
  return comunes / palabrasB.length >= 0.7;
}

export function reformular(pregunta: string, ejemplo: string): string {
  return `No te seguí del todo. ${ejemplo}`;
}

export type AccionPendiente =
  | { clase: 'caduco' }
  | { clase: 'numero'; valor: number }
  | { clase: 'negar' }
  | { clase: 'otro' }
  | { clase: 'ideas' }
  | { clase: 'afirmar' }
  | { clase: 'texto'; valor: string };

/** "4", "para 4", "x 8 personas". */
export function extraerPorciones(texto: string): number | null {
  const t = texto.trim();
  const solo = t.match(/^(?:para|x|por)?\s*(\d{1,3})\s*(?:personas?|porciones|comensales|pax)?\.?$/i);
  if (solo) return Number(solo[1]);
  const embebido = t.match(/(?:para|x|por)\s*(\d{1,3})(?:\s*(?:personas?|porciones|comensales|pax))?/i);
  return embebido ? Number(embebido[1]) : null;
}

/**
 * Cómo hay que leer el siguiente mensaje según lo que el chef acaba de preguntar.
 * "sí / no / ideas" se resuelven aquí, no como charla suelta.
 */
export function interpretarRespuestaPendiente(
  pendiente: TemaPendiente | null,
  texto: string,
  ahora = Date.now(),
): AccionPendiente | null {
  if (!pendiente) return null;
  if (pendienteCaduco(pendiente, ahora)) return { clase: 'caduco' };
  const t = texto.trim();
  if (pendiente.tipo === 'porciones') {
    const n = extraerPorciones(t);
    if (n != null) return { clase: 'numero', valor: n };
  }
  if (esNegacion(t)) return { clase: 'negar' };
  if (pideOtroIngrediente(t)) return { clase: 'otro' };
  if (esPedidoIdeas(t)) return { clase: 'ideas' };
  if (esAfirmacion(t)) return { clase: 'afirmar' };
  return { clase: 'texto', valor: t };
}
