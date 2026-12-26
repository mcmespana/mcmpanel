import { describe, expect, it } from 'vitest';
import { bearer, fichaBasica, fichasBasicas, isUid } from '../../api/_lib/usuarios';
import { parseUsers } from './users';

/** Un usuario como los guarda la app, con lo privado. */
const NODO = {
  ana: {
    email: 'ana@example.org',
    displayName: 'Ana',
    photoURL: 'https://example.org/a.png',
    provider: 'google',
    isAdmin: true,
    mcm: { profileType: 'monitor', delegationId: 'castellon', onboardingCompleted: true },
    meta: { createdAt: 1, lastSeenAt: 2 },
    contigo: { habits: { '2026-12-26': { prayer: true } }, revisions: { d: 'privado' } },
    panuelo: { items: { roja: true } },
    surveysAnswered: { app: { at: 1 } },
  },
};

describe('api/users: lo que sale del servidor', () => {
  it('manda los datos básicos y nada más', () => {
    expect(fichasBasicas(NODO)).toEqual({
      ana: {
        email: 'ana@example.org',
        displayName: 'Ana',
        photoURL: 'https://example.org/a.png',
        provider: 'google',
        isAdmin: true,
        mcm: { profileType: 'monitor', delegationId: 'castellon' },
        meta: { createdAt: 1, lastSeenAt: 2 },
      },
    });
  });

  it('un campo privado nuevo tampoco sale, ni metido en uno de los que sí', () => {
    const ficha = fichaBasica({
      email: { contigo: 'privado' },
      mcm: { nota: 'privado' },
      diarioNuevo: 'privado',
    });
    expect(JSON.stringify(ficha)).not.toContain('privado');
  });

  it('el panel saca de ahí todo lo que enseña', () => {
    const [completo] = parseUsers(NODO);
    const [basico] = parseUsers(fichasBasicas(NODO));
    expect({ ...basico, raw: null }).toEqual({ ...completo, raw: null });
  });

  it('con la base vacía no falla', () => {
    expect(fichasBasicas(null)).toEqual({});
    expect(fichaBasica('raro')).toEqual({});
  });
});

describe('api/users: quién y a quién', () => {
  it('un uid no puede apuntar a otro nodo', () => {
    expect(isUid('aB3-_9')).toBe(true);
    for (const malo of ['', '../songs', 'a/b', 'a.b', 'a b', undefined, ['a']]) {
      expect(isUid(malo)).toBe(false);
    }
  });

  it('solo acepta un pase con su forma', () => {
    expect(bearer('Bearer aaa.bbb-_.ccc')).toBe('aaa.bbb-_.ccc');
    for (const malo of [undefined, '', 'aaa', 'Bearer ', 'Bearer a b', 'Basic aaa']) {
      expect(bearer(malo)).toBeNull();
    }
  });
});
