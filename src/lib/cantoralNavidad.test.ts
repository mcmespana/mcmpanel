import { describe, expect, it } from 'vitest';
import {
  EMPTY_NAVIDAD_FORM,
  buildEventOptions,
  buildNavidadPatch,
  editionPacks,
  effectivePackIds,
  eventLeadHash,
  homePreviewLine,
  parseNavidadForm,
  parsePackOptions,
  proposeEventTitle,
  slugify,
  splitEventText,
  validateNavidadForm,
  withEdition,
  yearOptions,
  type NavidadForm,
} from './cantoralNavidad';

const pack = (extra: Record<string, unknown>) => ({
  items: [{ type: 'song' }, { type: 'break' }, { type: 'song' }],
  totalSeconds: 600,
  ...extra,
});

/** `songs/packs` como lo publica el repo del cantoral: unos con campos nuevos, otros antiguos. */
const PACKS_NODE = {
  updatedAt: 1,
  data: {
    'p-2026-b': pack({
      title: 'Segundo',
      eventId: 'villancicos-solidarios',
      eventTitle: 'Villancicos Solidarios',
      year: 2026,
      order: 2,
      date: '2026-12-19',
    }),
    'p-2026-a': pack({
      title: 'Primero',
      eventId: 'villancicos-solidarios',
      eventTitle: 'Villancicos Solidarios',
      year: 2026,
      order: 1,
      // Más tardía que «Segundo»: el orden manda sobre fecha y título.
      date: '2026-12-20',
    }),
    'p-2025': pack({
      title: 'Del año pasado',
      eventId: 'villancicos-solidarios',
      eventTitle: 'Villancicos Solidarios',
      year: 2025,
      order: 1,
      date: '2025-12-20',
    }),
    // Antiguo: sin eventId/eventTitle/year, solo el texto `event`.
    'p-viejo': pack({
      title: 'Ensayo viejo',
      event: 'Ensayos Villancicos Solidarios 2024 · Cuatro Esquinas',
      date: '2024-12-14',
    }),
    // Sin año en ningún sitio.
    'p-sin-año': pack({ title: 'Suelto', event: 'Concierto de primavera' }),
  },
};

const packs = parsePackOptions(PACKS_NODE);

const form = (extra: Partial<NavidadForm> = {}): NavidadForm => ({
  ...EMPTY_NAVIDAD_FORM,
  enabled: true,
  title: 'Villancicos Solidarios 2026',
  liveKey: 'ensayos-2026',
  eventId: 'villancicos-solidarios',
  eventName: 'Villancicos Solidarios',
  year: 2026,
  ...extra,
});

describe('texto del evento y slugs', () => {
  it('separa nombre y año, sin « · sitio»', () => {
    expect(
      splitEventText('Ensayos Villancicos Solidarios 2026 · Cuatro Esquinas'),
    ).toEqual({ name: 'Ensayos Villancicos Solidarios', year: 2026 });
    expect(splitEventText('Concierto de primavera')).toEqual({
      name: 'Concierto de primavera',
      year: null,
    });
    expect(splitEventText('2026')).toEqual({ name: '2026', year: null });
  });

  it('slug sin tildes ni símbolos', () => {
    expect(slugify('  Ensayos Villancicos Solidarios ')).toBe('ensayos-villancicos-solidarios');
    expect(slugify('Año Jubilar: ¡Ñandú!')).toBe('ano-jubilar-nandu');
  });

  it('propone «{evento} {año}»', () => {
    expect(proposeEventTitle('Villancicos', 2026)).toBe('Villancicos 2026');
    expect(proposeEventTitle('Villancicos', null)).toBe('Villancicos');
    expect(proposeEventTitle('', 2026)).toBe('');
  });
});

