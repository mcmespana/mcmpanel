# MCM Panel — Contexto del proyecto para agentes

> Panel de administración del ecosistema **MCM App**. Todo lo que se edita aquí
> se guarda en Firebase Realtime Database y la app móvil lo consume sin
> necesidad de publicar versiones nuevas.

---

## Diseño

**Antes de tocar interfaz, lee [`design.md`](design.md).** Dice en qué el panel
es distinto a la app **a propósito** (oscuro tipo consola, denso, tabla antes
que tarjeta) y en qué tiene que ir de la manita con ella: pintar con los
colores reales de MCM lo que representa datos de la app, espejar catálogos en
vez de reinventarlos, vocabulario común, y la forma de los datos por encima de
la estética. La guía de la app —que manda en todo lo compartido— es
`design.md` del repo `mcmapp`.

## Qué es

SPA de **React 18 + TypeScript + Vite + shadcn-ui/Tailwind**, desplegada en
**Vercel**. Además del frontend hay **funciones serverless** en `api/`
(notificaciones push + proxy de calendarios) y un **cron externo**
(cron-job.org) que dispara el procesado de notificaciones programadas.

```
[Admin] → MCM Panel (SPA React)
            ├─ lee/escribe Firebase RTDB (SDK cliente, sin Firebase Auth)
            └─ POST /api/notifications/* (Vercel) → Expo Push API → dispositivos
                                        └─ Firebase /notifications, /scheduledNotifications
```

**Autenticación**: solo un código de acceso verificado en cliente
(`src/lib/auth.ts`, hash SHA-256 + cookie). No hay Firebase Auth ni protección
server-side; los endpoints `api/notifications/*` solo protegen el cron con
`CRON_SECRET`. ⚠️ Ver "Seguridad" abajo.

## Secciones reales (src/lib/sections.ts)

