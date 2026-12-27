import type { VercelRequest, VercelResponse } from '@vercel/node';
import { firebaseGet, firebaseSet, hasFirebaseSecret } from './_lib/push.js';
import { bearer, fichasBasicas, isUid } from './_lib/usuarios.js';

// Sección «Usuarios» del panel, por servidor.
//
// Con las reglas de Firebase puestas, `/users` no lo lee nadie desde el
// navegador (ahí está el diario de Contigo de cada persona). Esto lo lee con la
// credencial del servidor y devuelve SOLO los datos básicos, y solo a quien
// entra con su cuenta de Google y es administrador de la app.
//
//   GET   /api/users           lista { users: { <uid>: ficha básica } }
//   PATCH /api/users?uid=…     { isAdmin: boolean }
//
// Sin FIREBASE_DB_SECRET en Vercel contesta 501 y el panel sigue leyendo la
// base de datos directamente, como antes (funciona mientras esté abierta).

const API_KEY = process.env.VITE_API_KEY || '';

/** Quién llama, comprobado por Firebase Auth (firma, caducidad y cuenta activa). */
async function uidDe(idToken: string): Promise<string | null> {
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(API_KEY)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    },
  );
  if (res.status === 400) return null; // pase inventado o caducado
  if (!res.ok) throw new Error(`Firebase Auth: ${res.status}`);
  const body = (await res.json()) as { users?: { localId?: string; disabled?: boolean }[] };
  const user = body.users?.[0];
  return user && !user.disabled && isUid(user.localId) ? user.localId : null;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Datos personales: que no los guarde ninguna caché por el camino.
  res.setHeader('Cache-Control', 'no-store');

  if (!hasFirebaseSecret() || !API_KEY) {
    res.status(501).json({ error: 'sin-clave' });
    return;
  }

  try {
    const idToken = bearer(req.headers.authorization);
    const uid = idToken ? await uidDe(idToken) : null;
    if (!uid) {
      res.status(401).json({ error: 'sesion' });
      return;
    }
    if ((await firebaseGet<boolean>(`/users/${uid}/isAdmin`)) !== true) {
      res.status(403).json({ error: 'no-admin' });
      return;
    }

    if (req.method === 'GET') {
      res.json({ users: fichasBasicas(await firebaseGet('/users')) });
      return;
    }

    if (req.method === 'PATCH') {
      const target = req.query.uid;
      const isAdmin = (req.body as { isAdmin?: unknown } | undefined)?.isAdmin;
      if (!isUid(target) || typeof isAdmin !== 'boolean') {
        res.status(400).json({ error: 'uid e isAdmin son obligatorios' });
        return;
      }
      // Quitarse a uno mismo deja la puerta cerrada por dentro.
      if (target === uid && !isAdmin) {
        res.status(409).json({ error: 'a-ti-no' });
        return;
      }
      // No se crea un usuario por escribirle un permiso a un uid que no existe.
      if ((await firebaseGet(`/users/${target}`, 'shallow=true')) === null) {
        res.status(404).json({ error: 'ese usuario no existe' });
        return;
      }
      await firebaseSet(`/users/${target}/isAdmin`, isAdmin);
      res.json({ uid: target, isAdmin });
      return;
    }

    res.status(405).json({ error: 'Method not allowed' });
  } catch (error) {
    console.error('Users error:', error);
    res.status(500).json({ error: 'No se pudo hablar con Firebase' });
  }
}