describe('catálogo de eventos y años', () => {
  it('lee eventId/year/order y, si faltan, los saca del texto `event`', () => {
    const viejo = packs.find((p) => p.id === 'p-viejo')!;
    expect(viejo).toMatchObject({
      eventId: 'ensayos-villancicos-solidarios',
      eventTitle: 'Ensayos Villancicos Solidarios',
      year: 2024,
      order: null,
    });
    expect(packs.find((p) => p.id === 'p-2026-a')).toMatchObject({
      eventId: 'villancicos-solidarios',
      year: 2026,
      order: 1,
      songs: 2,
      minutes: 10,
    });
  });

  it('agrupa por evento con sus años', () => {
    expect(buildEventOptions(packs)).toEqual([
      { id: 'concierto-de-primavera', title: 'Concierto de primavera', years: [] },
      {
        id: 'ensayos-villancicos-solidarios',
        title: 'Ensayos Villancicos Solidarios',
        years: [2024],
      },
      { id: 'villancicos-solidarios', title: 'Villancicos Solidarios', years: [2025, 2026] },
    ]);
  });

  it('ofrece el año actual aunque no tenga packs, y el guardado', () => {
    const events = buildEventOptions(packs);
    expect(yearOptions(events, 'villancicos-solidarios', null, 2027)).toEqual([2025, 2026, 2027]);
    expect(yearOptions(events, 'otro-evento', 2030, 2026)).toEqual([2026, 2030]);
  });

  it('los repertorios de una edición salen por `order`', () => {
    expect(editionPacks(packs, 'villancicos-solidarios', 2026).map((p) => p.id)).toEqual([
      'p-2026-a',
      'p-2026-b',
    ]);
    expect(editionPacks(packs, 'villancicos-solidarios', 2027)).toEqual([]);
    expect(editionPacks(packs, '', 2026)).toEqual([]);
  });
});

describe('lectura del formulario', () => {
  it('lee la edición y el coro', () => {
    const f = parseNavidadForm({
      updatedAt: 5,
      data: {
        mode: 'navidad',
        event: {
          title: 'Villancicos Solidarios 2026',
          eventId: 'villancicos-solidarios',
          year: 2026,
          choir: { id: 'coro-1', name: 'Coro Consolación Castellón' },
          packs: ['p-2026-b'],
        },
      },
    });
    expect(f).toMatchObject({
      eventId: 'villancicos-solidarios',
      eventName: 'Villancicos Solidarios',
      year: 2026,
      choirId: 'coro-1',
      choirName: 'Coro Consolación Castellón',
      pickPacks: true,
      packs: ['p-2026-b'],
    });
  });

  it('un evento antiguo (sin edición) se lee sin romper nada', () => {
    const f = parseNavidadForm({
      data: { event: { title: 'Ensayos', packs: [] } },
    });
    expect(f).toMatchObject({ eventId: '', year: null, choirName: '', pickPacks: false });
  });

  it('un coro sin nombre no cuenta, y un año raro se ignora', () => {
    const f = parseNavidadForm({
      data: { event: { title: 'X', year: 'pasado', choir: { id: 'c' } } },
    });
    expect(f.year).toBeNull();
    expect(f.choirId).toBe('');
  });
});

describe('título que sigue a la edición', () => {
  it('se vuelve a proponer mientras nadie lo toque', () => {
    const a = withEdition(EMPTY_NAVIDAD_FORM, {
      eventId: 'villancicos-solidarios',
      eventName: 'Villancicos Solidarios',
      year: 2026,
    });
    expect(a.title).toBe('Villancicos Solidarios 2026');
    expect(withEdition(a, { year: 2027 }).title).toBe('Villancicos Solidarios 2027');
  });

  it('no pisa el título que ya había antes de elegir edición', () => {
    // Forma real del nodo en producción (11-dic-2026): sin eventId/year/choir.
    const real = parseNavidadForm({
      updatedAt: 1796945469178,
      data: {
        mode: 'normal',
        review: { enabled: true, tag: 'consolacion' },
        event: { title: 'Ensayos Villancicos Solidarios', packs: ['pack-nuevo'], liveKey: 'ensayos-2026' },
      },
    });
    const a = withEdition(real, {
      eventId: 'villancicos-solidarios',
      eventName: 'Villancicos Solidarios',
      year: 2026,
    });
    expect(a.title).toBe('Ensayos Villancicos Solidarios');
  });

  it('respeta un título cambiado a mano', () => {
    const a = { ...form(), title: 'Ensayos de Navidad' };
    expect(withEdition(a, { year: 2027 }).title).toBe('Ensayos de Navidad');
  });
});

