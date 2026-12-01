// Idioma del reconocimiento y de la voz: el del teléfono si es español, si no es-PE.

export function idiomaVoz(locale?: string): string {
  const n = (locale ?? Intl.DateTimeFormat().resolvedOptions().locale ?? '').replace('_', '-');
  if (/^es([-]|$)/i.test(n)) return n;
  return 'es-PE';
}
