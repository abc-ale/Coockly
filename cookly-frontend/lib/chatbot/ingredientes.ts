// lib/chatbot/ingredientes.ts
// Cómo leer "vainilla, azúcar, clave de olof" y el catálogo contra el que se corrige.
import { api } from '../api';
import { catalogoSustitutos, claveIng, corregirIngrediente } from '../sustitutos';

const NO_ES_ING = new Set([
  'ideas', 'idea', 'por', 'cual', 'quiero', 'que', 'me', 'des', 'de', 'dame', 'algo', 'sustituto',
  'reemplazo', 'hola', 'si', 'sí', 'no', 'ok', 'claro', 'dale', 'ya', 'con', 'cual', 'lo', 'la', 'el',
]);

const TTL_MS = 10 * 60 * 1000;

type CacheCatalogo = { nombres: string[]; ids: Record<string, number>; en: number };

let cache: CacheCatalogo | null = null;

/** Quita artículos y "sin" del inicio: "la canela", "sin canela". */
export function quitarArticulos(t: string): string {
  return t
    .toLowerCase()
    .replace(/[.!?¿¡]/g, '')
    .replace(/^(sin|la|el|los|las|un|una|unos|unas)\s+/i, '')
    .trim();
}

export function partirNombres(trozo: string): string[] {
  return trozo
    .replace(/[.!?¿¡]/g, '')
    .split(/,|\sy\s|\se\s|\sni\s/)
    .map((s) => s.replace(/^(un|una|unos|unas|el|la|los|las|de|algo de|sin)\s+/, '').trim())
    .filter((s) => s.length > 1 && s.split(' ').length <= 4 && !NO_ES_ING.has(s.toLowerCase()));
}

/** Dos o más nombres separados por coma o "y": no hace falta que digan "tengo". */
export function pareceListaIngredientes(texto: string): boolean {
  return partirNombres(texto).length >= 2;
}

/**
 * Saca ingredientes de "tengo pollo y arroz" o de una lista suelta ("vainilla, azúcar, clavo").
 * `forzarLista`: también un solo nombre (cuando el chef ya preguntó qué hay en la nevera).
 */
export function ingredientesDe(texto: string, catalogo: string[] = [], forzarLista = false): string[] {
  const lower = texto.toLowerCase();
  const m = lower.match(/(?:tengo|hay|con|usar|me quedan|me sobran)\s+(.+)/);
  const trozo = m ? m[1] : lower;
  if (!m && !forzarLista && !pareceListaIngredientes(trozo)) return [];
  return partirNombres(trozo).map((s) => corregirIngrediente(s, catalogo));
}

export function catalogoEnMemoria(): string[] {
  return cache?.nombres?.length ? cache.nombres : catalogoSustitutos();
}

export function idDeCatalogo(nombre: string): number | null {
  const k = claveIng(nombre);
  if (!k || !cache) return null;
  return cache.ids[k] ?? null;
}

/** GET /ingredientes (sesión). Si falla, se usa el diccionario local. */
export async function cargarCatalogoIngredientes(): Promise<string[]> {
  if (cache && Date.now() - cache.en < TTL_MS) return cache.nombres;
  try {
    const { data } = await api.get('/ingredientes', { sinCerrarSesion: true });
    const lista = Array.isArray(data) ? data : [];
    const nombres: string[] = [];
    const ids: Record<string, number> = {};
    const vistos = new Set<string>();
    for (const x of lista) {
      const n = String(x?.nombre ?? '').trim();
      if (!n) continue;
      const k = claveIng(n);
      if (!k || vistos.has(k)) continue;
      vistos.add(k);
      nombres.push(n);
      if (typeof x.id === 'number') ids[k] = x.id;
    }
    if (nombres.length === 0) return catalogoSustitutos();
    cache = { nombres, ids, en: Date.now() };
    return nombres;
  } catch {
    return catalogoEnMemoria();
  }
}

export function limpiarCatalogoIngredientes() {
  cache = null;
}

/** Solo para pruebas. */
export function _resetCatalogoIngredientes() {
  limpiarCatalogoIngredientes();
}

export function _ponerCatalogoIngredientes(nombres: string[], ids: Record<string, number> = {}) {
  cache = { nombres, ids, en: Date.now() };
}