describe('qué sale en Inicio', () => {
  it('sin elegir: todos los de la edición, en su order', () => {
    expect(effectivePackIds(form(), packs)).toEqual(['p-2026-a', 'p-2026-b']);
  });

  it('elegidos: manda ese orden', () => {
    const f = form({ pickPacks: true, packs: ['p-2026-b', 'p-2026-a'] });
    expect(effectivePackIds(f, packs)).toEqual(['p-2026-b', 'p-2026-a']);
  });

  it('«elegir» encendido pero vacío vale como todos', () => {
    expect(effectivePackIds(form({ pickPacks: true }), packs)).toEqual(['p-2026-a', 'p-2026-b']);
  });

  it('sin edición (formato antiguo): todos los packs', () => {
    expect(effectivePackIds(form({ eventId: '', year: null }), packs)).toHaveLength(packs.length);
  });

  it('frase de vista previa', () => {
    const f = form({ choirName: 'Coro Consolación Castellón' });
    expect(homePreviewLine(f, packs)).toBe(
      'En Inicio saldrá: Villancicos Solidarios 2026 · Coro Consolación Castellón — Repertorios 2026: Primero, Segundo',
    );
    expect(homePreviewLine(form({ year: 2027 }), packs)).toBe(
      'En Inicio saldrá: Villancicos Solidarios 2026 — Repertorios 2027: ninguno (la app dirá que aún no hay repertorios de 2027)',
    );
  });
});

describe('validación', () => {
  const texts = (f: NavidadForm, level: 'error' | 'warning') =>
    validateNavidadForm(f, packs)
      .filter((i) => i.level === level)
      .map((i) => i.text);

  it('una edición completa no da errores ni avisos', () => {
    expect(validateNavidadForm(form(), packs)).toEqual([]);
  });

  it('evento sin año, o año sin evento, no se puede guardar', () => {
    expect(texts(form({ year: null }), 'error')).toContain('Elige el año de la edición.');
    expect(texts(form({ eventId: '' }), 'error')).toContain(
      'Elige el evento de la edición (o quita el año).',
    );
  });

  it('avisa si la edición no tiene repertorios', () => {
    expect(texts(form({ year: 2027 }), 'warning')).toContain(
      'La edición 2027 no tiene repertorios publicados: la app dirá que aún no hay repertorios de 2027.',
    );
  });

  it('no avisa de edición vacía si se han elegido a mano', () => {
    const f = form({ year: 2027, pickPacks: true, packs: ['p-2026-a'] });
    expect(texts(f, 'warning').join('\n')).not.toContain('no tiene repertorios publicados');
    expect(texts(f, 'warning').join('\n')).toContain('de otra edición');
  });

  it('avisa de «elegir» encendido sin ninguno', () => {
    expect(texts(form({ pickPacks: true }), 'warning')[0]).toContain('sin ningún repertorio marcado');
  });

  it('el coro o el año sueltos también exigen título', () => {
    expect(texts(form({ title: '' }), 'error')).toContain(
      'Un evento necesita título; si no hay evento, deja vacíos sus campos.',
    );
  });
});

