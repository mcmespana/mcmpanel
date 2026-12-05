import { getDB } from '@/lib/firebase';
import { ref, update } from 'firebase/database';
import { guardWrite } from '@/lib/firebaseRules';

/**
 * **Contraseñas de edición del Cantoral** — solo para la app MCM Cantoral
 * (`mcmespana/mcmcantoral`), que no tiene login: quien escribe una de estas
 * contraseñas en Ajustes → «Soy administrador» puede editar canciones.
 *
 * Forma en la Realtime Database (mismo proyecto que el resto del panel):
 *
 *   _config/cantoral/adminCodes/<id>      = { label, expiresAt?, createdAt, createdBy }
 *                                           expiresAt en ms; sin él no caduca.
 *                                           Se LEE y se escribe.
 *   _config/cantoral/adminCodeHashes/<id> = '<sha-256 hex, 64 minúsculas>'
 *                                           de code.trim().toLowerCase().
 *                                           Solo se ESCRIBE: las reglas no dejan
 *                                           leerlo. No lo leas ni lo muestres.
 *
 * `<id>` es un slug corto `[a-z0-9-]`, el mismo en los dos nodos.
 *
 * ⚠️ La contraseña no se guarda en claro en ningún sitio: la huella se calcula
 * en el navegador y lo único que viaja es el hex.
 *
 * Al caducar o borrar una, quienes entraron con ella dejan de ser
 * administradores en menos de una hora (la app lo vuelve a comprobar). Cambiar
 * la contraseña NO echa a quien ya entró: para eso, borrarla.
 */

export const CANTORAL_CONFIG_PATH = '_config/cantoral';
export const ADMIN_CODES_PATH = `${CANTORAL_CONFIG_PATH}/adminCodes`;
const SECTION = 'Cantoral · Contraseñas';
/** Quién figura como `createdBy`: el panel no tiene cuentas de usuario. */
export const CREATED_BY = 'MCM Panel';

export const MIN_CODE_LENGTH = 4;
export const MAX_ID_LENGTH = 32;
export const ID_RE = /^[a-z0-9-]+$/;

const MADRID = 'Europe/Madrid';

export interface AdminCode {
  id: string;
  label: string;
  /** ms; `null` = no caduca. */
  expiresAt: number | null;
  createdAt: number | null;
  createdBy: string | null;
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** Lee `_config/cantoral/adminCodes` sin fiarse de su forma. */
export function parseAdminCodes(node: unknown): AdminCode[] {
  if (!node || typeof node !== 'object') return [];
  return Object.entries(node as Record<string, unknown>)
    .map(([id, raw]) => {
      const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
      return {
        id,
        label: typeof r.label === 'string' && r.label.trim() ? r.label.trim() : id,
        expiresAt: num(r.expiresAt),
        createdAt: num(r.createdAt),
        createdBy: typeof r.createdBy === 'string' ? r.createdBy : null,
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label, 'es'));
}

export function isExpired(code: Pick<AdminCode, 'expiresAt'>, now = Date.now()): boolean {
  return code.expiresAt !== null && code.expiresAt <= now;
}

/** «Coro Castellón 2026» → `coro-castellon-2026`. */
export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_ID_LENGTH)
    .replace(/-+$/g, '');
}

/** Normalización que la app también aplica antes de calcular la huella. */
export function normalizeCode(code: string): string {
  return code.trim().toLowerCase();
}

/** SHA-256 en hex (64 minúsculas) de `code.trim().toLowerCase()`. */
export async function hashAdminCode(code: string): Promise<string> {
  const buf = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(normalizeCode(code)),
  );
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// ─── Fechas en hora de Madrid ───────────────────────────────────────────────

/** Desfase de Madrid respecto a UTC (ms) en ese instante. */
function madridOffsetMs(utcMs: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: MADRID,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(utcMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const wall = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return wall - Math.floor(utcMs / 1000) * 1000;
}

function parseIsoDate(iso: string): [number, number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return [y, mo, d];
}

/**
 * Final de ese día en Madrid (23:59:59.999, hora local, con su horario de
 * verano o invierno) en ms. `null` si la fecha no es válida.
 */
export function madridEndOfDayMs(iso: string): number | null {
  const parsed = parseIsoDate(iso);
  if (!parsed) return null;
  const [y, m, d] = parsed;
  // Medianoche del día siguiente en Madrid, menos 1 ms. A medianoche nunca hay
  // cambio de hora en Madrid (es a las 2:00/3:00), así que no hay ambigüedad.
  const guess = Date.UTC(y, m - 1, d + 1);
  let midnight = guess - madridOffsetMs(guess);
  midnight = guess - madridOffsetMs(midnight);
  return midnight - 1;
}

/** `YYYY-MM-DD` del día de Madrid en que cae ese instante. */
export function madridIsoDate(ms: number = Date.now()): string {
  // en-CA da `YYYY-MM-DD`.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: MADRID,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ms));
}

/** «31 de diciembre de 2026», en hora de Madrid. */
export function formatMadridDate(ms: number): string {
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: MADRID,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(ms));
}

