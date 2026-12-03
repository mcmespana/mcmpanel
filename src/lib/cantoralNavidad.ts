import { getDB } from '@/lib/firebase';
import { ref, update } from 'firebase/database';
import { guardWrite } from '@/lib/firebaseRules';

/**
 * **Modo Navidad de MCM Cantoral** — lectura, validación y escritura de
 * `songs/cantoralConfig`.
 *
 * Es el interruptor con el que la app MCM Cantoral se convierte en la
 * herramienta de una jornada (Villancicos Solidarios, 19/12/2026): tarjeta del
 * evento en Inicio, «Unirme al directo» a un toque y la categoría destacada
 * la primera. Contrato y comportamiento en la app: repo `mcmcantoral`,
 * `docs/planes/fork-cantoral/02-datos-offline.md` §7 y `utils/cantoralConfig.ts`
 * (**este fichero espeja `parseCantoralConfig` y `effectiveMode` de la app**).
 *
 * Forma del nodo (`{ updatedAt, data }`):
 *
 *   songs/cantoralConfig = {
 *     updatedAt: <ms>,
 *     data: {
 *       mode: 'navidad' | 'normal',
 *       from?: 'YYYY-MM-DD', to?: 'YYYY-MM-DD',   // fuera de la ventana: normal
 *       featuredCategory?: '<clave de songs/data>',
 *       event?: { title, place?, date?, packs: string[], liveKey?, liveTransport?,
 *                 leadPinHash? },   // huella del «código para dirigir», nunca en claro
 *       // …y otros campos que NO son de esta pantalla (livePresets, reactions,
 *       // maintenance, minAppVersion, volumeButtons): no se tocan.
 *     }
 *   }
 *
 * ⚠️ **Escritura granular.** Se escribe con `update()` solo sobre las rutas de
 * esta pantalla (`data/mode`, `data/event`…), NO por el guardado de nodo
 * completo de `JSONManager` (que haría `set('/songs')` y se llevaría por
 * delante `packs`, `tags` y las colas de la app). Y se sube `updatedAt` en
 * milisegundos, **siempre mayor que el anterior**: la app solo baja el nodo si
 * el remoto es mayor que el suyo (`services/catalog/logic.ts`).
 */

export const NAVIDAD_NODE = 'songs/cantoralConfig';

/**
 * Espeja `contentHash` de la app (`mcmcantoral:services/live/protocol.ts`):
 * FNV-1a de 32 bits en base 36. **Byte a byte igual**: la app comprueba el
 * código que teclea quien dirige contra lo que se guarda aquí.
 */
export function contentHash(text: string | undefined | null): string {
  let h = 0x811c9dc5;
  const s = text ?? '';
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

/**
 * `songs/cantoralConfig/data/event.leadPinHash`: huella del «código para
 * dirigir» del evento. Depende de la clave del directo, así que si esta
 * cambia, la huella guardada deja de valer. El código no se guarda en claro.
 * Vector fijo (calculado con la función de la app):
 * `eventLeadHash('villancicos-2026', '1234') === '1exekay'`.
 */
export function eventLeadHash(liveKey: string, code: string): string {
  return contentHash('evento:' + liveKey + ':' + code.trim());
}

/** El código para dirigir: exactamente 4 cifras. */
export const LEAD_CODE_RE = /^\d{4}$/;

export type LiveTransport = 'both' | 'local' | 'cloud';

export const LIVE_TRANSPORT_LABEL: Record<LiveTransport, string> = {
  both: 'Los dos (wifi del coro e internet)',
  local: 'Solo wifi del coro',
  cloud: 'Solo internet',
};

/** Lo que edita la pantalla, con los campos de texto como texto. */
export interface NavidadForm {
  enabled: boolean;
  /** `YYYY-MM-DD` o vacío. */
  from: string;
  to: string;
  featuredCategory: string;
  title: string;
  place: string;
  date: string;
  liveKey: string;
  /** Vacío = que decida quien dirige al abrir el directo. */
  liveTransport: LiveTransport | '';
  /** Huella guardada (`event.leadPinHash`); vacío = no hay código. */
  leadPinHash: string;
  /** `liveKey` con la que se calculó esa huella (la de Firebase al leer). */
  leadPinForKey: string;
  /** Código nuevo tecleado en esta sesión (nunca viene de Firebase). */
  leadCode: string;
  /** Ids de `songs/packs`, en el orden en que se enseñan. */
  packs: string[];
}

export const EMPTY_NAVIDAD_FORM: NavidadForm = {
  enabled: false,
  from: '',
  to: '',
  featuredCategory: '',
  title: '',
  place: '',
  date: '',
  liveKey: '',
  liveTransport: '',
  leadPinHash: '',
  leadPinForKey: '',
  leadCode: '',
  packs: [],
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Una clave de Firebase: sin `. $ # [ ] /`. */
const KEY_RE = /^[A-Za-z0-9_-]+$/;

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function validDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
  );
}