describe('lo que se escribe', () => {
  const NOW = 2_000_000_000_000;

  it('escribe la edición junto a lo de siempre, campo a campo', () => {
    const f = form({
      place: 'Cuatro Esquinas',
      date: '2026-12-19',
      liveTransport: 'both',
      leadCode: '1234',
      choirId: 'coro-1',
      choirName: 'Coro Consolación Castellón',
    });
    const patch = buildNavidadPatch(f, 1, NOW);
    expect(patch).toMatchObject({
      'data/mode': 'navidad',
      'data/event/title': 'Villancicos Solidarios 2026',
      'data/event/place': 'Cuatro Esquinas',
      'data/event/date': '2026-12-19',
      'data/event/packs': [],
      'data/event/liveKey': 'ensayos-2026',
      'data/event/liveTransport': 'both',
      'data/event/leadPinHash': eventLeadHash('ensayos-2026', '1234'),
      'data/event/eventId': 'villancicos-solidarios',
      'data/event/year': 2026,
      'data/event/choir': { id: 'coro-1', name: 'Coro Consolación Castellón' },
      updatedAt: NOW,
    });
    // Nunca el evento entero: se llevaría por delante lo que no conocemos.
    expect(patch).not.toHaveProperty('data/event');
  });

  it('coro a mano: solo `name`', () => {
    const patch = buildNavidadPatch(form({ choirName: 'Coro de la parroquia' }), 1, NOW);
    expect(patch['data/event/choir']).toEqual({ name: 'Coro de la parroquia' });
  });

  it('sin coro, borra el campo', () => {
    expect(buildNavidadPatch(form(), 1, NOW)['data/event/choir']).toBeNull();
  });

  it('«Elegir y ordenar» guarda los packs en orden', () => {
    const patch = buildNavidadPatch(form({ pickPacks: true, packs: ['p-2026-b', 'p-2026-a'] }), 1, NOW);
    expect(patch['data/event/packs']).toEqual(['p-2026-b', 'p-2026-a']);
  });

  it('apagar «Elegir y ordenar» guarda packs vacío aunque quedara la lista', () => {
    const patch = buildNavidadPatch(form({ pickPacks: false, packs: ['p-2026-a'] }), 1, NOW);
    expect(patch['data/event/packs']).toEqual([]);
  });

  it('sin edición quita eventId y year', () => {
    const patch = buildNavidadPatch(form({ eventId: '', year: null }), 1, NOW);
    expect(patch['data/event/eventId']).toBeNull();
    expect(patch['data/event/year']).toBeNull();
  });

  it('no toca campos de otras pantallas ni el evento entero', () => {
    const keys = Object.keys(buildNavidadPatch(form(), 1, NOW));
    for (const k of keys) {
      expect(k).toMatch(/^(data\/(mode|from|to|featuredCategory|event\/\w+)|updatedAt)$/);
    }
    expect(keys.some((k) => /livePresets|reactions|maintenance|minAppVersion|volumeButtons|review/.test(k))).toBe(false);
  });

  it('sin título, borra el evento entero', () => {
    const patch = buildNavidadPatch({ ...EMPTY_NAVIDAD_FORM }, 1, NOW);
    expect(patch['data/event']).toBeNull();
    expect(Object.keys(patch).some((k) => k.startsWith('data/event/'))).toBe(false);
  });

  it('updatedAt siempre mayor que el anterior', () => {
    expect(buildNavidadPatch(form(), NOW + 5_000, NOW).updatedAt).toBe(NOW + 5_001);
  });

  it('leer y volver a guardar un nodo no cambia la edición', () => {
    const f = parseNavidadForm({
      data: {
        mode: 'navidad',
        event: {
          title: 'T',
          eventId: 'villancicos-solidarios',
          year: 2026,
          choir: { id: 'c', name: 'Coro' },
          packs: ['p-2026-a'],
        },
      },
    });
    const patch = buildNavidadPatch(f, 1, NOW);
    expect(patch).toMatchObject({
      'data/event/eventId': 'villancicos-solidarios',
      'data/event/year': 2026,
      'data/event/choir': { id: 'c', name: 'Coro' },
      'data/event/packs': ['p-2026-a'],
    });
  });
});
