# TODO — MCM Panel

> Solo tareas sueltas que no caben en `CLAUDE.md`. Al terminar una, se borra de aquí.

## Rama sin fusionar que merece la pena retomar (revisión del 9/12/2026)

- [ ] **`claude/laughing-goldberg-8k5853`** (8/12): el guardado de la sección Cantoral hace `set('/songs')` con la copia de la pestaña y, al guardar o en el autoguardado de 10 s, devuelve Navidad (`cantoralConfig`) y los packs a su versión vieja. La rama añade `src/lib/songsWrites.ts` (`update()` multi-path solo de las claves del Cantoral, nunca `cantoralConfig`, `packs`, `tags` ni `editor`) y hace que «Cantoral · Navidad» lea `songs` remoto. Fusionar con cuidado: parte de una base anterior a «Cantoral · Contraseñas» y toca `JSONManager.tsx`; además cambia `api/_lib/push.ts` y `process-scheduled.ts`, que ya han avanzado en `main`.
