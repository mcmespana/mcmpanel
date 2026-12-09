import { useCallback, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { parseCantoralReview, saveCantoralReview } from '@/lib/cantoralReview';

/**
 * Estado y conmutador del modo revisión de MCM Cantoral, a partir de `songs`
 * (la suscripción que ya tiene `JSONManager`). Lo usan la barra lateral y la
 * pestaña «Revisión» de Cantoral: los dos ven lo mismo en directo.
 */
export function useCantoralReview(songs: unknown) {
  const configNode = (songs as { cantoralConfig?: unknown } | null | undefined)?.cantoralConfig;
  const state = useMemo(() => parseCantoralReview(configNode), [configNode]);
  const [busy, setBusy] = useState(false);

  const setEnabled = useCallback(
    async (enabled: boolean) => {
      setBusy(true);
      try {
        await saveCantoralReview(
          enabled,
          (configNode as { updatedAt?: unknown } | undefined)?.updatedAt,
        );
        toast.success(
          enabled
            ? 'Revisión de MCM Cantoral encendida: solo canciones de la Consolación.'
            : 'Revisión de MCM Cantoral apagada: vuelve el cantoral entero.',
        );
      } catch (e) {
        toast.error('No se pudo cambiar el modo revisión del cantoral', {
          description: e instanceof Error ? e.message : String(e),
        });
      } finally {
        setBusy(false);
      }
    },
    [configNode],
  );

  return { ...state, busy, setEnabled };
}
