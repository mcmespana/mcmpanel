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
 *                 leadPinHash?,     // huella del «código para dirigir», nunca en claro
 *                 eventId?, year?, choir? },   // la edición en curso (ver abajo)
 *       // …y otros campos que NO son de esta pantalla (livePresets, reactions,
 *       // maintenance, minAppVersion, volumeButtons): no se tocan.
 *     }
 *   }
 *
 * **Edición en curso** (`event.eventId` + `event.year` + `event.choir`): la app
 * agrupa los packs como Evento → Edición (año) → Repertorios y en Inicio enseña
 * solo los de la edición en curso. Con `eventId` + `year`, `packs` es opcional:
 * vacío = todos los repertorios publicados de esa edición, en su `order`; si
 * nombra alguno, manda ese orden. MCM App no usa nada de esto.
 *
 * ⚠️ **Escritura granular.** Se escribe con `update()` solo sobre las rutas de
 * esta pantalla (`data/mode`, `data/event/title`…), NO por el guardado de nodo
 * completo de `JSONManager` (que haría `set('/songs')` y se llevaría por
 * delante `packs`, `tags` y las colas de la app). Y se sube `updatedAt` en
 * milisegundos, **siempre mayor que el anterior**: la app solo baja el nodo si
 * el remoto es mayor que el suyo (`services/catalog/logic.ts`). El evento se
 * escribe campo a campo (no `data/event` entero) para no borrar los campos que
 * esta pantalla no conoce.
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
  /** «Elegir y ordenar» encendido: se guarda `packs`; apagado, `packs: []` (todos los de la edición). */
  pickPacks: boolean;
  /** Evento de la edición en curso (`event.eventId`); vacío = sin edición. */
  eventId: string;
  /** Nombre del evento, sin año: solo para proponer el título; no se guarda. */
  eventName: string;
  /** Año de la edición en curso (`event.year`). */
  year: number | null;
  /** Coro: `id` solo si sale de `/choirs`; vacío con nombre = texto libre. */
  choirId: string;
  choirName: string;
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
  pickPacks: false,
  eventId: '',
  eventName: '',
  year: null,
  choirId: '',
  choirName: '',
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/**
 * La clave del directo, con la MISMA regla con la que la app acepta las que
 * se escriben a mano (`mcmcantoral:utils/liveKeys.ts`): letras y cifras, con
 * `-` o `_` solo entre medias, de 3 a 48; solo cifras, únicamente un código de
 * 4. El 18/12/2026 el panel dejó guardar `vs26` y la app no la aceptaba: no
 * se pudo dirigir el directo del evento. (La app ya acepta siempre la que
 * venga del panel, pero así las dos dicen lo mismo.)
 */
const KEY_RE = /^[A-Za-z0-9]+([-_][A-Za-z0-9]+)*$/;
export function isLiveKeyForApp(key: string): boolean {
  if (/^\d+$/.test(key)) return key.length === 4;
  return key.length >= 3 && key.length <= 48 && KEY_RE.test(key);
}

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

/** Un año de edición razonable (entero de 4 cifras), o `null`. */
export function parseYear(v: unknown): number | null {
  const n = typeof v === 'string' && /^\d{4}$/.test(v.trim()) ? Number(v) : v;
  return typeof n === 'number' && Number.isInteger(n) && n >= 2000 && n <= 2100
    ? n
    : null;
}

/**
 * Slug de un título: sin tildes, minúsculas, letras/cifras separadas por «-».
 * Es el `eventId` cuando se escribe un evento a mano («Otro…»), y el de los
 * packs que no traen `eventId`.
 */
