// lib/sustitutos.ts
// Reemplazos típicos de cocina peruana/latina y corrección de nombres mal escritos.

export type Uso = 'dulce' | 'salado' | 'ambos';

export type EntradaSustituto = { opciones: string[]; uso: Uso };

export type ResultadoCorreccion = { texto: string; ambiguos?: [string, string] };

/** Singular de una palabra: papas→papa, lentejas→lenteja, frijoles→frijol, nueces→nuez. No toca "res". */
function singularPalabra(w: string): string {
  if (!w || w.length <= 3) return w;
  if (w.length > 4 && w.endsWith('ces')) return `${w.slice(0, -3)}z`;
  if (w.length > 4 && w.endsWith('les')) return w.slice(0, -2);
  if (w.endsWith('s')) return w.slice(0, -1);
  return w;
}

/** Minúsculas, sin tildes y sin plural de la última palabra: "Zanahorias" = "zanahoria", "carne de res" se queda igual. */
export function claveIng(t: string): string {
  const x = (t ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  if (!x) return x;
  const partes = x.split(/\s+/);
  partes[partes.length - 1] = singularPalabra(partes[partes.length - 1]);
  return partes.join(' ');
}

function sinTildes(t: string): string {
  return (t ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

/** Errores de tipeo que queremos reconocer sí o sí. */
const ALIAS: Record<string, string> = {
  'clave de olof': 'clavo de olor',
  'clavo de olof': 'clavo de olor',
  canella: 'canela',
  azucar: 'azúcar',
  zanaoria: 'zanahoria',
};

/**
 * Reemplazos más comunes. Las claves se buscan con claveIng.
 * `uso` evita sugerir papa en un arroz con leche o miel en un lomo saltado.
 */
export const SUSTITUTOS: Record<string, EntradaSustituto> = {
  canela: { opciones: ['clavo de olor', 'nuez moscada', 'anís', 'vainilla'], uso: 'dulce' },
  leche: { opciones: ['leche evaporada', 'leche de coco', 'leche en polvo'], uso: 'ambos' },
  huevo: { opciones: ['plátano maduro', 'linaza molida', 'yogur natural'], uso: 'ambos' },
  papa: { opciones: ['camote', 'yuca', 'zapallo'], uso: 'salado' },
  cebolla: { opciones: ['cebolla china', 'puerro', 'chalota'], uso: 'salado' },
  ajo: { opciones: ['ajo en polvo', 'cebolla china'], uso: 'salado' },
  'aji amarillo': { opciones: ['ají panca', 'pimiento rojo', 'ají mirasol'], uso: 'salado' },
  culantro: { opciones: ['perejil', 'cilantro', 'huacatay'], uso: 'salado' },
  cilantro: { opciones: ['culantro', 'perejil'], uso: 'salado' },
  zanahoria: { opciones: ['zapallo', 'calabacín', 'camote'], uso: 'salado' },
  arroz: { opciones: ['quinua', 'avena', 'cebada'], uso: 'ambos' },
  pollo: { opciones: ['pavo', 'pescado', 'soya'], uso: 'salado' },
  limon: { opciones: ['vinagre blanco', 'naranja agria', 'limón sutil'], uso: 'ambos' },
  azucar: { opciones: ['miel', 'panela', 'chancaca'], uso: 'dulce' },
  mantequilla: { opciones: ['aceite', 'margarina'], uso: 'ambos' },
  tomate: { opciones: ['salsa de tomate', 'pimiento rojo'], uso: 'salado' },
  harina: { opciones: ['harina de arroz', 'avena molida', 'maicena'], uso: 'ambos' },
  oregano: { opciones: ['tomillo', 'albahaca'], uso: 'salado' },
  vinagre: { opciones: ['limón', 'vino blanco'], uso: 'salado' },
  aceite: { opciones: ['mantequilla', 'margarina'], uso: 'ambos' },
  carne: { opciones: ['pollo', 'pavo', 'res'], uso: 'salado' },
  pescado: { opciones: ['pollo', 'atún'], uso: 'salado' },
  camote: { opciones: ['papa', 'zapallo', 'yuca'], uso: 'ambos' },
  yuca: { opciones: ['papa', 'camote'], uso: 'salado' },
  zapallo: { opciones: ['camote', 'zanahoria'], uso: 'ambos' },
  pimiento: { opciones: ['ají amarillo', 'tomate'], uso: 'salado' },
  'aji panca': { opciones: ['ají amarillo', 'pimentón', 'ají mirasol'], uso: 'salado' },
  jengibre: { opciones: ['cúrcuma', 'limón'], uso: 'ambos' },
  kion: { opciones: ['jengibre', 'cúrcuma'], uso: 'ambos' },
  vainilla: { opciones: ['canela', 'esencia de vainilla'], uso: 'dulce' },
  'clavo de olor': { opciones: ['canela', 'nuez moscada'], uso: 'dulce' },
  'leche condensada': { opciones: ['leche evaporada', 'manjar blanco'], uso: 'dulce' },
  'leche evaporada': { opciones: ['leche', 'crema de leche'], uso: 'ambos' },
  chancaca: { opciones: ['panela', 'miel', 'azúcar rubia'], uso: 'dulce' },
  huacatay: { opciones: ['culantro', 'hierbabuena'], uso: 'salado' },
  comino: { opciones: ['pimentón', 'orégano'], uso: 'salado' },
  cerdo: { opciones: ['pollo', 'res'], uso: 'salado' },
  res: { opciones: ['cerdo', 'pollo'], uso: 'salado' },
  platano: { opciones: ['camote', 'plátano maduro'], uso: 'ambos' },
  choclo: { opciones: ['maíz', 'arveja'], uso: 'salado' },
  soya: { opciones: ['pollo', 'champiñones'], uso: 'salado' },
  crema: { opciones: ['leche evaporada', 'yogur'], uso: 'ambos' },
  queso: { opciones: ['queso fresco', 'ricotta'], uso: 'ambos' },
  mayonesa: { opciones: ['yogur', 'palta'], uso: 'salado' },
  palta: { opciones: ['mayonesa', 'yogur'], uso: 'salado' },
  naranja: { opciones: ['limón', 'mandarina'], uso: 'ambos' },
  chocolate: { opciones: ['cacao', 'cocoa'], uso: 'dulce' },
  avena: { opciones: ['quinua', 'harina'], uso: 'ambos' },
  fideo: { opciones: ['arroz', 'tallarín'], uso: 'salado' },
  caldo: { opciones: ['agua', 'vino'], uso: 'salado' },
  vino: { opciones: ['caldo', 'vinagre'], uso: 'ambos' },
  'aji limo': { opciones: ['rocoto', 'ají amarillo', 'limón'], uso: 'salado' },
  rocoto: { opciones: ['ají limo', 'ají amarillo'], uso: 'salado' },
  olluco: { opciones: ['papa', 'oca', 'yuca'], uso: 'salado' },
  pallare: { opciones: ['frijoles', 'habas', 'lentejas'], uso: 'salado' },
  quinua: { opciones: ['arroz', 'kiwicha', 'avena'], uso: 'ambos' },
  kiwicha: { opciones: ['quinua', 'avena'], uso: 'ambos' },
  pisco: { opciones: ['vino blanco', 'limón'], uso: 'ambos' },
  'chicha de jora': { opciones: ['chicha morada', 'cerveza'], uso: 'salado' },
  'queso fresco': { opciones: ['ricotta', 'queso cottage'], uso: 'ambos' },
  'queso parmesano': { opciones: ['queso andino', 'pecorino'], uso: 'salado' },
  pecana: { opciones: ['nueces', 'almendras', 'maní'], uso: 'dulce' },
  pasa: { opciones: ['higos secos', 'dátiles', 'arándanos'], uso: 'dulce' },
  maicena: { opciones: ['harina', 'chuño', 'tapioca'], uso: 'ambos' },
  levadura: { opciones: ['polvo de hornear', 'bicarbonato'], uso: 'ambos' },
  'polvo de hornear': { opciones: ['levadura', 'bicarbonato'], uso: 'ambos' },
  'aji mirasol': { opciones: ['ají panca', 'ají amarillo'], uso: 'salado' },
  'maiz morado': { opciones: ['chicha morada', 'arándanos'], uso: 'dulce' },
  mani: { opciones: ['pecanas', 'almendras'], uso: 'ambos' },
  coco: { opciones: ['leche de coco', 'coco rallado'], uso: 'dulce' },
  hierbabuena: { opciones: ['huacatay', 'menta'], uso: 'ambos' },
  perejil: { opciones: ['culantro', 'cilantro'], uso: 'salado' },
  albahaca: { opciones: ['orégano', 'huacatay'], uso: 'salado' },
  pimenton: { opciones: ['ají panca', 'comino'], uso: 'salado' },
  oca: { opciones: ['olluco', 'papa', 'camote'], uso: 'salado' },
  haba: { opciones: ['arveja', 'pallares'], uso: 'salado' },
  lenteja: { opciones: ['pallares', 'frijoles'], uso: 'salado' },
  frijol: { opciones: ['pallares', 'lentejas'], uso: 'salado' },
  atun: { opciones: ['pescado', 'pollo'], uso: 'salado' },
  pavo: { opciones: ['pollo', 'pavo molido'], uso: 'salado' },
  miel: { opciones: ['chancaca', 'panela'], uso: 'dulce' },
  panela: { opciones: ['chancaca', 'miel'], uso: 'dulce' },
  'manjar blanco': { opciones: ['leche condensada', 'dulce de leche'], uso: 'dulce' },
  cacao: { opciones: ['chocolate', 'cocoa'], uso: 'dulce' },
  anis: { opciones: ['canela', 'hinojo'], uso: 'dulce' },
  'nuez moscada': { opciones: ['canela', 'clavo de olor'], uso: 'dulce' },
  chuno: { opciones: ['maicena', 'harina de papa'], uso: 'ambos' },
  'chicha morada': { opciones: ['jugo de uva', 'maíz morado'], uso: 'dulce' },
  aceituna: { opciones: ['alcaparras', 'pimiento'], uso: 'salado' },
  alcaparra: { opciones: ['aceitunas', 'pepinillos'], uso: 'salado' },
  apio: { opciones: ['perejil', 'zanahoria'], uso: 'salado' },
  arveja: { opciones: ['choclo', 'habas'], uso: 'salado' },
  tallarin: { opciones: ['fideos', 'arroz'], uso: 'salado' },
  yogur: { opciones: ['leche', 'crema'], uso: 'ambos' },
  bicarbonato: { opciones: ['polvo de hornear', 'levadura'], uso: 'ambos' },
  'esencia de vainilla': { opciones: ['vainilla', 'canela'], uso: 'dulce' },
  menta: { opciones: ['hierbabuena', 'huacatay'], uso: 'ambos' },
  'azucar rubia': { opciones: ['chancaca', 'panela'], uso: 'dulce' },
};

const RE_DULCE = /postre|dulce|arroz con leche|mazamorra|flan|torta|pastel|galleta|helado|brownie|keke|cake|suspiro|picarone|alfajor|chocolate|churro|bud[ií]n|king kong|tejas?|manjar/i;
const RE_SALADO = /saltado|ceviche|lomo|sopa|estofado|guiso|aji de gallina|causa|tacu|seco |arroz con pollo|parrilla|chicharr[oó]n|anticucho|escabeche|chupe|aguadito|caucau|carapulcra/i;

/** true = postre, false = plato de fondo, null = no se sabe. */
export function esRecetaDulce(nombre?: string, etiquetas: string[] = []): boolean | null {
  const texto = `${nombre ?? ''} ${etiquetas.join(' ')}`;
  if (RE_DULCE.test(texto)) return true;
  if (RE_SALADO.test(texto)) return false;
  return null;
}

const INGREDIENTES_COMUNES = [
  'canela', 'clavo de olor', 'nuez moscada', 'anís', 'vainilla', 'leche', 'leche evaporada',
  'leche de coco', 'huevo', 'papa', 'camote', 'yuca', 'zapallo', 'cebolla', 'cebolla china',
  'ajo', 'ají amarillo', 'ají panca', 'ají limo', 'rocoto', 'pimiento rojo', 'culantro',
  'cilantro', 'perejil', 'zanahoria', 'arroz', 'quinua', 'kiwicha', 'fideos', 'pollo', 'pavo',
  'pescado', 'soya', 'limón', 'vinagre blanco', 'azúcar', 'miel', 'panela', 'chancaca',
  'mantequilla', 'aceite', 'margarina', 'tomate', 'harina', 'orégano', 'jengibre', 'kion',
  'queso', 'queso fresco', 'queso parmesano', 'palta', 'choclo', 'arveja', 'plátano', 'naranja',
  'comino', 'huacatay', 'cerdo', 'res', 'atún', 'calabacín', 'puerro', 'olluco', 'pallares',
  'pisco', 'chicha de jora', 'leche condensada', 'pecanas', 'pasas', 'maicena', 'levadura',
  'polvo de hornear', 'oca', 'habas', 'lentejas', 'frijoles', 'coco', 'maní', 'chuño',
];

/** Nombres contra los que se corrigen errores de tipeo (diccionario + lista común). */
export function catalogoSustitutos(): string[] {
  const nombres = new Set<string>();
  for (const [k, entrada] of Object.entries(SUSTITUTOS)) {
    nombres.add(k);
    for (const v of entrada.opciones) nombres.add(v);
  }
  for (const n of INGREDIENTES_COMUNES) nombres.add(n);
  for (const v of Object.values(ALIAS)) nombres.add(v);
  return Array.from(nombres);
}

export function distancia(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const prev = new Array<number>(n + 1);
  const cur = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      const costo = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + costo);
    }
    for (let j = 0; j <= n; j++) prev[j] = cur[j];
  }
  return prev[n];
}