| Sección | Slug | Nodo Firebase | Notas |
| ------- | ---- | ------------- | ----- |
| Inicio | `/` | — | Dashboard de atajos |
| App | `/app` | `/app` | Feedback y evaluaciones de la app |
| Álbumes | `/albums` | `/albums` | `{ data: [...], updatedAt }` |
| Calendarios | `/calendarios` | `/calendars` | Fuentes ICS `{ id, name, url, color }` |
| Cantoral | `/cantoral/<pestaña>` (y los enlaces viejos `/cantoral-navidad`, `/cantoral-contrasenas`) | `/songs/cantoralConfig`, `/_config/cantoral/*` (lee `songs/data` y `songs/packs`) | **Todo lo de MCM Cantoral en una sección** (`CantoralSection.tsx`, pestañas). Las canciones **ya no se editan aquí**: la fuente de verdad es el gestor del cantoral (`https://cantoral.tarpon-atria.ts.net/`, botón «Editar canciones»), que hace PUT de `songs/data`; las colas `ediciones/solicitudes/fallitos` las escribe la app. Pestañas: **Navidad**, **Contraseñas** y **Revisión** (abajo). Nada pasa por el `set('/songs')` del JSONManager |
| ↳ Navidad | `/cantoral/navidad` | `/songs/cantoralConfig` | **Modo Navidad de MCM Cantoral** (app `mcmespana/mcmcantoral`): interruptor, ventana `from`–`to`, categoría destacada y el evento (título, sitio, fecha, **edición en curso** —`event.eventId` + `event.year` + `event.choir {id?, name}`: selectores Evento/Año/Coro; con `eventId`+`year`, `packs` es opcional y vacío = todos los repertorios de esa edición por su `order`; el título se propone «{evento} {año}»—, bloques de `songs/packs`, `liveKey`, `liveTransport`, y el **código para dirigir** como `event.leadPinHash` = `contentHash('evento:'+liveKey+':'+código)`, FNV-1a espejo de `mcmcantoral:services/live/protocol.ts`; **solo se guarda el hash, nunca el código en claro**, y si cambia `liveKey` hay que reponerlo: la huella se quita). **Escribe granular** (`update()` sobre `data/mode`, `data/event/<campo>`…, nunca `data/event` entero para no borrar campos desconocidos; `src/lib/cantoralNavidad.ts`) y sube `updatedAt` en ms **siempre mayor** que el anterior (la app solo baja el nodo si es mayor). No toca `livePresets`, `reactions`, `maintenance`, `minAppVersion*`, `volumeButtons` ni `review`. **Es la fuente de verdad de este nodo** (D-19 revisada): el repo del cantoral no debe publicarlo |
| ↳ Contraseñas | `/cantoral/contrasenas` | `/_config/cantoral/adminCodes`, `/_config/cantoral/adminCodeHashes` | **Contraseñas de edición de MCM Cantoral** (app sin login: quien la escribe en Ajustes → «Soy administrador» puede editar canciones). `adminCodes/<id> = { label, expiresAt?, createdAt, createdBy }` (`expiresAt` en ms = final del día elegido en hora de Madrid; sin él no caduca) se lee y se escribe; `adminCodeHashes/<id>` = SHA-256 hex de `code.trim().toLowerCase()`, calculado en el navegador, **solo se escribe** (las reglas no dejan leerlo; no lo leas ni lo enseñes). Mismo `<id>` (slug `[a-z0-9-]`) en los dos nodos. Crear y borrar van en un solo `update()` multipath sobre `_config/cantoral`; editar toca solo `expiresAt` o solo la huella. `src/lib/cantoralAdminCodes.ts` |
| ↳ Revisión | `/cantoral/revision` (+ interruptor «Revisión · MCM Cantoral» en la barra lateral) | `/songs/cantoralConfig/data/review` | **Modo revisión de tiendas de MCM Cantoral**: `{ enabled: true, tag: 'consolacion', since }` (apagado = sin el campo) + `updatedAt` mayor. La app solo enseña las canciones con esa etiqueta, sin ningún aviso, y se queda en modo normal aunque Navidad esté encendido. Filtra en memoria: `songs/data` no se toca (MCM App no se entera). Independiente del «Revisión · MCM App» de Perfiles. Encenderlo **antes** de sacar la build para revisión: la semilla del binario se lleva el interruptor. `src/lib/cantoralReview.ts` + `src/hooks/useCantoralReview.ts` |
| Wordle | `/wordle` | `/wordle` | Dormido en la app |
| Actividades | `/actividades` | `/activities` (+ legacy `/jubileo`) | Eventos y sus subsecciones. `activities/_meta = { updatedAt, data: { activeEventId } }` marca el evento activo global. **Varios horarios en un evento**: nodos `horario1`…`horario8` (`{ updatedAt, data, meta: { nombre, color? } }`; sin `color` la app calcula uno que combina con el del evento); la app enseña un selector con los nombres (convención en `mcmapp/docs/funcionalidades/EVENTOS.md`). Al guardar una subsección se conservan `hidden` y `meta`. **Logo del evento**: `activities/<id>/_meta.heroImageUrl` (se sube a Storage desde los metadatos del evento; la app lo pinta en el hub en vez del emblema de estrellitas) o, alternativa, `_meta.heroSvg` (SVG como texto, validado: `src/lib/heroSvg.ts` espeja `mcm-app/utils/eventHeroSvg.ts`; la imagen subida manda sobre el SVG). **Acceso al evento** (bloque bajo el logo): `_meta.access = { mode: 'open'|'notice'|'strict', family?, message? }` (`notice` = todos lo ven y al entrar se avisa a quien no está inscrito; `strict` = invisible salvo para inscritos; `family` ausente = true; `message` ≤ 280, texto plano). Validación espejo de la app en `src/lib/eventAccess.ts` (`parseEventAccess`: modo desconocido → `notice`). Volver a «Abierto» guarda `mode: 'open'` conservando `family`/`message`. **Qué inscritos cuentan no se elige aquí**: lo enlaza Comunica Tools (Ajustes del evento → «Evento de la MCM App» = id de este evento). Candado en la lista para los restringidos y pista en Notificaciones si «Abrir un evento» apunta a uno restringido sin audiencia `event-<id>`. Plan: `mcmapp/docs/planes/PLAN_EVENTOS_RESTRINGIDOS.md` |
| Notificaciones | `/notificaciones` | `/notifications`, `/scheduledNotifications`, `/pushTokens` | Composer con audiencia de 4 ejes (todos/perfil/delegación/evento) + programadas (editables mientras estén pendientes: `PUT api/notifications/schedule?id=`; la audiencia se evalúa al enviar, no al programar) + pestaña **Silenciosas** (escribe en `/notifications` sin push; edita/desactiva/borra registros, vía `api/notifications/silent.ts`) |
| Encuestas | `/encuestas` | `/surveys`, `/surveyReports` | Encuestas/evaluaciones (contrato en mcmapp). Soporta todo el contrato: `ratings`, `maxSelect`, `section` y rutas `showIf` (editor, vista previa, análisis y export), y escalas como **slider** (`display: 'slider'`, `unit`, `step`; atajo «Pregunta de edad» 12–60). Si la encuesta tiene **edad** (`isAgeQuestion`, `src/lib/ageBands.ts`), Análisis enseña chips de franja de edad (12–15, 16–17, 18–20, 21–25, 26–35, 36+ o rango a mano), la tarjeta «Por edades» (histograma clicable + tabla de puntuaciones por franja, ordenable por diferencia) y el Informe puede filtrarse por franja (`SegmentFilter.range`). Pestaña **Informe**: PDF, imágenes para WhatsApp y **enlaces públicos** `/informe/<slug>` (página sin login que lee `surveyReports/<slug>/data`, una foto ya agregada). Ver `docs/INFORMES.md`. **Evaluación de evento**: Publicación → «Dónde se muestra en la app» escribe `data.showIn` (`home`: `subscribed`/`all`/`off`, `event`: bool). Si el evento tiene preguntas propias en la app (espejo `src/lib/eventEvaluationDefaults.ts`), el editor **no guarda `questions`** cuando coinciden con ese espejo, y avisa con «Usar las de la app» si en Firebase hay otras: un espejo viejo guardado en Firebase pisó las preguntas nuevas del Congreso M+C (1-dic-2026). **Si la app cambia esas preguntas, regenera el espejo** desde `mcm-app/firebase-seed/eventos/<evento>-evaluacion.json` |
| Coros | `/coros` | `/choirs`, `/choirSessions/<choirId>`, `/playlistShares` | Coros de los que cuelgan las playlists compartidas. Los crea la gente desde la app (sin login): aquí se borran, se renombran y se **retoca la fecha** de cada playlist, que es lo que ordena el histórico y decide cuál es «la última». Escribe con `update()`/`remove()` granular, NO por el guardado de nodo completo |
| Usuarios | `/usuarios` | `/users` (por `api/users.ts`) | Solo escribe `users/{uid}/isAdmin`. Por servidor y con **login de Google de una cuenta `isAdmin`**: devuelve una lista cerrada de campos (`api/_lib/usuarios.ts`), nunca `contigo/**`. Necesita `FIREBASE_DB_SECRET` en Vercel; sin él contesta 501 y la sección lee la base directamente, que solo funciona mientras las reglas de Firebase no estén puestas |
| Perfiles | `/perfiles` | `/profileConfig` | Perfiles, delegaciones, overrides, flags globales, modo revisión. `delegationList` **se deriva** de `delegations` al guardar (la app la ignora y hace lo mismo): no se edita a mano |

