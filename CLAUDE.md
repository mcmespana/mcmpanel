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

## Skills de diseño y animación

De Emil Kowalski (<https://aiforui.dev/skills>), en `.agents/skills/` (`.claude/skills/` son
enlaces). Actualizar: `npx skills@latest update -p --prune`.

**`design.md` manda sobre cualquier skill** (duraciones, curvas, componentes, anti-defaults).

El panel es una herramienta densa: por defecto, **no animes** (`design.md` §5: nada de animar la
aparición de filas de una tabla).

### Úsalas sin preguntar

Di en una línea cuál vas a usar y por qué.

| Cuando… | Skill |
|---|---|
| vas a crear o cambiar una animación, transición o efecto al pulsar | `emil-design-eng`, **antes** de escribirlo |
| algo se arrastra o se desliza con el dedo, como una hoja que se cierra tirando | `gestures` |
| varias cosas se animan a la vez (lista escalonada, cambio de vista) | `choreograph` |
| vas a dar por terminado un cambio que toca animaciones | `improve-animations review`, solo sobre el diff. Con *Block*, arregla antes de entregar |
| una animación va a tirones, sobra o se rompe al pulsar rápido | `improve-animations` (`performance`, `remove` o `interrupt`) |
| algo salta al cargar o al actualizarse | `fix-layout-shift`, solo en ese punto |
| el trabajo es con toasts (Sonner) | `ask-sonner` |
| te describo un efecto que no sé nombrar | `animation-vocabulary` |
| pido algo **nuevo y grande**: una pantalla o un flujo sin patrón ni en el panel ni en `design.md` | `ui-research`, **antes** de diseñar |

Un `hover` que solo cambia de color no cuenta como animación: no dispara `emil-design-eng` ni la revisión.
Si lo nuevo y grande no es de interfaz, investiga igual (documentación oficial y cómo está ya
resuelto en el repo) y cuéntamelo antes de construir.

### Pregunta antes

Una sola pregunta, diciendo qué harías y cuánto abarca:

- pasadas sobre varias pantallas o toda la app (`improve-animations audit` o `find`, o cualquier
  otra skill aplicada a todo);
- `break-ui` al terminar una pantalla nueva que pinta datos reales (nombres, importes, listas);
- `ui-research` para un módulo nuevo entero hecho con patrones conocidos, o si no está claro que lo
  nuevo sea tan grande;
- cualquiera que vaya a instalar dependencias o a dejar código de prueba en el repo.

Si ya lo he pedido con ese alcance, no vuelvas a preguntar.

### Solo si yo las pido

Su autor las bloquea para que no se disparen solas. Si encajan, sugiérelas en una línea; si te
digo que sí, lee su `SKILL.md` y síguelo.

- `/prototype`: no me decido y quiero ver varias versiones.
- `/pick-ui-library`: antes de meter una dependencia de interfaz.
- `/learn-taste`: al final de una sesión en la que te he corregido. Escribe en `design.md`, en
  minúsculas: no crees otro `DESIGN.md`.
- `/find-me-a-prompt`: tengo tiempo y quiero ver qué merece la pena mejorar.
- `/ask-emil`: no sé cuál toca.

Los `/dsb-*` (repasos en masa), igual: solo si los pido.

### No uses ninguna