function mismoNombre(a: string, b: string): boolean {
  const x = claveIng(a);
  const y = claveIng(b);
  if (!x || !y) return false;
  return x === y || x.split(' ').some((w) => claveIng(w) === y) || y.split(' ').some((w) => claveIng(w) === x);
}

function recetaTiene(nombres: string[], ing: string): boolean {
  return nombres.some((n) => mismoNombre(n, ing));
}

function entradaDe(ingrediente: string): EntradaSustituto | null {
  const k = claveIng(ingrediente);
  if (SUSTITUTOS[k]) return SUSTITUTOS[k];
  for (const [clave, entrada] of Object.entries(SUSTITUTOS)) {
    if (mismoNombre(clave, ingrediente) || k.includes(clave) || clave.includes(k)) return entrada;
  }
  return null;
}

function compatibleConReceta(uso: Uso, dulce: boolean | null): boolean {
  if (uso === 'ambos' || dulce === null) return true;
  return dulce ? uso === 'dulce' : uso === 'salado';
}

/**
 * Hasta 3 sustitutos que la receta aún no lleva, que el usuario no excluyó
 * y que encajan con el tipo de plato (dulce / salado).
 */
export function sugerirSustitutos(
  ingrediente: string,
  receta: { ingrediente: { nombre: string } }[] | string[] | null | undefined,
  excluidos: string[] = [],
  recetaMeta?: { nombre?: string; etiquetas?: string[] },
): string[] {
  const nombres = (receta ?? []).map((x) => (typeof x === 'string' ? x : x.ingrediente.nombre));
  const entrada = entradaDe(ingrediente);
  if (!entrada) return [];
  const dulce = esRecetaDulce(recetaMeta?.nombre, recetaMeta?.etiquetas ?? []);
  if (!compatibleConReceta(entrada.uso, dulce)) return [];
  return entrada.opciones
    .filter((s) => !recetaTiene(nombres, s))
    .filter((s) => !excluidos.some((e) => mismoNombre(e, s)))
    .filter((s) => claveIng(s) !== claveIng(ingrediente))
    .slice(0, 3);
}