## Contratos con la app (fuente de verdad: repo `mcmapp`)

| Tema | Documento |
| ---- | --------- |
| Notificaciones (payload, rutas, topics, `/pushTokens`) | `mcmapp/docs/contratos/NOTIFICACIONES_CONTRATO.md` |
| Sistema de perfiles (`/profileConfig`) | `mcmapp/docs/contratos/PANEL_PERFILES.md` |
| Encuestas | `mcmapp/docs/contratos/ENCUESTAS_CONTRATO.md` |
| Coros y playlists compartidas (`/choirs`) | `mcmapp/docs/funcionalidades/COROS.md` |
| Eventos (estructura `activities/*`) | `mcmapp/docs/funcionalidades/EVENTOS.md` |

Reglas de oro al tocar datos:

1. **`updatedAt` siempre**: la app cachea por `updatedAt`; si escribes `data`
   sin tocar `updatedAt` del mismo nodo, los clientes no verán el cambio.
2. **La forma de los nodos es `{ updatedAt, data }`** (hook `useFirebaseData`
   de la app). No escribas campos "en plano" que la app espera bajo `data`.
3. **No sobrescribas lo que escribe la app**: `pushTokens.topics`,
   `activities/*/evaluacion/respuestas`, `songs/ediciones|solicitudes|fallitos`,
   `*/compartiendo`. Guardados de nodo completo deben preservarlos.