export function slugify(text: string): string {
  return (text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Parte el texto `event` de un pack («Ensayos Villancicos Solidarios 2026 ·
 * Cuatro Esquinas») en nombre del evento y año: sin « · sitio» y sin el año
 * del final. Un texto que fuera solo el año se deja como nombre.
 */
export function splitEventText(text: string): { name: string; year: number | null } {
  const head = (text ?? '').split(/\s+·\s+/)[0].trim();
  const m = head.match(/^(.*?)[\s,-]*\b((?:19|20)\d{2})$/);
  if (!m || !m[1].trim()) return { name: head, year: null };
  return { name: m[1].trim(), year: Number(m[2]) };
}

/** El título que se propone para el evento: «{evento} {año}». */
export function proposeEventTitle(name: string, year: number | null): string {
  const n = (name ?? '').trim();
  return year && n ? `${n} ${year}` : n;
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
  const choir =
    ev.choir && typeof ev.choir === 'object'
      ? (ev.choir as Record<string, unknown>)
      : {};
  const choirName = str(choir.name);
  const packs = Array.isArray(ev.packs)
    ? ev.packs.map(str).filter((p) => p.length > 0)
    : [];
  const year = parseYear(ev.year);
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
    packs,
    pickPacks: packs.length > 0,
    eventId: str(ev.eventId),
    eventName: splitEventText(str(ev.title)).name,
    year,
    choirId: choirName ? str(choir.id) : '',
    choirName,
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
export function validateNavidadForm(
  form: NavidadForm,
  /** Los packs publicados (`parsePackOptions`): activa los avisos sobre la edición. */
  packOptions?: PackOption[],
): NavidadIssue[] {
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
  if (form.liveKey && !isLiveKeyForApp(form.liveKey)) {
    err(
      'La clave del directo: de 3 a 48 letras o números, con «-» o «_» solo entre medias (p. ej. «vs-26»); si es solo de cifras, exactamente 4.',
    );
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
  if (form.eventId && form.year === null) err('Elige el año de la edición.');
  if (!form.eventId && form.year !== null) {
    err('Elige el evento de la edición (o quita el año).');
  }
  const hasEventData =
    !!form.place ||
    !!form.date ||
    !!form.liveKey ||
    !!form.liveTransport ||
    !!form.eventId ||
    form.year !== null ||
    !!form.choirName ||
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
  const edition = form.eventId && form.year !== null;
  const picked = form.pickPacks ? form.packs : [];
  if (form.enabled && form.title && !edition && picked.length === 0) {
    warn(
      'Sin evento y año, la app no sabe cuál es la edición en curso y enseña todos los bloques que haya en «songs/packs».',
    );
  }
  if (edition && form.pickPacks && form.packs.length === 0) {
    warn(
      '«Elegir y ordenar» está encendido sin ningún repertorio marcado: se enseñarán todos los de la edición.',
    );
  }
  if (packOptions && edition && form.title) {
    const inEdition = editionPacks(packOptions, form.eventId, form.year);
    if (picked.length === 0 && inEdition.length === 0) {
      warn(
        `La edición ${form.year} no tiene repertorios publicados: la app dirá que aún no hay repertorios de ${form.year}.`,
      );
    }
    const strangers = picked.filter((id) => {
      const p = packOptions.find((x) => x.id === id);
      return p && (p.eventId !== form.eventId || p.year !== form.year);
    });
    if (strangers.length > 0) {
      warn(
        `Hay ${strangers.length === 1 ? 'un repertorio' : `${strangers.length} repertorios`} de otra edición entre los elegidos: la app los enseñará igualmente en Inicio.`,
      );
    }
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
  /** `eventId` del pack; si no lo trae, el slug de su evento (texto `event` sin año ni sitio). */
  eventId: string;
  /** Nombre del evento sin año (`eventTitle` del pack o el texto `event` limpio). */
  eventTitle: string;
  /** `year` del pack o, si no lo trae, el año al final del texto `event`. */
  year: number | null;
  /** Posición dentro de la edición (`order` del pack), si la trae. */
  order: number | null;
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
    const event = str(p.event);
    const fromText = splitEventText(event);
    const eventTitle = str(p.eventTitle) || fromText.name;
    out.push({
      id,
      title: str(p.title) || id,
      event,
      date: str(p.date),
      songs,
      minutes: seconds > 0 ? Math.round(seconds / 60) : 0,
      eventId: str(p.eventId) || slugify(eventTitle),
      eventTitle,
      year: parseYear(p.year) ?? fromText.year,
      order:
        typeof p.order === 'number' && Number.isFinite(p.order) ? p.order : null,
    });
  }
  return out.sort(
    (a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'es'),
  );
}

export interface EventOption {
  id: string;
  title: string;
  /** Años con packs publicados, de menor a mayor. */
  years: number[];
}

/** Los eventos que hay en `songs/packs`, agrupados por `eventId`. */
export function buildEventOptions(packs: PackOption[]): EventOption[] {
  const byId = new Map<string, { title: string; years: Set<number> }>();
  for (const p of packs) {
    if (!p.eventId) continue;
    const e = byId.get(p.eventId) ?? { title: p.eventTitle || p.eventId, years: new Set() };
    if (p.year !== null) e.years.add(p.year);
    byId.set(p.eventId, e);
  }
  return [...byId.entries()]
    .map(([id, e]) => ({
      id,
      title: e.title,
      years: [...e.years].sort((a, b) => a - b),
    }))
    .sort((a, b) => a.title.localeCompare(b.title, 'es'));
}

/**
 * Los años que se ofrecen para un evento: los de sus packs, el año actual
 * (aunque aún no tenga packs: es la edición que se está preparando) y el que
 * ya esté elegido, para que un valor guardado no desaparezca del selector.
 */
export function yearOptions(
  events: EventOption[],
  eventId: string,
  selected: number | null,
  currentYear: number = new Date().getFullYear(),
): number[] {
  const years = new Set<number>(events.find((e) => e.id === eventId)?.years ?? []);
  years.add(currentYear);
  if (selected !== null) years.add(selected);
  return [...years].sort((a, b) => a - b);
}

/** Los repertorios de una edición, en su `order` (sin `order`, al final por fecha). */
export function editionPacks(
  packs: PackOption[],
  eventId: string,
  year: number | null,
): PackOption[] {
  if (!eventId || year === null) return [];
  return packs
    .filter((p) => p.eventId === eventId && p.year === year)
    .sort(
      (a, b) =>
        (a.order ?? Infinity) - (b.order ?? Infinity) ||
        a.date.localeCompare(b.date) ||
        a.title.localeCompare(b.title, 'es'),
    );
}

/**
 * Los ids que la app enseñará en Inicio, en orden: los elegidos si los hay; si
 * no, todos los de la edición; y sin edición (formato antiguo), todos los packs.
 */
export function effectivePackIds(form: NavidadForm, packs: PackOption[]): string[] {
  const picked = form.pickPacks ? form.packs : [];
  if (picked.length > 0) return picked;
  if (form.eventId && form.year !== null) {
    return editionPacks(packs, form.eventId, form.year).map((p) => p.id);
  }
  return packs.map((p) => p.id);
}

/** «En Inicio saldrá: {título} · {coro} — Repertorios {año}: A, B, C». */
export function homePreviewLine(form: NavidadForm, packs: PackOption[]): string {
  const byId = new Map(packs.map((p) => [p.id, p.title]));
  const names = effectivePackIds(form, packs).map((id) => byId.get(id) ?? id);
  const head = `${form.title}${form.choirName ? ` · ${form.choirName}` : ''}`;
  const label = form.year !== null ? `Repertorios ${form.year}` : 'Repertorios';
  const tail =
    names.length > 0
      ? names.join(', ')
      : form.year !== null
        ? `ninguno (la app dirá que aún no hay repertorios de ${form.year})`
        : 'ninguno';
  return `En Inicio saldrá: ${head} — ${label}: ${tail}`;
}

/**
 * Cambia el evento y/o el año de la edición. Si el título era el propuesto
 * («{evento} {año}») o estaba vacío, lo vuelve a proponer; si alguien lo había
 * cambiado a mano, lo respeta.
 */
export function withEdition(
  form: NavidadForm,
  change: Partial<Pick<NavidadForm, 'eventId' | 'eventName' | 'year'>>,
): NavidadForm {
  const next = { ...form, ...change };
  const followed =
    !form.title || form.title === proposeEventTitle(form.eventName, form.year);
  return followed
    ? { ...next, title: proposeEventTitle(next.eventName, next.year) }
    : next;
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
  const edition = !!form.eventId && form.year !== null;
  const patch: Record<string, unknown> = {
    'data/mode': form.enabled ? 'navidad' : 'normal',
    'data/from': orNull(form.from),
    'data/to': orNull(form.to),
    'data/featuredCategory': orNull(form.featuredCategory),
  };
  if (form.title) {
    // Campo a campo (no `data/event` entero): así no se borra lo que esta
    // pantalla no conoce. El código para dirigir también va aquí: si no se
    // reescribe su huella, se queda la que había.
    Object.assign(patch, {
      'data/event/title': form.title,
      'data/event/place': orNull(form.place),
      'data/event/date': orNull(form.date),
      // Vacío = todos los repertorios de la edición (RTDB no guarda arrays
      // vacíos: el campo desaparece, que la app lee igual que `[]`).
      'data/event/packs': form.pickPacks ? form.packs : [],
      'data/event/liveKey': orNull(form.liveKey),
      'data/event/liveTransport': orNull(form.liveTransport),
      'data/event/leadPinHash': orNull(leadPinHash),
      'data/event/eventId': edition ? form.eventId : null,
      'data/event/year': edition ? form.year : null,
      'data/event/choir': form.choirName
        ? { ...(form.choirId ? { id: form.choirId } : {}), name: form.choirName }
        : null,
    });
  } else {
    patch['data/event'] = null;
  }
  // Siempre mayor que el anterior: la app solo baja el nodo si es mayor.
  patch.updatedAt = Math.max(now, updatedAtMs(previousUpdatedAt) + 1);
  return patch;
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
