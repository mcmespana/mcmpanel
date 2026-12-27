import { getFirebaseApp } from '@/lib/firebase';
import { parseUsers, type PanelUser } from '@/lib/users';

/**
 * Cliente de `api/users.ts`: la sección Usuarios por servidor, con la cuenta de
 * Google de un administrador de la app.
 *
 * `firebase/auth` se carga solo aquí: el resto del panel no lo necesita.
 */

export type UsersResult =
  | { kind: 'ok'; users: PanelUser[] }
  /** El servidor no tiene clave: se lee la base directamente, como siempre. */
  | { kind: 'directo' }
  /** Hay que entrar con Google. */
  | { kind: 'sesion' }
  /** Ha entrado, pero su cuenta no es administradora de la app. */
  | { kind: 'no-admin'; email: string | null };

async function auth() {
  const sdk = await import('firebase/auth');
  const instance = sdk.getAuth(getFirebaseApp());
  await instance.authStateReady();
  return { sdk, instance };
}

export async function signInWithGoogle(): Promise<void> {
  const { sdk, instance } = await auth();
  const provider = new sdk.GoogleAuthProvider();
  // Con varias cuentas en el navegador, que deje elegir en vez de entrar con
  // la primera (que puede no ser la administradora).
  provider.setCustomParameters({ prompt: 'select_account' });
  await sdk.signInWithPopup(instance, provider);
}

async function call(init: RequestInit = {}, query = '') {
  const { instance } = await auth();
  const token = await instance.currentUser?.getIdToken();
  const res = await fetch(`/api/users${query}`, {
    ...init,
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  return { res, email: instance.currentUser?.email ?? null };
}

/** `npm run dev` no sirve `api/`: contesta la página del panel, no JSON. */
const isJson = (res: Response) =>
  (res.headers.get('content-type') ?? '').includes('application/json');

export async function fetchUsers(): Promise<UsersResult> {
  const { res, email } = await call();
  if (!isJson(res) || res.status === 501) return { kind: 'directo' };
  if (res.status === 401) return { kind: 'sesion' };
  if (res.status === 403) return { kind: 'no-admin', email };
  if (!res.ok) throw new Error(`El servidor contesta ${res.status}`);
  const body = (await res.json()) as { users: unknown };
  return { kind: 'ok', users: parseUsers(body.users) };
}

export async function setUserAdminByServer(uid: string, isAdmin: boolean): Promise<void> {
  const { res } = await call(
    { method: 'PATCH', body: JSON.stringify({ isAdmin }) },
    `?uid=${encodeURIComponent(uid)}`,
  );
  if (res.status === 409) {
    throw new Error('No te puedes quitar a ti: pídeselo a otra persona administradora.');
  }
  if (!res.ok) throw new Error(`El servidor contesta ${res.status}`);
}
