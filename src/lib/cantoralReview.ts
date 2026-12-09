import { getDB } from '@/lib/firebase';
import { ref, update } from 'firebase/database';
import { guardWrite } from '@/lib/firebaseRules';
import { NAVIDAD_NODE, updatedAtMs } from '@/lib/cantoralNavidad';

/**
 * **Modo revisión de MCM Cantoral** (para la revisión de las tiendas).
 *
 * Mientras está encendido, la app MCM Cantoral solo enseña las canciones con
 * la etiqueta `consolacion` (autoras y autores de la Consolación), para que en
 * la revisión no salgan canciones con derechos de terceros. **Sin ningún aviso
 * en la app**: quien la abre ve un cantoral normal, solo que más corto.
 *
 *   songs/cantoralConfig/data/review = { enabled: true, tag: 'consolacion', since: <ms> }
 *
 * Apagado = el campo no existe. Lo lee `parseCantoralConfig` de la app
 * (`mcmcantoral:utils/cantoralConfig.ts`, `reviewTag`) y filtra en memoria
 * (`filterByReviewTag`): `songs/data` NO se toca, así que MCM App, que lee el
 * mismo cantoral, no se entera.
 *
 * Mientras dure, la app también se queda en modo normal aunque Navidad esté
 * encendido (los bloques del evento traen canciones de fuera).
 *
 * Es independiente del «Modo revisión de app» de MCM App (`/profileConfig`).
 *
 * ⚠️ La app lleva una semilla del catálogo dentro del binario (con
 * `cantoralConfig`). Para que el revisor no vea nada más ni el primer segundo,
 * enciende esto ANTES de sacar la build que vas a mandar a revisión: el
 * `snapshot:cantoral` de la build se lleva el interruptor puesto.
 */

export const CANTORAL_REVIEW_TAG = 'consolacion';

export interface CantoralReviewState {
  enabled: boolean;
  tag: string;
  /** ms desde que está encendido, si se sabe. */
  since: number | null;
}

/** Espeja `slugifyTag` de la app (`mcmcantoral:utils/songTags.ts`). */
export function slugifyTag(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Lee `songs/cantoralConfig` (el nodo entero, con `data`). */
export function parseCantoralReview(configNode: unknown): CantoralReviewState {
  const data = (configNode as { data?: Record<string, unknown> } | null)?.data;
  const r = data?.review as Record<string, unknown> | undefined;
  const tag =
    r && typeof r.tag === 'string' && r.tag.trim()
      ? slugifyTag(r.tag)
      : CANTORAL_REVIEW_TAG;
  const enabled = !!r && r.enabled === true && !!tag;
  const since = r && typeof r.since === 'number' ? r.since : null;
  return { enabled, tag, since };
}

export interface ReviewSongsSummary {
  total: number;
  visible: number;
  categories: { key: string; title: string; songs: string[] }[];
}

/**
 * Qué canciones verá la app en modo revisión (mismo criterio que la app:
 * etiqueta en slug y sin borradores ni pendientes). `songsNode` es `songs`
 * entero, con `data`.
 */
export function summarizeReviewSongs(
  songsNode: unknown,
  tag: string = CANTORAL_REVIEW_TAG,
): ReviewSongsSummary {
  const data = (songsNode as { data?: unknown } | null)?.data;
  const out: ReviewSongsSummary = { total: 0, visible: 0, categories: [] };
  if (!data || typeof data !== 'object') return out;
  for (const [key, raw] of Object.entries(data as Record<string, unknown>)) {
    const cat = raw as { categoryTitle?: unknown; songs?: unknown } | null;
    if (!cat || !Array.isArray(cat.songs)) continue;
    const published = cat.songs.filter((s) => {
      const st = (s as { status?: unknown })?.status;
      return st !== 'pendiente' && st !== 'borrador';
    });
    out.total += published.length;
    const titles = published
      .filter((s) => {
        const tags = (s as { tags?: unknown })?.tags;
        return (
          Array.isArray(tags) &&
          tags.some((t) => typeof t === 'string' && slugifyTag(t) === tag)
        );
      })
      .map((s) => String((s as { title?: unknown })?.title ?? '—'));
    if (titles.length) {
      out.visible += titles.length;
      out.categories.push({
        key,
        title: typeof cat.categoryTitle === 'string' ? cat.categoryTitle : key,
        songs: titles,
      });
    }
  }
  return out;
}

/** Rutas para `update()` sobre `songs/cantoralConfig`. */
export function buildReviewPatch(
  enabled: boolean,
  previousUpdatedAt: unknown,
  now: number = Date.now(),
): Record<string, unknown> {
  return {
    'data/review': enabled
      ? { enabled: true, tag: CANTORAL_REVIEW_TAG, since: now }
      : null,
    // Siempre mayor que el anterior: la app solo baja el nodo si es mayor.
    updatedAt: Math.max(now, updatedAtMs(previousUpdatedAt) + 1),
  };
}

/** Enciende o apaga el modo revisión de MCM Cantoral. Lanza si falla. */
export async function saveCantoralReview(
  enabled: boolean,
  previousUpdatedAt: unknown,
): Promise<void> {
  await guardWrite(NAVIDAD_NODE, 'Cantoral · Revisión', () =>
    update(ref(getDB(), NAVIDAD_NODE), buildReviewPatch(enabled, previousUpdatedAt)),
  );
}
