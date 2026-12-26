// Lógica de api/users.ts sin red, para poder probarla.

/** Un uid de Firebase Auth: sin barras ni puntos que apunten a otro nodo. */
const UID_RE = /^[A-Za-z0-9_-]{1,128}$/;

export function isUid(value: unknown): value is string {
  return typeof value === 'string' && UID_RE.test(value);
}

/**
 * Lo único de `users/<uid>` que sale del servidor. Es una lista de lo que SÍ,
 * no de lo que no: ahí dentro está el diario de Contigo de cada persona
 * (`contigo/**`), y un campo privado nuevo no puede escaparse por descuido.
 */
const CAMPOS = ['email', 'displayName', 'photoURL', 'provider', 'isAdmin'] as const;
const SUBCAMPOS = {
  mcm: ['profileType', 'delegationId'],
  meta: ['createdAt', 'lastSeenAt'],
} as const;

type Nodo = Record<string, unknown>;

const esNodo = (v: unknown): v is Nodo =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const esSimple = (v: unknown) =>
  typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';

function escoger(nodo: Nodo, campos: readonly string[]): Nodo {
  return Object.fromEntries(
    campos.filter((c) => esSimple(nodo[c])).map((c) => [c, nodo[c]]),
  );
}

export function fichaBasica(raw: unknown): Nodo {
  if (!esNodo(raw)) return {};
  const ficha = escoger(raw, CAMPOS);
  for (const [clave, campos] of Object.entries(SUBCAMPOS)) {
    const hijo = raw[clave];
    if (esNodo(hijo)) ficha[clave] = escoger(hijo, campos);
  }
  return ficha;
}

export function fichasBasicas(usersNode: unknown): Record<string, Nodo> {
  if (!esNodo(usersNode)) return {};
  return Object.fromEntries(
    Object.entries(usersNode).map(([uid, raw]) => [uid, fichaBasica(raw)]),
  );
}

/** El pase de `Authorization: Bearer …`, o `null`. */
export function bearer(header: unknown): string | null {
  const m = typeof header === 'string' ? /^Bearer ([\w.-]+)$/.exec(header) : null;
  return m ? m[1] : null;
}