Para textos, bugs de lógica, datos, SQL, API o cambiar un color por su token. No las encadenes
por sistema ni repitas la misma revisión sobre el mismo diff.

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
| Cantoral | `/cantoral` (y los enlaces viejos `/coros`, `/cantoral-navidad`, `/cantoral-contrasenas`) | — | **Solo enlaces** al editor del cantoral (`https://cantoraladmin.movimientoconsolacion.com/`, repo `mcmapp-cantoral`): canciones, coros y playlists (`#/coros`) y los ajustes de la app MCM Cantoral (`#/ajustes/app`: Navidad, contraseñas de edición y revisión de las tiendas). El editor guarda en su base de datos y copia a Firebase; **el panel no lee ni escribe `songs`, `choirs`, `playlistShares` ni `_config/cantoral`** (`src/components/sections/CantoralSection.tsx`). Escribir ahí desde el panel volvería a dar dos sitios para lo mismo |
| Wordle | `/wordle` | `/wordle` | Dormido en la app |
| Actividades | `/actividades` | `/activities` (+ legacy `/jubileo`) | Eventos y sus subsecciones. `activities/_meta = { updatedAt, data: { activeEventId } }` marca el evento activo global. **Varios horarios en un evento**: nodos `horario1`…`horario8` (`{ updatedAt, data, meta: { nombre, color? } }`; sin `color` la app calcula uno que combina con el del evento); la app enseña un selector con los nombres (convención en `mcmapp/docs/funcionalidades/EVENTOS.md`). Al guardar una subsección se conservan `hidden` y `meta`. **Logo del evento**: `activities/<id>/_meta.heroImageUrl` (se sube a Storage desde los metadatos del evento; la app lo pinta en el hub en vez del emblema de estrellitas) o, alternativa, `_meta.heroSvg` (SVG como texto, validado: `src/lib/heroSvg.ts` espeja `mcm-app/utils/eventHeroSvg.ts`; la imagen subida manda sobre el SVG). **Acceso al evento** (bloque bajo el logo): `_meta.access = { mode: 'open'|'notice'|'strict', family?, message? }` (`notice` = todos lo ven y al entrar se avisa a quien no está inscrito; `strict` = invisible salvo para inscritos; `family` ausente = true; `message` ≤ 280, texto plano). Validación espejo de la app en `src/lib/eventAccess.ts` (`parseEventAccess`: modo desconocido → `notice`). Volver a «Abierto» guarda `mode: 'open'` conservando `family`/`message`. **Qué inscritos cuentan no se elige aquí**: lo enlaza Comunica Tools (Ajustes del evento → «Evento de la MCM App» = id de este evento). Candado en la lista para los restringidos y pista en Notificaciones si «Abrir un evento» apunta a uno restringido sin audiencia `event-<id>`. Plan: `mcmapp/docs/planes/PLAN_EVENTOS_RESTRINGIDOS.md` |
| Notificaciones | `/notificaciones` | `/notifications`, `/scheduledNotifications`, `/pushTokens` | Composer con audiencia de 4 ejes (todos/perfil/delegación/evento) + programadas (editables mientras estén pendientes: `PUT api/notifications/schedule?id=`; la audiencia se evalúa al enviar, no al programar) + pestaña **Silenciosas** (escribe en `/notifications` sin push; edita/desactiva/borra registros, vía `api/notifications/silent.ts`) |
| Encuestas | `/encuestas` | `/surveys`, `/surveyReports` | Encuestas/evaluaciones (contrato en mcmapp). Soporta todo el contrato: `ratings`, `maxSelect`, `section` y rutas `showIf` (editor, vista previa, análisis y export), y escalas como **slider** (`display: 'slider'`, `unit`, `step`; atajo «Pregunta de edad» 12–60). Si la encuesta tiene **edad** (`isAgeQuestion`, `src/lib/ageBands.ts`), Análisis enseña chips de franja de edad (12–15, 16–17, 18–20, 21–25, 26–35, 36+ o rango a mano), la tarjeta «Por edades» (histograma clicable + tabla de puntuaciones por franja, ordenable por diferencia) y el Informe puede filtrarse por franja (`SegmentFilter.range`). Pestaña **Informe**: PDF, imágenes para WhatsApp y **enlaces públicos** `/informe/<slug>` (página sin login que lee `surveyReports/<slug>/data`, una foto ya agregada). Ver `docs/INFORMES.md`. **Evaluación de evento**: Publicación → «Dónde se muestra en la app» escribe `data.showIn` (`home`: `subscribed`/`all`/`off`, `event`: bool). Si el evento tiene preguntas propias en la app (espejo `src/lib/eventEvaluationDefaults.ts`), el editor **no guarda `questions`** cuando coinciden con ese espejo, y avisa con «Usar las de la app» si en Firebase hay otras: un espejo viejo guardado en Firebase pisó las preguntas nuevas del Congreso M+C (1-dic-2026). **Si la app cambia esas preguntas, regenera el espejo** desde `mcm-app/firebase-seed/eventos/<evento>-evaluacion.json` |
| Usuarios | `/usuarios` | `/users` (por `api/users.ts`) | Solo escribe `users/{uid}/isAdmin`. Por servidor y con **login de Google de una cuenta `isAdmin`**: devuelve una lista cerrada de campos (`api/_lib/usuarios.ts`), nunca `contigo/**`. Necesita `FIREBASE_DB_SECRET` en Vercel; sin él contesta 501 y la sección lee la base directamente, que solo funciona mientras las reglas de Firebase no estén puestas |
| Perfiles | `/perfiles` | `/profileConfig` | Perfiles, delegaciones, overrides, flags globales, modo revisión. `delegationList` **se deriva** de `delegations` al guardar (la app la ignora y hace lo mismo): no se edita a mano |

## Contratos con la app (fuente de verdad: repo `mcmapp`)

| Tema | Documento |
| ---- | --------- |
| Notificaciones (payload, rutas, topics, `/pushTokens`) | `mcmapp/docs/contratos/NOTIFICACIONES_CONTRATO.md` |
| Sistema de perfiles (`/profileConfig`) | `mcmapp/docs/contratos/PANEL_PERFILES.md` |
| Encuestas | `mcmapp/docs/contratos/ENCUESTAS_CONTRATO.md` |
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

- Suscripción en tiempo real **nodo a nodo** (`MANAGED_NODES`: los 7 de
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
  - Encuestas y Usuarios no pasan por aquí: escriben granular por su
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