4. **IDs contra catálogo**: tabs/homeButtons/masItems/albumTags de perfiles
   deben salir de `src/lib/profileCatalog.ts` (espejo de
   `mcm-app/constants/profileCatalog.ts`). Un ID desconocido se descarta
   silenciosamente en la app.
5. **Eventos**: crear una actividad aquí NO la hace visible en la app; la app
   necesita registrarla en `mcm-app/constants/events.ts` (ver EVENTOS.md).
   El id del evento (p. ej. `visitapapa26`) es también el sufijo del topic de
   suscripción `event-<id>`.

## Mecánica de guardado (JSONManager)

- Suscripción en tiempo real **nodo a nodo** (`MANAGED_NODES`: los 8 de
  `JSONData`), NO a la raíz. Conceder `.read` en `/` sería conceder `/users`
  —el diario de Contigo de todo el mundo— y `.read` cascadea sin poder
  revocarse. De paso, ya no se baja la base entera cada vez que un móvil manda
  su heartbeat de `/pushTokens`. **Si añades una clave a `JSONData`, añádela a
  `MANAGED_NODES`** o su sección se quedará siempre vacía.
- Las ediciones se acumulan en `pendingUpdates` y se escriben con `set()` de
  **nodo completo** cada 10 s (auto-save) o con el botón de guardado.
- El listener remoto NO debe pisar secciones con cambios pendientes.
- ⚠️ **Excepciones al `set()` de nodo completo** — nodos que la app también
  escribe y que un `set()` borraría:
  - `/activities` y `/jubileo`: `update()` multi-path solo de las subrutas
    editadas (`src/lib/activityWrites.ts`).
  - `/app`: solo `app/feedback` y `app/updatedAt`. `app/evaluations` (respuestas
    de los dispositivos) y `app/evaluationConfig` (lo gestiona Encuestas) NO se
    tocan. Antes se borraban en cada guardado de la sección App.
  - `/wordle`: solo `daily-words` y `updatedAt`.
  - Coros, Encuestas, Usuarios y Cantoral (todas sus pestañas) no pasan por aquí: escriben granular por su
    cuenta. Las notificaciones silenciosas tampoco: van por `api/notifications/silent.ts`.
  Si añades una sección cuyo nodo comparta árbol con escrituras de la app,
  añádela a esta lista en `writePending()`.

## Comandos

```bash
npm run dev        # desarrollo (localhost:8080)
npm run lint       # oxlint (.oxlintrc.json; sustituye a ESLint desde el 06/12/2026)
npm run typecheck  # tsc --noEmit (vite build usa SWC y no comprueba tipos)
npm test           # vitest run (lógica pura en src/lib/*.test.ts)
npm run build      # build de producción (vite build)
npm run preview    # smoke test del build
```

## Archivos clave

