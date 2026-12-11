import { useEffect, useMemo, useState } from 'react';
import { onValue, ref } from 'firebase/database';
import { getDB } from '@/lib/firebase';
import { onRulesError } from '@/lib/firebaseRules';
import { parseChoirs } from '@/lib/choirs';

export interface ChoirOption {
  id: string;
  name: string;
}

/**
 * Los coros de `/choirs` (solo `id` y nombre), en directo y por orden
 * alfabético. Para el desplegable de «Coro» del evento de Cantoral · Navidad.
 */
export function useChoirOptions(section = 'Cantoral · Navidad'): ChoirOption[] {
  const [node, setNode] = useState<unknown>(null);

  useEffect(
    () =>
      onValue(
        ref(getDB(), 'choirs'),
        (snap) => setNode(snap.val()),
        onRulesError('choirs', section),
      ),
    [section],
  );

  return useMemo(
    () => parseChoirs(node).map((c) => ({ id: c.id, name: c.name })),
    [node],
  );
}
