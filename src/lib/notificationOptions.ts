// Catálogos y límites compartidos por el composer de push y por la pestaña de
// notificaciones silenciosas. Espejo de la MCM App (types/notifications.ts y
// utils/notificationRoutes.ts): si cambia allí, cambia aquí.

// Tap por defecto: NO se manda internalRoute y la app abre ESTA notificación en
// grande dentro de la campana (casa data.id con /notifications/<id>).
export const DETAIL = '__detail';

// Cada categoría es también, desde la build de agosto de 2026, un canal de
// Android separado (mismo id salvo "general" → "default").
export const CATEGORIES = [
  { id: 'general', label: 'General' },
  { id: 'eventos', label: 'Eventos' },
  { id: 'cancionero', label: 'Cancionero' },
  { id: 'fotos', label: 'Fotos' },
  { id: 'celebraciones', label: 'Celebraciones' },
  { id: 'urgente', label: 'Urgente' },
  { id: 'mantenimiento', label: 'Mantenimiento' },
];

// Rutas REALES de la MCM App (Expo Router) agrupadas para el desplegable.
// Las del grupo "según perfil" (⚠️) dependen del perfil del usuario: si su
// perfil no tiene esa tab, la navegación puede no ir a ningún sitio. Para
// envíos universales usa Inicio, Calendario, Fotos o Más.
export const ROUTE_GROUPS: { label: string; routes: { id: string; label: string }[] }[] = [
  {
    label: 'Secciones para todos',
    routes: [
      { id: '/(tabs)/index', label: 'Inicio' },
      { id: '/(tabs)/calendario', label: 'Calendario' },
      { id: '/(tabs)/fotos', label: 'Fotos / Álbumes' },
      { id: '/(tabs)/mas', label: 'Más (Jubileo, Visita del Papa…)' },
    ],
  },
  {
    label: 'Según perfil del usuario ⚠️',
    routes: [
      { id: '/(tabs)/cancionero', label: 'Cancionero' },
      { id: '/(tabs)/contigo', label: 'Contigo' },
      { id: '/(tabs)/contigo/evangelio', label: 'Contigo · Evangelio del día' },
      { id: '/(tabs)/contigo/oracion', label: 'Contigo · Oración' },
      { id: '/(tabs)/contigo/revision', label: 'Contigo · Revisión' },
      { id: '/(tabs)/contigo/bookmarks', label: 'Contigo · Favoritos' },
      { id: '/(tabs)/contigo/resumen', label: 'Contigo · Tu año' },
      { id: '/(tabs)/contigo/recordatorios', label: 'Contigo · Recordatorios' },
      { id: '/(tabs)/visitapapa', label: 'Visita del Papa (si está activa)' },
    ],
  },
];

export const MAX_TITLE = 50;
export const MAX_BODY = 200;
export const MAX_BODY_LONG = 2000;

// ─── Rutas internas con parámetros ─────────────────────────────────────────────
// Lista oficial: mcmapp/docs/contratos/NOTIFICACIONES_CONTRATO.md §2(a).

const FIXED_ROUTE_IDS = new Set(ROUTE_GROUPS.flatMap((g) => g.routes.map((r) => r.id)));

/** Código de playlist / sesión suelta: 4 dígitos. */
export const isPlaylistCode = (v: string) => /^\d{4}$/.test(v);

/** Espejo de isChoirId (mcm-app/utils/choirIds.ts): `consolacion-castellon-4f2a`. */
export function isChoirId(v: string): boolean {
  if (v.length < 3 || v.length > 48 || !v.includes('-')) return false;
  return /^[a-z0-9]+(-[a-z0-9]+)+$/.test(v);
}

/** Nombre de fichero de canción del cantoral (`algo.cho`), sin rutas. */
const isSongFile = (v: string) => /^[^/\\?#]+\.cho$/i.test(v);

/** Las cuatro rutas con query que entiende la app: ruta → parámetro → validador. */
const PARAM_ROUTES: Record<string, Record<string, (v: string) => boolean>> = {
  '/playlist': { p: isPlaylistCode, coro: isChoirId },
  '/coro': { c: (v) => isPlaylistCode(v) || isChoirId(v) },
  '/cancion': { f: isSongFile },
};

/** ¿Es una ruta interna que la app sabe abrir? Lista fija + rutas con parámetro validado. */
export function isValidInternalRoute(route: string): boolean {
  const r = route.trim();
  if (FIXED_ROUTE_IDS.has(r)) return true;
  const q = r.indexOf('?');
  if (q < 0) return false;
  const params = PARAM_ROUTES[r.slice(0, q)];
  if (!params) return false;
  const search = new URLSearchParams(r.slice(q + 1));
  const keys = [...search.keys()];
  if (keys.length !== 1) return false;
  const check = params[keys[0]];
  return !!check && check(search.get(keys[0]) ?? '');
}

/**
 * Enlace de la propia app (`https://mcm.expo.app/<ruta>` o `mcmapp://<ruta>`)
 * → `/<ruta>`. Cualquier otra cosa → null. La ruta interna funciona en todas
 * las versiones instaladas; el enlace externo solo se abre dentro de la app
 * desde la versión del 28/11/2026.
 */
export function appLinkToRoute(input: string): string | null {
  const v = input.trim();
  const m = /^(?:https?:\/\/mcm\.expo\.app|mcmapp:\/)(\/[^\s]*)?$/i.exec(v);
  if (!m) return null;
  return m[1] && m[1] !== '/' ? m[1] : '/(tabs)/index';
}

/** «3751» o «https://mcm.expo.app/playlist?p=3751» → «/playlist?p=3751». */
export function playlistRouteFromInput(input: string): string | null {
  const v = input.trim();
  if (isPlaylistCode(v)) return `/playlist?p=${v}`;
  const route = appLinkToRoute(v) ?? v;
  const m = /^\/playlist\?p=(\d{4})$/.exec(route);
  return m ? `/playlist?p=${m[1]}` : null;
}

/** Código de una ruta `/playlist?p=XXXX` (o null). */
export const playlistCodeOf = (route: string) => /^\/playlist\?p=(\d{4})$/.exec(route.trim())?.[1] ?? null;

export const PLAYLIST_BUTTON_TEXT = 'Abrir las canciones';
export const APP_LINK_NOTICE = 'Es un enlace de la app: se abrirá dentro.';