| Qué | Archivo |
| --- | ------- |
| Orquestador + guardado | `src/components/JSONManager.tsx` |
| Registro de secciones | `src/lib/sections.ts` |
| Firebase (cliente) | `src/lib/firebase.ts` (env `VITE_*`) |
| Login por código | `src/lib/auth.ts` + `src/components/LoginPage.tsx` |
| Envío push (compartido) | `api/_lib/push.ts` |
| Endpoints push | `api/notifications/{send,schedule,process-scheduled}.ts` |
| Usuarios por servidor | `api/users.ts` + `api/_lib/usuarios.ts`, cliente en `src/lib/usersApi.ts` |
| Segmentación de audiencia | `src/lib/audience.ts` (espejo en `api/_lib/push.ts`) |
| Catálogo de perfiles | `src/lib/profileCatalog.ts` (espejo de la app) |
| Colores de marca MCM | `src/lib/brandTokens.ts` (espejo de `mcm-app/constants/colors.ts`) — lo que representa datos de la app se pinta con esto, no con la paleta del panel |
| Seed de profileConfig | `src/lib/profileConfigSeed.ts` |
| Modo revisión de stores | `src/lib/appReviewMode.ts` |
| Encuestas | `src/lib/surveys.ts` |
| Informes (modelo, export, enlaces) | `src/lib/surveyReport.ts`, `src/lib/reportExport.ts`, `src/lib/reportShares.ts`, `docs/INFORMES.md` |
| Página pública de informe (sin login) | `src/pages/PublicReport.tsx` (ruta `/informe/<slug>`, detectada en `App.tsx` antes del login) |
| Cantoral (pestañas) | `src/components/sections/CantoralSection.tsx` → `NavidadSection`, `CantoralAdminCodesSection`, `CantoralReviewPanel` |
| Contraseñas de edición del Cantoral | `src/lib/cantoralAdminCodes.ts` |
| Modo revisión de MCM Cantoral | `src/lib/cantoralReview.ts` + `src/hooks/useCantoralReview.ts` |
| Coros | `src/lib/choirs.ts` + `src/components/sections/ChoirsSection.tsx` |

## Seguridad (estado real)

- El panel escribe con el **SDK cliente de Firebase, sin autenticación**.
- `mcm-app/database.rules.json` (repo mcmapp) ya está **preparado para
  desplegarse sin romper el panel**: los permisos que este panel necesita
  cuelgan de dos banderas en `/_config` (`legacyPanelWrites`,
  `legacyNotificationsOpen`), que el propio despliegue enciende antes de poner
  las reglas. Guía: `mcmapp/docs/desarrollo/FIREBASE_REGLAS.md`.
- **Con las reglas puestas, el navegador no puede leer `/users`** (es leer
  `users/<uid>/contigo/**`, el diario de cada persona): por eso *Usuarios* va por
  `api/users.ts`. El contador de destinatarios del composer sigue funcionando
  mientras `legacyNotificationsOpen` esté encendida. Lo demás del panel sigue
  sin login (decisión D2: Firebase Auth + `users/<uid>/isAdmin`; el login ya
  está hecho en `src/lib/usersApi.ts`, por si se lleva al resto).
- **Diagnóstico**: `src/lib/firebaseRules.ts` recoge todo `PERMISSION_DENIED` y
  `FirebaseRulesErrorDialog` lo enseña con el path, la operación y qué mirar.
  Al añadir una suscripción o escritura nueva, pásala por `onRulesError(path,
  seccion)` o `guardWrite(path, seccion, fn)` — si no, el fallo se pierde en la
  consola y la sección se ve vacía sin explicación.
- `api/_lib/push.ts` manda `?auth=$FIREBASE_DB_SECRET` si la variable existe en
  Vercel (retrocompatible: sin ella se comporta como siempre). Ponerla es lo que
  permite apagar `legacyNotificationsOpen`.
- `/api/notifications/send` y `/api/notifications/schedule` siguen sin exigir
  autenticación: cualquiera que conozca la URL puede enviar push a todos los
  usuarios. Pendiente de proteger.

## Checklist antes de push

```bash
npm run lint && npm run typecheck && npm test && npm run build
```

- ¿Tocaste un contrato de datos? Actualiza el doc correspondiente en `mcmapp/docs/`.
- ¿Escribes un nodo nuevo? Comprueba cómo lo lee la app (`useFirebaseData` espera `{ updatedAt, data }`).