/** ≤ 1 en palabras cortas (hasta 5 letras); ≤ 2 si son más largas. */
export function umbralTipeo(longitud: number): number {
  return longitud <= 5 ? 1 : 2;
}

/**
 * Corrige un nombre mal escrito.
 * Solo altera el texto si NO está en el catálogo y hay un candidato único dentro del umbral.
 * Palabras de menos de 4 letras no se tocan. Si hay empate, `ambiguos` trae las dos opciones.
 */
export function resolverCorreccion(texto: string, catalogo: string[]): ResultadoCorreccion {
  const crudo = (texto ?? '').trim();
  if (!crudo) return { texto: crudo };
  const k = sinTildes(crudo);
  if (ALIAS[k]) return { texto: ALIAS[k] };

  for (const c of catalogo) {
    if (sinTildes(c) === k || mismoNombre(c, crudo)) return { texto: c };
  }

  if (k.length < 4) return { texto: crudo };

  const max = umbralTipeo(k.length);
  const candidatos: { nombre: string; d: number }[] = [];
  const vistos = new Set<string>();
  for (const c of catalogo) {
    const ck = sinTildes(c);
    if (!ck || ck.length < 4) continue;
    const d = distancia(k, ck);
    if (d === 0 || d > max) continue;
    const marca = claveIng(c);
    if (vistos.has(marca)) continue;
    vistos.add(marca);
    candidatos.push({ nombre: c, d });
  }
  if (candidatos.length === 0) return { texto: crudo };
  candidatos.sort((a, b) => a.d - b.d);
  const mejor = candidatos[0].d;
  const empate = candidatos.filter((c) => c.d === mejor);
  if (empate.length === 1) return { texto: empate[0].nombre };
  return { texto: crudo, ambiguos: [empate[0].nombre, empate[1].nombre] };
}

/** Atajo: devuelve el texto corregido (si hay empate, deja el original). */
export function corregirIngrediente(texto: string, catalogo: string[]): string {
  return resolverCorreccion(texto, catalogo).texto;
}
