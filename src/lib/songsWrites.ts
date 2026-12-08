/**
 * Escrituras de `/songs` desde el guardado de la sección **Cantoral**.
 *
 * `/songs` comparte árbol con cosas que NO edita esa sección y que se
 * publican por otro lado:
 *
 *  - `cantoralConfig`: lo gobierna **Cantoral · Navidad** (escritura granular,
 *    `src/lib/cantoralNavidad.ts`).
 *  - `packs`, `tags`, `editor`: los publica el repo `mcmapp-cantoral`.
 *
 * Antes el guardado hacía `set('/songs', copiaDeLaPestaña)`. Esa copia se
 * toma al abrir la sección y envejece: al guardar (o en el autoguardado de
 * 10 s) devolvía a Firebase el `cantoralConfig` y los `packs` de hace horas.
 * El efecto visto: el bloque del evento de Navidad «volvía solo» al anterior
 * aunque se cambiara y se guardara, y un pack recién publicado desaparecía.
 *
 * Por eso aquí solo se escriben las claves que sí son de la sección Cantoral,
 * una a una (`update()` multi-path), y las protegidas jamás se tocan.
 */

/** Hijos de `/songs` que el guardado de la sección Cantoral nunca escribe. */
export const SONGS_PROTECTED_KEYS = [
  'cantoralConfig',
  'packs',
  'tags',
  'editor',
] as const;

/**
 * Rutas absolutas a escribir (`songs/<clave>`) a partir del valor local de
 * `songs`. Omite las claves protegidas y las que valen `undefined`.
 */
export function buildSongsWrites(value: unknown): Record<string, unknown> {
  const writes: Record<string, unknown> = {};
  if (!value || typeof value !== 'object') return writes;
  const protectedKeys = new Set<string>(SONGS_PROTECTED_KEYS);
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (protectedKeys.has(key) || child === undefined) continue;
    writes[`songs/${key}`] = child;
  }
  return writes;
}
