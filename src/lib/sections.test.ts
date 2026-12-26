import { describe, expect, it } from 'vitest';
import { SECTION_META, SECTION_ORDER, pathForSection, sectionForPath } from './sections';

describe('sectionForPath', () => {
  it('cada sección se abre con su propia dirección', () => {
    for (const id of SECTION_ORDER) expect(sectionForPath(pathForSection(id))).toBe(id);
    expect(SECTION_ORDER.length + 1).toBe(Object.keys(SECTION_META).length);
  });

  it('los enlaces viejos del cantoral y de los coros llevan a «Cantoral»', () => {
    for (const path of ['/coros', '/cantoral/navidad', '/cantoral-navidad', '/cantoral-contrasenas'])
      expect(sectionForPath(path)).toBe('songs');
  });
});