/** `updatedAt` del nodo a milisegundos (acepta segundos, ms o ISO). */
export function updatedAtMs(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value < 1e11 ? value * 1000 : value;
  }
  if (typeof value === 'string' && value.trim()) {
    const n = Number(value);
    if (Number.isFinite(n)) return n < 1e11 ? n * 1000 : n;
    const t = Date.parse(value);
    return Number.isFinite(t) ? t : 0;
  }
  return 0;
}

/** Lee el nodo `songs/cantoralConfig` (entero) sin fiarse de su forma. */
export function parseNavidadForm(node: unknown): NavidadForm {
  if (!node || typeof node !== 'object') return { ...EMPTY_NAVIDAD_FORM };
  const data = (node as Record<string, unknown>).data;
  if (!data || typeof data !== 'object') return { ...EMPTY_NAVIDAD_FORM };
  const r = data as Record<string, unknown>;
  const ev =
    r.event && typeof r.event === 'object'
      ? (r.event as Record<string, unknown>)
      : {};
  const t = ev.liveTransport;
  return {
    enabled: r.mode === 'navidad',
    from: str(r.from),
    to: str(r.to),
    featuredCategory: str(r.featuredCategory),
    title: str(ev.title),
    place: str(ev.place),
    date: str(ev.date),
    liveKey: str(ev.liveKey),
    liveTransport: t === 'both' || t === 'local' || t === 'cloud' ? t : '',
    leadPinHash: str(ev.leadPinHash),
    leadPinForKey: str(ev.liveKey),
    leadCode: '',
    packs: Array.isArray(ev.packs)
      ? ev.packs.map(str).filter((p) => p.length > 0)
      : [],
  };
}

export interface NavidadIssue {
  level: 'error' | 'warning';
  text: string;
}

/** ¿Hay una huella guardada que ya no corresponde a la clave del directo? */
export function leadPinIsStale(form: NavidadForm): boolean {
  return !!form.leadPinHash && form.liveKey !== form.leadPinForKey;
}

/**
 * La huella que se escribirá: la del código nuevo si lo hay; si no, la que ya
 * estaba, solo mientras la clave del directo siga siendo la misma; si no, nada.
 */
export function resolveLeadPinHash(form: NavidadForm): string {
  if (!form.liveKey) return '';
  if (LEAD_CODE_RE.test(form.leadCode)) {
    return eventLeadHash(form.liveKey, form.leadCode);
  }
  return form.leadPinHash && !leadPinIsStale(form) ? form.leadPinHash : '';
}

/** Errores (impiden guardar) y avisos (se puede guardar) del formulario. */
export function validateNavidadForm(form: NavidadForm): NavidadIssue[] {
  const out: NavidadIssue[] = [];
  const err = (text: string) => out.push({ level: 'error', text });
  const warn = (text: string) => out.push({ level: 'warning', text });

  for (const [label, v] of [
    ['«Desde»', form.from],
    ['«Hasta»', form.to],
    ['La fecha del evento', form.date],
  ] as const) {
    if (v && !validDate(v)) err(`${label} no es una fecha válida (AAAA-MM-DD).`);
  }
  if (form.from && form.to && validDate(form.from) && validDate(form.to)) {
    if (form.from > form.to) err('«Desde» es posterior a «Hasta».');
  }
  if (form.liveKey && !KEY_RE.test(form.liveKey)) {
    err('La clave del directo solo admite letras, números, «-» y «_».');
  }
  if (form.leadCode) {
    if (!LEAD_CODE_RE.test(form.leadCode)) {
      err('El código para dirigir tiene que ser de exactamente 4 cifras.');
    } else if (!form.liveKey) {
      err('El código para dirigir necesita una clave del directo.');
    }
  } else if (leadPinIsStale(form)) {
    warn(
      'Has cambiado o quitado la clave del directo: el código para dirigir actual ya no vale y se quitará al guardar. Escribe uno nuevo.',
    );
  }
  const hasEventData =
    !!form.place ||
    !!form.date ||
    !!form.liveKey ||
    !!form.liveTransport ||
    form.packs.length > 0;
  if (hasEventData && !form.title) {
    err('Un evento necesita título; si no hay evento, deja vacíos sus campos.');
  }
  if (form.enabled && !form.title) {
    warn(
      'Sin evento, la app solo pondrá la categoría destacada la primera: no saldrá la tarjeta del evento ni «Unirme al directo».',
    );
  }
  if (form.enabled && form.title && !form.liveKey) {
    warn(
      'Sin clave del directo no sale el botón «Unirme al directo» en Inicio.',
    );
  }
  if (form.enabled && form.title && form.packs.length === 0) {
    warn(
      'Sin bloques elegidos, la app enseña todos los que haya en «songs/packs».',
    );
  }
  return out;
}

/** `YYYY-MM-DD` de hoy en hora local. */
export function localIsoDate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Espejo de `effectiveMode` de la app: qué modo verá la gente HOY. */
export function effectiveModeToday(
  form: Pick<NavidadForm, 'enabled' | 'from' | 'to'>,
  today: string = localIsoDate(),
): 'navidad' | 'normal' {
  if (!form.enabled) return 'normal';
  if (form.from && today < form.from) return 'normal';
  if (form.to && today > form.to) return 'normal';
  return 'navidad';
}

