# Changelog — MCM Panel

Solo cambios que se notan al usar el panel o que cambian lo que se escribe en
Firebase. Lo más reciente, arriba.

## 2026-12-11

### Cantoral · Navidad: edición en curso del evento

La app MCM Cantoral agrupa los packs como **Evento → Edición (año) →
Repertorios** y en Inicio enseña solo los de la edición en curso. El editor del
evento ya dice cuál es:

- Selector **Evento** con los de `songs/packs` (por `eventId`/`eventTitle` del
  pack; si no los trae, por el texto `event` sin año ni « · sitio») y «Otro…»
  (texto libre; `eventId` = slug del título).
- Selector **Año**: los años del evento y el año actual aunque aún no tenga packs.
- **Coro**: desplegable de `/choirs` (guarda `{ id, name }`) o texto libre (solo `name`).
- **Repertorios**: por defecto «Todos los de {evento} {año}» (`packs: []`);
  «Elegir y ordenar» enseña los de la edición para marcar y ordenar. Cuenta
  cuántos hay y avisa si la edición no tiene ninguno.
- El **título** se propone como «{evento} {año}» (se respeta si se cambia a mano).
- Vista previa: «En Inicio saldrá: {título} · {coro} — Repertorios {año}: …».
- Al guardar se escriben `event.eventId`, `event.year` y `event.choir` junto a lo
  de siempre. **`data/event` ya no se escribe entero**: va campo a campo, así que
  no se borra lo que esta pantalla no conoce.
- Nota: Firebase no guarda arrays vacíos, así que `packs: []` queda como campo
  ausente en la base de datos (la app lo lee igual).

MCM App no cambia. No se toca `songs/packs` ni las reglas de Firebase.

### Tests

- Primer arnés de tests del repo: `npm test` (Vitest). Cubre la lógica del
  editor de Navidad en `src/lib/cantoralNavidad.test.ts`.
