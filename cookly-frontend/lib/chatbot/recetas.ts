// lib/chatbot/recetas.ts
// Cómo elegir una receta y un cache corto de GET /recetas/{id}.
import { api } from '../api';
import { claveIng, esRecetaDulce } from '../sustitutos';

/** Cosas de casa: no se listan como faltantes, salvo que la persona las haya nombrado. */
export const DESPENSA = new Set(['sal', 'pimienta', 'aceite', 'agua', 'azucar']);

const TTL_MS = 3 * 60 * 1000;
const cache = new Map<number, { det: any; en: number }>();

export async function detalleReceta(id: number): Promise<any> {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.en < TTL_MS) return hit.det;
  const { data } = await api.get(`/recetas/${id}`);
  cache.set(id, { det: data, en: Date.now() });
  return data;
}

export function _resetCacheRecetas() {
  cache.clear();
}

export function _ponerCacheReceta(id: number, det: any) {
  cache.set(id, { det, en: Date.now() });
}

export function dichosNombro(nombre: string, dichos: string[]): boolean {
  const k = claveIng(nombre);
  return !!k && dichos.some((d) => {
    const x = claveIng(d);
    return x === k || x.split(' ').some((w) => claveIng(w) === k) || k.split(' ').some((w) => claveIng(w) === x);
  });
}

export function faltantesVisibles(faltantes: string[], dichos: string[]): string[] {
  return (faltantes ?? []).filter((f) => {
    const k = claveIng(f);
    if (!k) return false;
    if (DESPENSA.has(k) && !dichosNombro(f, dichos)) return false;
    return true;
  });
}

export type PuntosCandidata = {
  usados: number;
  faltaImp: number;
  noUsa: number;
  coincidencia: number;
};

export function puntuarCandidata(
  usados: string[],
  dichos: string[],
  faltantes: string[],
  coincidencia: number,
): PuntosCandidata {
  const faltaImp = faltantesVisibles(faltantes, dichos).length;
  const noUsa = dichos.filter((d) => !dichosNombro(d, usados)).length;
  return { usados: usados.length, faltaImp, noUsa, coincidencia };
}

export function compararCandidatas(a: PuntosCandidata, b: PuntosCandidata): number {
  return b.usados - a.usados || a.faltaImp - b.faltaImp || b.coincidencia - a.coincidencia;
}

/** Válida si usa todo lo que la persona nombró, aunque falten otros ingredientes. */
export function coincidenciaBuena(puntos: PuntosCandidata): boolean {
  return puntos.noUsa === 0;
}

const ING_DULCES = ['vainilla', 'canela', 'chocolate', 'cacao', 'clavo de olor', 'nuez moscada', 'leche condensada'];
const ING_SALADOS = ['pollo', 'carne', 'res', 'cerdo', 'pescado', 'lomo', 'aji amarillo', 'carne de res'];

/** true = busca postre, false = plato de fondo, null = no se sabe. */
export function intencionDulce(dichos: string[], pedido = ''): boolean | null {
  const t = pedido.toLowerCase();
  if (/\b(postre|dulce|torta|flan|mazamorra|brownie|helado)\b/i.test(t)) return true;
  if (/\b(qu[eé] cocino|cocinar|almuerzo|cena|plato de fondo)\b/i.test(t)) return false;
  const hayD = ING_DULCES.some((x) => dichosNombro(x, dichos));
  const hayS = ING_SALADOS.some((x) => dichosNombro(x, dichos));
  if (hayS && !hayD) return false;
  if (hayD && !hayS) return true;
  if (hayS) return false;
  return null;
}

/** ¿Esta receta encaja con postre o con plato salado? Si no se sabe, se deja pasar. */
export function encajaIntencion(nombre: string, etiquetas: string[], quiereDulce: boolean | null): boolean {
  if (quiereDulce === null) return true;
  const dulce = esRecetaDulce(nombre, etiquetas);
  if (dulce === null) return true;
  return quiereDulce === dulce;
}