/** Por qué la gente ve (o no) el modo Navidad hoy, en una frase. */
export function explainEffectiveMode(
  form: Pick<NavidadForm, 'enabled' | 'from' | 'to'>,
  today: string = localIsoDate(),
): string {
  if (!form.enabled) return 'Apagado: la app va en modo normal.';
  if (form.from && today < form.from) {
    return `Encendido, pero empieza el ${form.from}: hasta entonces la app va en modo normal.`;
  }
  if (form.to && today > form.to) {
    return `Encendido, pero terminó el ${form.to}: la app ha vuelto sola al modo normal.`;
  }
  return form.to
    ? `Activo ahora: la app está en modo Navidad hasta el ${form.to} (incluido).`
    : 'Activo ahora: la app está en modo Navidad (sin fecha de fin: apágalo a mano).';
}

export interface PackOption {
  id: string;
  title: string;
  event: string;
  date: string;
  songs: number;
  minutes: number;
}

/** Los bloques de `songs/packs` (`{ updatedAt, data: { id: { title, items } } }`). */
export function parsePackOptions(packsNode: unknown): PackOption[] {
  if (!packsNode || typeof packsNode !== 'object') return [];
  const data = (packsNode as Record<string, unknown>).data;
  if (!data || typeof data !== 'object') return [];
  const out: PackOption[] = [];
  for (const [id, raw] of Object.entries(data as Record<string, unknown>)) {
    if (!raw || typeof raw !== 'object') continue;
    const p = raw as Record<string, unknown>;
    const items = Array.isArray(p.items) ? p.items : [];
    const songs = items.filter(
      (it) =>
        it && typeof it === 'object' && (it as { type?: unknown }).type !== 'break',
    ).length;
    const seconds = typeof p.totalSeconds === 'number' ? p.totalSeconds : 0;
    out.push({
      id,
      title: str(p.title) || id,
      event: str(p.event),
      date: str(p.date),
      songs,
      minutes: seconds > 0 ? Math.round(seconds / 60) : 0,
    });
  }
  return out.sort(
    (a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'es'),
  );
}

export interface CategoryOption {
  key: string;
  title: string;
  songs: number;
}

/** Las categorías de `songs/data`, para elegir la destacada. */
export function parseCategoryOptions(songsNode: unknown): CategoryOption[] {
  if (!songsNode || typeof songsNode !== 'object') return [];
  const data = (songsNode as Record<string, unknown>).data;
  if (!data || typeof data !== 'object') return [];
  return Object.entries(data as Record<string, unknown>)
    .map(([key, raw]) => {
      const c = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
      return {
        key,
        title: str(c.categoryTitle) || key,
        songs: Array.isArray(c.songs) ? c.songs.length : 0,
      };
    })
    .sort((a, b) => a.title.localeCompare(b.title, 'es'));
}

/**
 * Las rutas a escribir (para `update()` sobre `songs/cantoralConfig`). `null`
 * borra el campo. NO incluye `data/livePresets`, `data/reactions`,
 * `data/maintenance`, `data/minAppVersion*` ni `data/volumeButtons`.
 */
export function buildNavidadPatch(
  form: NavidadForm,
  previousUpdatedAt: unknown,
  now: number = Date.now(),
): Record<string, unknown> {
  const orNull = (s: string) => (s ? s : null);
  const leadPinHash = resolveLeadPinHash(form);
  const event = form.title
    ? {
        title: form.title,
        ...(form.place ? { place: form.place } : {}),
        ...(form.date ? { date: form.date } : {}),
        packs: form.packs,
        ...(form.liveKey ? { liveKey: form.liveKey } : {}),
        ...(form.liveTransport ? { liveTransport: form.liveTransport } : {}),
        // `data/event` se escribe entero: sin esto se perdería el código.
        ...(leadPinHash ? { leadPinHash } : {}),
      }
    : null;
  return {
    'data/mode': form.enabled ? 'navidad' : 'normal',
    'data/from': orNull(form.from),
    'data/to': orNull(form.to),
    'data/featuredCategory': orNull(form.featuredCategory),
    'data/event': event,
    // Siempre mayor que el anterior: la app solo baja el nodo si es mayor.
    updatedAt: Math.max(now, updatedAtMs(previousUpdatedAt) + 1),
  };
}

/** Guarda la configuración del modo Navidad. Lanza si falla (reglas, red). */
export async function saveNavidadConfig(
  form: NavidadForm,
  previousUpdatedAt: unknown,
): Promise<void> {
  const issues = validateNavidadForm(form).filter((i) => i.level === 'error');
  if (issues.length > 0) throw new Error(issues[0].text);
  await guardWrite(NAVIDAD_NODE, 'Cantoral · Navidad', () =>
    update(
      ref(getDB(), NAVIDAD_NODE),
      buildNavidadPatch(form, previousUpdatedAt),
    ),
  );
}
