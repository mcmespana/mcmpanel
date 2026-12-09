// Acceso a un evento restringido: `activities/<id>/_meta.access`.
//
// ESPEJO de `mcm-app/utils/eventAccess.ts` (repo mcmapp). Si cambias la
// validación aquí, cámbiala allí (y al revés). Plan:
// mcmapp/docs/planes/PLAN_EVENTOS_RESTRINGIDOS.md §2.1.
//
// Qué inscritos cuentan NO se guarda aquí: lo decide Comunica Tools (en cada
// evento de cada delegación, Ajustes → «Evento de la MCM App» = id del evento).

export type EventAccessMode = 'open' | 'notice' | 'strict';

export interface EventAccess {
  mode: EventAccessMode;
  /** ¿Cuentan los hijos inscritos? Por defecto, sí. */
  family: boolean;
  /** Texto plano para quien no está inscrito (≤ 280). */
  message?: string;
}

export const EVENT_ACCESS_MESSAGE_MAX = 280;

const MODES: readonly EventAccessMode[] = ['open', 'notice', 'strict'];

/**
 * Lee `_meta.access` tal y como lo hará la app. `access` ausente (o no objeto)
 * → `null` (= abierto, como siempre). Un `mode` desconocido se trata como
 * `notice`: si alguien lo escribe mal, el evento no se abre.
 */
export function parseEventAccess(raw: unknown): EventAccess | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const mode: EventAccessMode =
    r.mode === undefined || r.mode === null
      ? 'open'
      : MODES.includes(r.mode as EventAccessMode)
        ? (r.mode as EventAccessMode)
        : 'notice';
  const family = r.family === false ? false : true;
  const message =
    typeof r.message === 'string' ? r.message.trim().slice(0, EVENT_ACCESS_MESSAGE_MAX) : '';
  return message ? { mode, family, message } : { mode, family };
}

/** ¿El evento está restringido (solo inscritos)? */
export function isRestrictedAccess(raw: unknown): boolean {
  const a = parseEventAccess(raw);
  return !!a && a.mode !== 'open';
}

/**
 * Lo que se escribe en `_meta.access`. Sin `message` vacío (Firebase no admite
 * `undefined`); `family` siempre explícito. El mensaje se guarda tal cual se
 * escribe (sin recortar espacios: se edita tecla a tecla) y truncado a 280; la
 * app lo recorta al leerlo.
 */
export function serializeEventAccess(a: EventAccess): EventAccess {
  const message = (a.message ?? '').slice(0, EVENT_ACCESS_MESSAGE_MAX);
  return message.trim()
    ? { mode: a.mode, family: a.family, message }
    : { mode: a.mode, family: a.family };
}

/** Lo que verá la gente con cada modo (para el panel). */
export const EVENT_ACCESS_MODES: { id: EventAccessMode; label: string; hint: string }[] = [
  {
    id: 'open',
    label: 'Abierto (como hasta ahora)',
    hint: 'Todo el mundo ve el evento y puede entrar.',
  },
  {
    id: 'notice',
    label: 'Solo inscritos, con aviso',
    hint: 'Con aviso: todos ven el evento; al entrar, a quien no está inscrito se le dice por qué.',
  },
  {
    id: 'strict',
    label: 'Solo inscritos, invisible',
    hint: 'Invisible: solo lo ven los inscritos; nadie más sabe que existe.',
  },
];