/** «5 dic 2026, 18:40», en hora de Madrid. */
export function formatMadridDateTime(ms: number): string {
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: MADRID,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

// ─── Validación ─────────────────────────────────────────────────────────────

export function validateId(id: string, existing: readonly string[]): string | null {
  if (!id) return 'Falta el identificador.';
  if (id.length > MAX_ID_LENGTH) return `El identificador admite como mucho ${MAX_ID_LENGTH} caracteres.`;
  if (!ID_RE.test(id)) return 'El identificador solo admite minúsculas sin tilde, números y «-».';
  if (existing.includes(id)) return `Ya hay una contraseña con el identificador «${id}».`;
  return null;
}

export function validateCode(code: string): string | null {
  if (normalizeCode(code).length < MIN_CODE_LENGTH) {
    return `La contraseña necesita al menos ${MIN_CODE_LENGTH} caracteres.`;
  }
  return null;
}

/** `''` = sin caducidad. Una fecha ya pasada daría una contraseña caducada. */
export function validateExpiryDate(iso: string, now = Date.now()): string | null {
  if (!iso) return null;
  const end = madridEndOfDayMs(iso);
  if (end === null) return 'La fecha de caducidad no es válida.';
  if (end <= now) return 'Esa fecha ya ha pasado: la contraseña nacería caducada.';
  return null;
}

// ─── Escrituras ─────────────────────────────────────────────────────────────

export interface NewAdminCode {
  id: string;
  label: string;
  code: string;
  /** `YYYY-MM-DD` o `''` (sin caducidad). */
  expiryDate: string;
}

/**
 * Las rutas del `update()` multipath sobre `_config/cantoral` que crea una
 * contraseña: la ficha y su huella, juntas o ninguna.
 */
export function buildCreatePatch(
  input: Omit<NewAdminCode, 'code'>,
  hash: string,
  now = Date.now(),
): Record<string, unknown> {
  const expiresAt = input.expiryDate ? madridEndOfDayMs(input.expiryDate) : null;
  return {
    [`adminCodes/${input.id}`]: {
      label: input.label.trim(),
      ...(expiresAt !== null ? { expiresAt } : {}),
      createdAt: now,
      createdBy: CREATED_BY,
    },
    [`adminCodeHashes/${input.id}`]: hash,
  };
}

function write(patch: Record<string, unknown>): Promise<void> {
  return guardWrite(CANTORAL_CONFIG_PATH, SECTION, () =>
    update(ref(getDB(), CANTORAL_CONFIG_PATH), patch),
  );
}

/** Crea la contraseña. Lanza si falla la validación, las reglas o la red. */
export async function createAdminCode(
  input: NewAdminCode,
  existingIds: readonly string[],
): Promise<void> {
  const problem =
    (input.label.trim() ? null : 'Falta el nombre.') ??
    validateId(input.id, existingIds) ??
    validateCode(input.code) ??
    validateExpiryDate(input.expiryDate);
  if (problem) throw new Error(problem);
  const hash = await hashAdminCode(input.code);
  await write(buildCreatePatch(input, hash));
}

/** Cambia solo `adminCodes/<id>/expiresAt` (`''` = sin caducidad). */
export async function setAdminCodeExpiry(id: string, expiryDate: string): Promise<void> {
  const problem = validateExpiryDate(expiryDate);
  if (problem) throw new Error(problem);
  const expiresAt = expiryDate ? madridEndOfDayMs(expiryDate) : null;
  await write({ [`adminCodes/${id}/expiresAt`]: expiresAt });
}

/**
 * Huella nueva en el mismo `<id>`. Quien ya había entrado con la anterior
 * sigue dentro: para echarle, hay que borrar la contraseña.
 */
export async function changeAdminCode(id: string, code: string): Promise<void> {
  const problem = validateCode(code);
  if (problem) throw new Error(problem);
  const hash = await hashAdminCode(code);
  await write({ [`adminCodeHashes/${id}`]: hash });
}

/** Borra la ficha y la huella en un solo `update()`. */
export async function deleteAdminCode(id: string): Promise<void> {
  await write({
    [`adminCodes/${id}`]: null,
    [`adminCodeHashes/${id}`]: null,
  });
}
