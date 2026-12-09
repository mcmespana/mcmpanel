import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Send, Bell, Users, Target, Smartphone, Clock,
  CheckCircle, Trash2, BarChart3, AlertTriangle,
  Monitor, Apple, Loader2, RefreshCw, Megaphone,
  CalendarClock, XCircle, Ban, Plus, X, MousePointerClick,
  ChevronDown, Settings2, BellOff, Pencil, Lock,
} from 'lucide-react';
import { isRestrictedAccess } from '@/lib/eventAccess';
import { ImageUploadCropper } from '@/components/ui/ImageUploadCropper';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectLabel,
  SelectSeparator, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { useSearchParams } from 'react-router-dom';
import { useToast } from '@/hooks/use-toast';
import { getDB } from '@/lib/firebase';
import { onValue, ref } from 'firebase/database';
import { onRulesError } from '@/lib/firebaseRules';
import {
  sendNotification,
  scheduleNotification,
  updateScheduledNotification,
  cancelScheduledNotification,
  getStats,
  type SendNotificationRequest,
  type NotificationRecord,
  type NotificationStats,
  type ScheduledNotification,
  type ActionButton,
} from '@/lib/notificationService';
import {
  type AudienceFilter,
  type AudienceMatch,
  type SegmentTokenRecord,
  audienceHasAxis,
  normalizeAudience,
  tokenMatchesAudience,
  summarizeAudience,
} from '@/lib/audience';
import type { ProfileType, DelegationListItem } from '@/types/profileConfig';
import { brand } from '@/lib/brandTokens';
import {
  APP_LINK_NOTICE, CATEGORIES, DETAIL, MAX_BODY, MAX_BODY_LONG, MAX_TITLE, PLAYLIST_BUTTON_TEXT, ROUTE_GROUPS,
  appLinkToRoute, isValidInternalRoute, playlistCodeOf, playlistRouteFromInput,
} from '@/lib/notificationOptions';
import { SilentNotificationsTab } from '@/components/sections/notifications/SilentNotificationsTab';

const CUSTOM_ROUTE = '__custom';
// Deep link a un evento del registry de la app: el payload lleva `data.eventId`
// y la app abre el hub del evento (ver notificationEventRoute.ts en mcmapp).
const EVENT_ROUTE = '__event';
// Atajo: abrir una playlist por su código (/playlist?p=XXXX).
const PLAYLIST_ROUTE = '__playlist';

function channelIdFor(category: string): string {
  return category === 'general' ? 'default' : category;
}

const PRIORITIES = [
  { id: 'default', label: 'Por defecto' },
  { id: 'normal', label: 'Normal' },
  { id: 'high', label: 'Alta' },
];

// ─── Segmentación de destinatarios ─────────────────────────────────────────--
// Los perfiles se filtran por token.profileType (no por topic). Las delegaciones
// se pueblan en vivo desde /profileConfig/data/delegationList y filtran por
// token.delegationId. Los eventos filtran por el topic opt-in "event-<id>".

const PROFILE_OPTIONS: { id: ProfileType; label: string }[] = [
  { id: 'familia', label: 'Familias' },
  { id: 'monitor', label: 'Monitores' },
  { id: 'miembro', label: 'Miembros' },
];

// Eventos a los que el usuario puede suscribirse (topic "event-<id>", donde
// <id> es el slug del evento en la app). La lista del desplegable se DESCUBRE
// automáticamente de los topics "event-*" presentes en /pushTokens, así que
// cualquier evento nuevo aparece solo en cuanto alguien se suscribe. Estas
// etiquetas solo dan un nombre bonito; un id sin etiqueta se muestra tal cual.
// KNOWN_EVENT_IDS garantiza que estos se vean aunque aún no tengan suscriptores.
// Además se permite teclear un id manual para casos puntuales.
// OJO: la clave es el id del REGISTRY de la app (constants/events.ts), no el
// nombre del tab. Para la Visita del Papa el id es "visitapapa26" (el tab se
// llama "visitapapa", pero el topic de suscripción es "event-visitapapa26").
const EVENT_LABELS: Record<string, string> = {
  jubileo: 'Jubileo 2025',
  visitapapa26: 'Visita del Papa 2026',
};
const KNOWN_EVENT_IDS = Object.keys(EVENT_LABELS);
const EVENT_TOPIC_PREFIX = 'event-';
const EVENT_NONE = '__none';
const EVENT_CUSTOM = '__custom';

function eventLabelFor(id: string): string {
  return EVENT_LABELS[id] ?? id;
}

// Mirrors MAX_ACTION_BUTTONS in the app (utils/notificationRoutes.ts).
const MAX_ACTION_BUTTONS = 3;
// The chip in the notification card truncates around here; keep it short.
const MAX_BUTTON_TEXT = 20;

// Preset routes of the dropdown (the full validation is isValidInternalRoute).
const INTERNAL_ROUTE_IDS = new Set(
  ROUTE_GROUPS.flatMap((group) => group.routes.map((route) => route.id)),
);

// One row of the action-button repeater in the form. `appLink` and
// `playlistOpen` are UI-only (never sent).
interface ActionButtonForm {
  text: string;
  url: string;
  isInternal: boolean;
  appLink?: boolean;
  playlistOpen?: boolean;
}

const emptyActionButton: ActionButtonForm = { text: '', url: '', isInternal: false };

interface FormState {
  title: string;
  body: string;
  // Extended description (in-app detail modal only). Sent only when the
  // "Añadir descripción detallada" toggle is on and the textarea is non-empty.
  bodyLong: string;
  bodyLongEnabled: boolean;
  category: string;
  priority: 'default' | 'normal' | 'high';
  icon: string;
  imageUrl: string;
  routeChoice: string;   // dropdown: DETAIL, a preset route id, CUSTOM_ROUTE or EVENT_ROUTE
  customRoute: string;   // free-text deep link when routeChoice === CUSTOM_ROUTE
  routeEventId: string;  // event id (data.eventId) when routeChoice === EVENT_ROUTE
  playlistInput: string; // code or link when routeChoice === PLAYLIST_ROUTE
  // Route that a loaded record carried together with eventId (the app ignores it).
  ignoredRoute: string;
  customAppLink: boolean; // the custom route came from a pasted app link
  // Up to MAX_ACTION_BUTTONS in-app action buttons (canonical `actionButtons`).
  actionButtons: ActionButtonForm[];
  // ─── Audiencia (4 ejes combinables) ───
  // Cómo combinar los ejes entre sí: 'all' = AND (por defecto), 'any' = OR.
  audienceMatch: AudienceMatch;
  audTodos: boolean;          // eje "todos" (topic general)
  audPerfiles: ProfileType[]; // eje perfil
  audDelegaciones: string[];  // eje delegación (delegationId)
  audEventId: string;         // eje evento ('' = inactivo)
}

const emptyForm: FormState = {
  title: '',
  body: '',
  bodyLong: '',
  bodyLongEnabled: false,
  category: 'general',
  priority: 'default',
  icon: '',
  imageUrl: '',
  routeChoice: DETAIL,
  customRoute: '',
  routeEventId: '',
  playlistInput: '',
  ignoredRoute: '',
  customAppLink: false,
  actionButtons: [],
  // Por defecto: a todos los onboarded (topic general), combinando con AND.
  audienceMatch: 'all',
  audTodos: true,
  audPerfiles: [],
  audDelegaciones: [],
  audEventId: '',
};

// Resolves the internalRoute sent in the Expo payload (data.internalRoute).
// DETAIL → undefined: with no internalRoute the app opens THIS notification
// expanded in its detail view (it matches data.id against /notifications/<id>).
function resolveRoute(form: FormState): string | undefined {
  if (form.routeChoice === DETAIL) return undefined;
  if (form.routeChoice === EVENT_ROUTE) return undefined; // usa data.eventId
  if (form.routeChoice === CUSTOM_ROUTE) return form.customRoute.trim() || undefined;
  if (form.routeChoice === PLAYLIST_ROUTE) return playlistRouteFromInput(form.playlistInput) ?? undefined;
  return form.routeChoice;
}

// Deep link a un evento: devuelve el id (data.eventId) solo cuando el usuario
// eligió "Abrir un evento" y seleccionó uno.
function resolveEventId(form: FormState): string | undefined {
  if (form.routeChoice !== EVENT_ROUTE) return undefined;
  return form.routeEventId.trim() || undefined;
}

// Human-readable description of what happens when the user taps the push.
function describeTapAction(form: FormState): string {
  const eventId = resolveEventId(form);
  if (eventId) return `Abre el evento «${eventId}»`;
  const route = resolveRoute(form);
  if (!route) return 'Abre la notificación en grande';
  return route;
}

// Builds the canonical AudienceFilter from the form's individual axis fields.
function resolveAudience(form: FormState): AudienceFilter {
  return {
    match: form.audienceMatch,
    todos: form.audTodos,
    perfiles: form.audPerfiles,
    delegaciones: form.audDelegaciones,
    eventId: form.audEventId.trim() || null,
  };
}

// Rows with no url are ignored. Returns the cleaned list (capped to the max) to
// send as `data.actionButtons`. Firebase RTDB rejects `undefined`, so every
// field is always a concrete value.
function resolveActionButtons(form: FormState): ActionButton[] {
  return form.actionButtons
    .filter((btn) => btn.url.trim())
    .slice(0, MAX_ACTION_BUTTONS)
    .map((btn) => ({
      text: btn.text.trim() || 'Ver',
      url: btn.url.trim(),
      isInternal: btn.isInternal,
    }));
}

// Returns the extended description to send, or undefined when it adds nothing
// (toggle off, empty, or identical to `body` — the app falls back to `body`).
function resolveBodyLong(form: FormState): string | undefined {
  if (!form.bodyLongEnabled) return undefined;
  const long = form.bodyLong.trim();
  if (!long || long === form.body.trim()) return undefined;
  return long;
}

// Validates a single non-empty button row. Returns an error message or null.
function validateActionButton(btn: ActionButtonForm, index: number): string | null {
  const text = btn.text.trim();
  const url = btn.url.trim();
  if (!text && !url) return null; // empty row, ignored on send
  const label = `Botón ${index + 1}`;
  if (!text) return `${label}: falta el texto.`;
  if (!url) return `${label}: falta la URL o ruta.`;
  if (btn.isInternal) {
    if (!isValidInternalRoute(url)) {
      return `${label}: "${url}" no es una ruta interna válida. Elige una de la lista, una con parámetro (/playlist?p=1234, /coro?c=…, /cancion?f=….cho) o usa una URL externa.`;
    }
  } else if (!/^https:\/\//i.test(url)) {
    return `${label}: la URL externa debe empezar por https://`;
  }
  return null;
}

// <input type="datetime-local"> gives a value WITHOUT timezone (e.g.
// "2026-06-03T18:30"), interpreted in the admin's local time. `new Date(value)`
// parses it in local time, so .toISOString() yields the correct UTC instant.
function localInputToISO(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

// Builds a local "YYYY-MM-DDTHH:mm" string (what datetime-local expects).
// toISOString would shift to UTC, so format the local parts by hand.
function toLocalInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Default suggested value for the picker: now + 1 hour, on the minute.
function defaultScheduleValue(): string {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setSeconds(0, 0);
  return toLocalInputValue(d);
}

// Earliest selectable value: right now (so a send 5 minutes out is allowed).
function minScheduleValue(): string {
  return toLocalInputValue(new Date());
}

// Loads a scheduled record back into the composer form so it can be edited.
// Firebase drops empty arrays, so every list is read defensively. A record with
// no audience means "no filter" (all devices): keep every axis off instead of
// falling back to the composer default (axis "todos"), which would change who
// receives it.
function scheduledToForm(item: ScheduledNotification): FormState {
  const aud = normalizeAudience(item.audience);
  const buttons = Array.isArray(item.actionButtons)
    ? item.actionButtons
    : item.actionButton
      ? [item.actionButton]
      : [];

  let routeChoice = DETAIL;
  let customRoute = '';
  let routeEventId = '';
  let playlistInput = '';
  let ignoredRoute = '';
  if (item.eventId) {
    routeChoice = EVENT_ROUTE;
    routeEventId = item.eventId;
    ignoredRoute = item.internalRoute ?? '';
  } else if (item.internalRoute) {
    if (playlistCodeOf(item.internalRoute)) {
      routeChoice = PLAYLIST_ROUTE;
      playlistInput = playlistCodeOf(item.internalRoute)!;
    } else if (INTERNAL_ROUTE_IDS.has(item.internalRoute)) {
      routeChoice = item.internalRoute;
    } else {
      routeChoice = CUSTOM_ROUTE;
      customRoute = item.internalRoute;
    }
  }

  const bodyLong = item.bodyLong ?? '';
  return {
    title: item.title ?? '',
    body: item.body ?? '',
    bodyLong,
    bodyLongEnabled: !!bodyLong,
    category: item.category || 'general',
    priority: item.priority || 'default',
    icon: item.icon ?? '',
    imageUrl: item.imageUrl ?? '',
    routeChoice,
    customRoute,
    routeEventId,
    playlistInput,
    ignoredRoute,
    customAppLink: false,
    actionButtons: buttons
      .slice(0, MAX_ACTION_BUTTONS)
      .map((b) => ({ text: b.text ?? '', url: b.url ?? '', isInternal: !!b.isInternal })),
    audienceMatch: aud?.match ?? 'all',
    audTodos: aud?.todos ?? false,
    audPerfiles: aud?.perfiles ?? [],
    audDelegaciones: aud?.delegaciones ?? [],
    audEventId: aud?.eventId ?? '',
  };
}

const SCHEDULE_STATUS: Record<ScheduledNotification['status'], { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  scheduled: { label: 'Programada', variant: 'secondary' },
  processing: { label: 'Enviando', variant: 'default' },
  sent: { label: 'Enviada', variant: 'default' },
  cancelled: { label: 'Cancelada', variant: 'outline' },
  failed: { label: 'Fallida', variant: 'destructive' },
};

export function NotificationsSection() {
  const [form, setForm] = useState<FormState>({ ...emptyForm });
  const [sending, setSending] = useState(false);
  const [stats, setStats] = useState<NotificationStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [history, setHistory] = useState<NotificationRecord[]>([]);
  // Collapsed by default: icono + prioridad rara vez hace falta tocarlos.
  const [advancedOpen, setAdvancedOpen] = useState(false);
  // Scheduling
  const [scheduleMode, setScheduleMode] = useState(false);
  const [scheduledFor, setScheduledFor] = useState('');
  const [scheduled, setScheduled] = useState<ScheduledNotification[]>([]);
  // Id of the scheduled notification being edited in the composer (null = new).
  const [editingId, setEditingId] = useState<string | null>(null);
  // Legacy records filter by flat `topics` (no `audience`); the form can't show
  // them, so they are carried over untouched while editing.
  const [editingTopics, setEditingTopics] = useState<string[]>([]);
  // Segmentation: live snapshot of /pushTokens (for the recipient preview count)
  // and the delegation list (from /profileConfig) that populates the multiselect.
  const [tokens, setTokens] = useState<SegmentTokenRecord[]>([]);
  const [delegations, setDelegations] = useState<DelegationListItem[]>([]);
  // Eventos declarados en /activities (+ legacy /jubileo), para que el selector
  // de evento los muestre aunque aún no tengan ningún suscriptor en /pushTokens.
  const [activityEvents, setActivityEvents] = useState<
    { id: string; title: string | null; restricted?: boolean }[]
  >([]);
  const { toast } = useToast();

  // Active tab is mirrored in the URL (?tab=compose) so the home dashboard can
  // deep-link straight to composing, scheduled or history.
  const [searchParams, setSearchParams] = useSearchParams();
  const TABS = ['dashboard', 'compose', 'scheduled', 'silent', 'history'] as const;
  const tabParam = searchParams.get('tab');
  const activeTab = (TABS as readonly string[]).includes(tabParam ?? '') ? tabParam! : 'compose';
  const handleTabChange = (value: string) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('tab', value);
        return next;
      },
      { replace: true },
    );
  };

  // Load notification history from Firebase
  useEffect(() => {
    const db = getDB();
    const notifRef = ref(db, '/notifications');
    const unsub = onValue(notifRef, (snap) => {
      const val = snap.val();
      if (val && typeof val === 'object') {
        const records = Object.values(val) as NotificationRecord[];
        records.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setHistory(records);
      } else {
        setHistory([]);
      }
    }, onRulesError('/notifications', 'Notificaciones'));
    return () => unsub();
  }, []);

  // Load the scheduled-notifications queue (real-time)
  useEffect(() => {
    const db = getDB();
    const schedRef = ref(db, '/scheduledNotifications');
    const unsub = onValue(schedRef, (snap) => {
      const val = snap.val();
      if (val && typeof val === 'object') {
        const records = Object.values(val) as ScheduledNotification[];
        records.sort((a, b) => new Date(a.scheduledFor).getTime() - new Date(b.scheduledFor).getTime());
        setScheduled(records);
      } else {
        setScheduled([]);
      }
    }, onRulesError('/scheduledNotifications', 'Notificaciones · programadas'));
    return () => unsub();
  }, []);

  // Live snapshot of all push tokens, for the recipient preview count.
  useEffect(() => {
    const db = getDB();
    const tokensRef = ref(db, '/pushTokens');
    const unsub = onValue(tokensRef, (snap) => {
      const val = snap.val();
      if (val && typeof val === 'object') {
        setTokens(Object.values(val) as SegmentTokenRecord[]);
      } else {
        setTokens([]);
      }
    }, onRulesError('/pushTokens', 'Notificaciones · destinatarios'));
    return () => unsub();
  }, []);

  // Eventos declarados en /activities (id = clave del nodo, que coincide con el
  // id del registry de la app y por tanto con el topic "event-<id>"). Se excluye
  // "_meta" (config global). La etiqueta sale de <id>/_meta.title si existe. Se
  // añade el legacy "jubileo" (nodo /jubileo en la raíz) para que también salga.
  useEffect(() => {
    const db = getDB();
    const actRef = ref(db, '/activities');
    const unsub = onValue(actRef, (snap) => {
      const val = snap.val();
      const events: { id: string; title: string | null; restricted?: boolean }[] = [];
      if (val && typeof val === 'object') {
        for (const [id, node] of Object.entries(val)) {
          if (id === '_meta') continue;
          const meta =
            node && typeof node === 'object'
              ? (node as { _meta?: { title?: unknown; access?: unknown } })._meta
              : undefined;
          const title = meta?.title;
          events.push({
            id,
            title: typeof title === 'string' && title.trim() ? title : null,
            // Evento solo para inscritos (`_meta.access`, PLAN_EVENTOS_RESTRINGIDOS).
            restricted: isRestrictedAccess(meta?.access),
          });
        }
      }
      // El Jubileo vive fuera de /activities (nodo /jubileo). Lo incluimos aquí
      // para no perderlo; si ya está no se duplica (dedup en eventOptions).
      if (!events.some((e) => e.id === 'jubileo')) {
        events.push({ id: 'jubileo', title: null });
      }
      setActivityEvents(events);
    }, onRulesError('/activities', 'Notificaciones · eventos'));
    return () => unsub();
  }, []);

  // Delegation list that feeds the multiselect (id + label), from profileConfig.
  useEffect(() => {
    const db = getDB();
    const delRef = ref(db, '/profileConfig/data/delegationList');
    const unsub = onValue(delRef, (snap) => {
      const val = snap.val();
      setDelegations(Array.isArray(val) ? (val as DelegationListItem[]) : []);
    }, onRulesError('/profileConfig/data/delegationList', 'Notificaciones · delegaciones'));
    return () => unsub();
  }, []);

  // Load stats from Firebase directly
  const loadStats = useCallback(async () => {
    try {
      setStatsLoading(true);
      const db = getDB();
      const data = await getStats(db);
      setStats(data);
    } catch {
      setStats(null);
    } finally {
      setStatsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const updateForm = (field: keyof FormState, value: string | boolean) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const addActionButton = () => {
    setForm((prev) =>
      prev.actionButtons.length >= MAX_ACTION_BUTTONS
        ? prev
        : { ...prev, actionButtons: [...prev.actionButtons, { ...emptyActionButton }] },
    );
  };

  const removeActionButton = (index: number) => {
    setForm((prev) => ({
      ...prev,
      actionButtons: prev.actionButtons.filter((_, i) => i !== index),
    }));
  };

  const updateActionButton = (
    index: number,
    field: keyof ActionButtonForm,
    value: string | boolean,
  ) => {
    setForm((prev) => ({
      ...prev,
      actionButtons: prev.actionButtons.map((btn, i) => {
        if (i !== index) return btn;
        if (field === 'url' && typeof value === 'string') {
          // Un enlace de la propia app pegado como URL → ruta interna.
          const route = appLinkToRoute(value);
          if (route) return { ...btn, url: route, isInternal: true, appLink: true };
          return { ...btn, url: value, appLink: false };
        }
        return { ...btn, [field]: value };
      }),
    }));
  };

  // Atajo «Abrir una playlist» de un botón: rellena /playlist?p=XXXX.
  const setButtonPlaylist = (index: number, input: string) => {
    const route = playlistRouteFromInput(input);
    setForm((prev) => ({
      ...prev,
      actionButtons: prev.actionButtons.map((btn, i) =>
        i !== index
          ? btn
          : route
            ? { ...btn, url: route, isInternal: true, appLink: false, text: btn.text.trim() || PLAYLIST_BUTTON_TEXT }
            : btn,
      ),
    }));
  };

  // Ruta personalizada: un enlace de la app pegado se convierte en ruta interna.
  const setCustomRoute = (value: string) => {
    const route = appLinkToRoute(value);
    setForm((prev) => ({ ...prev, customRoute: route ?? value, customAppLink: !!route }));
  };

  // ─── Audiencia derivada + preview de recuento (en vivo) ───────────────────
  const audience = useMemo(() => resolveAudience(form), [form]);
  const segmented = audienceHasAxis(audience);

  // Map id→label de delegaciones, para el resumen legible.
  const delegationLabel = useCallback(
    (id: string) => delegations.find((d) => d.id === id)?.label ?? id,
    [delegations],
  );

  // Etiquetas de evento provenientes de /activities/<id>/_meta.title, para dar
  // nombre bonito a los eventos declarados en el panel sin suscriptores todavía.
  const activityLabels = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of activityEvents) if (e.title) map.set(e.id, e.title);
    return map;
  }, [activityEvents]);

  // Resuelve la etiqueta de un evento: título de /activities > EVENT_LABELS > id.
  const resolveEventLabel = useCallback(
    (id: string) => activityLabels.get(id) ?? eventLabelFor(id),
    [activityLabels],
  );

  const eventLabel = useCallback(
    (id: string) => resolveEventLabel(id),
    [resolveEventLabel],
  );

  // Descubre los eventos (topic "event-<id>") presentes en /pushTokens y cuenta
  // suscriptores por evento. Une los descubiertos con KNOWN_EVENT_IDS y con los
  // ids de /activities (+ jubileo) para que se vean aunque tengan 0 suscriptores,
  // y los ordena por nº de suscriptores.
  const eventOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const id of KNOWN_EVENT_IDS) counts.set(id, 0);
    for (const e of activityEvents) if (!counts.has(e.id)) counts.set(e.id, 0);
    for (const t of tokens) {
      const topics = Array.isArray(t?.topics) ? t.topics : [];
      for (const top of topics) {
        if (typeof top === 'string' && top.startsWith(EVENT_TOPIC_PREFIX)) {
          const id = top.slice(EVENT_TOPIC_PREFIX.length);
          if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
        }
      }
    }
    return [...counts.entries()]
      .map(([id, count]) => ({ id, label: resolveEventLabel(id), count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [tokens, activityEvents, resolveEventLabel]);

  // Recalcula a partir del snapshot de /pushTokens cada vez que cambia el filtro.
  const recipients = useMemo(() => {
    const onlyValid = tokens.filter(
      (t) => typeof t?.token === 'string' && t.token.startsWith('ExponentPushToken['),
    );
    const matched = onlyValid.filter((t) => tokenMatchesAudience(t, audience));
    const nullProfile = matched.filter((t) => !t.profileType).length;
    return { total: onlyValid.length, count: matched.length, nullProfile };
  }, [tokens, audience]);

  const audienceSummary = useMemo(
    () => summarizeAudience(segmented ? audience : null, { delegationLabel, eventLabel }),
    [audience, segmented, delegationLabel, eventLabel],
  );

  const togglePerfil = (perfil: ProfileType) => {
    setForm((prev) => ({
      ...prev,
      audPerfiles: prev.audPerfiles.includes(perfil)
        ? prev.audPerfiles.filter((p) => p !== perfil)
        : [...prev.audPerfiles, perfil],
    }));
  };

  const toggleDelegacion = (id: string) => {
    setForm((prev) => ({
      ...prev,
      audDelegaciones: prev.audDelegaciones.includes(id)
        ? prev.audDelegaciones.filter((d) => d !== id)
        : [...prev.audDelegaciones, id],
    }));
  };

  // Estado del selector de evento: id real (descubierto/conocido), "ninguno", o
  // "personalizado" (id tecleado a mano que aún no aparece en la lista).
  const eventSelectValue = form.audEventId
    ? eventOptions.some((e) => e.id === form.audEventId)
      ? form.audEventId
      : EVENT_CUSTOM
    : EVENT_NONE;
  const [eventCustomMode, setEventCustomMode] = useState(false);

  const handleSend = async () => {
    if (!form.title.trim()) {
      toast({ title: 'Campo requerido', description: 'El título es obligatorio', variant: 'destructive' });
      return;
    }
    if (!form.body.trim()) {
      toast({ title: 'Campo requerido', description: 'El cuerpo del mensaje es obligatorio', variant: 'destructive' });
      return;
    }

    if (form.routeChoice === PLAYLIST_ROUTE && !playlistRouteFromInput(form.playlistInput)) {
      toast({ title: 'Playlist', description: 'Pon el código de 4 dígitos de la playlist (o pega su enlace).', variant: 'destructive' });
      return;
    }

    // Validate every non-empty action-button row before building the payload.
    for (let i = 0; i < form.actionButtons.length; i++) {
      const error = validateActionButton(form.actionButtons[i], i);
      if (error) {
        toast({ title: 'Botón inválido', description: error, variant: 'destructive' });
        return;
      }
    }

    const actionButtons = resolveActionButtons(form);
    const payload: SendNotificationRequest = {
      title: form.title.trim(),
      body: form.body.trim(),
      bodyLong: resolveBodyLong(form),
      category: form.category,
      priority: form.priority,
      icon: form.icon || undefined,
      imageUrl: form.imageUrl || undefined,
      internalRoute: resolveRoute(form),
      eventId: resolveEventId(form),
      actionButtons: actionButtons.length ? actionButtons : undefined,
      audience: segmented ? audience : undefined,
      topics: editingId && !segmented && editingTopics.length ? editingTopics : undefined,
    };

    // ─── Scheduled send ───────────────────────────────────────────────
    if (scheduleMode) {
      const iso = localInputToISO(scheduledFor);
      if (!iso) {
        toast({ title: 'Fecha inválida', description: 'Selecciona una fecha y hora válidas', variant: 'destructive' });
        return;
      }
      if (new Date(iso).getTime() < Date.now() + 30_000) {
        toast({ title: 'Fecha en el pasado', description: 'Programa la notificación al menos un minuto en el futuro', variant: 'destructive' });
        return;
      }

      setSending(true);
      try {
        const result = editingId
          ? await updateScheduledNotification(editingId, { ...payload, scheduledFor: iso })
          : await scheduleNotification({ ...payload, scheduledFor: iso });
        const when = new Date(result.scheduledFor).toLocaleString('es-ES', {
          day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
        });
        toast({
          title: editingId ? 'Programación actualizada' : 'Notificación programada',
          description: `Se enviará el ${when}.`,
        });
        const wasEditing = !!editingId;
        resetComposer();
        if (wasEditing) handleTabChange('scheduled');
      } catch (error) {
        toast({
          title: editingId ? 'Error al guardar los cambios' : 'Error al programar',
          description: error instanceof Error ? error.message : 'Error desconocido',
          variant: 'destructive',
        });
      } finally {
        setSending(false);
      }
      return;
    }

    // ─── Immediate send ───────────────────────────────────────────────
    setSending(true);
    try {
      const result = await sendNotification(payload);

      toast({
        title: 'Notificación enviada',
        description: `Enviada a ${result.sentCount}/${result.totalTokens} dispositivos${
          result.invalidTokensCleaned > 0 ? `. ${result.invalidTokensCleaned} tokens inválidos eliminados.` : ''
        }`,
      });

      setForm({ ...emptyForm });
      loadStats();
    } catch (error) {
      toast({
        title: 'Error al enviar',
        description: error instanceof Error ? error.message : 'Error desconocido',
        variant: 'destructive',
      });
    } finally {
      setSending(false);
    }
  };

  // Back to a blank composer (also leaves edit mode).
  const resetComposer = () => {
    setForm({ ...emptyForm });
    setScheduleMode(false);
    setScheduledFor('');
    setEditingId(null);
    setEditingTopics([]);
  };

  const handleEditScheduled = (item: ScheduledNotification) => {
    setForm(scheduledToForm(item));
    setEditingTopics(Array.isArray(item.topics) ? item.topics : []);
    setEditingId(item.id);
    setScheduleMode(true);
    setScheduledFor(toLocalInputValue(new Date(item.scheduledFor)));
    setEventCustomMode(false);
    handleTabChange('compose');
  };

  const handleCancelScheduled = async (id: string) => {
    try {
      await cancelScheduledNotification(id);
      toast({ title: 'Programación cancelada', description: 'La notificación no se enviará.' });
    } catch (error) {
      toast({
        title: 'No se pudo cancelar',
        description: error instanceof Error ? error.message : 'Error desconocido',
        variant: 'destructive',
      });
    }
  };

  const pendingCount = scheduled.filter((s) => s.status === 'scheduled').length;

  return (
    <div className="p-4 sm:p-6 space-y-4 sm:space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold bg-gradient-primary bg-clip-text text-transparent truncate">
            Centro de Notificaciones
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5 truncate">
            Envía notificaciones push a los usuarios de la aplicación MCM
          </p>
        </div>
        <div className="flex items-center space-x-2 text-sm text-muted-foreground flex-shrink-0">
          <Bell className="w-4 h-4 text-primary" />
          <span>Expo Push API</span>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-6">
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-5">
          <TabsTrigger value="dashboard" className="h-9 whitespace-normal text-xs sm:text-sm">
            Dashboard
          </TabsTrigger>
          <TabsTrigger value="compose" className="h-9 whitespace-normal text-xs sm:text-sm">
            <span className="sm:hidden">Crear</span>
            <span className="hidden sm:inline">Crear Notificación</span>
          </TabsTrigger>
          <TabsTrigger value="scheduled" className="relative h-9 whitespace-normal text-xs sm:text-sm">
            Programadas
            {pendingCount > 0 && (
              <span className="ml-1.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-semibold">
                {pendingCount}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="silent" className="h-9 whitespace-normal text-xs sm:text-sm">
            Silenciosas
          </TabsTrigger>
          <TabsTrigger value="history" className="h-9 whitespace-normal text-xs sm:text-sm">
            Historial
          </TabsTrigger>
        </TabsList>

        {/* ─── Dashboard Tab ───────────────────────────────────────────── */}
        <TabsContent value="dashboard" className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Estadísticas</h2>
            <Button variant="outline" size="sm" onClick={loadStats} disabled={statsLoading}>
              <RefreshCw className={`w-4 h-4 mr-2 ${statsLoading ? 'animate-spin' : ''}`} />
              Actualizar
            </Button>
          </div>

          {statsLoading && !stats ? (
            <div className="flex items-center justify-center py-12 text-muted-foreground">
              <Loader2 className="w-6 h-6 animate-spin mr-2" />
              Cargando estadísticas...
            </div>
          ) : stats ? (
            <>
              {/* Device stats */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <Card className="bg-card/50 backdrop-blur-sm border-border/50">
                  <CardContent className="p-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm text-muted-foreground">Total dispositivos</p>
                        <p className="text-2xl font-bold text-primary">{stats.devices.total}</p>
                      </div>
                      <Smartphone className="w-8 h-8 text-primary/50" />
                    </div>
                  </CardContent>
                </Card>

                <Card className="bg-card/50 backdrop-blur-sm border-border/50">
                  <CardContent className="p-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm text-muted-foreground">Activos 24h</p>
                        <p className="text-2xl font-bold text-green-500">{stats.devices.active24h}</p>
                      </div>
                      <Users className="w-8 h-8 text-green-500/50" />
                    </div>
                  </CardContent>
                </Card>

                <Card className="bg-card/50 backdrop-blur-sm border-border/50">
                  <CardContent className="p-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm text-muted-foreground">Activos 7 días</p>
                        <p className="text-2xl font-bold text-accent">{stats.devices.active7d}</p>
                      </div>
                      <Target className="w-8 h-8 text-accent/50" />
                    </div>
                  </CardContent>
                </Card>

                <Card className="bg-card/50 backdrop-blur-sm border-border/50">
                  <CardContent className="p-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm text-muted-foreground">Notificaciones enviadas</p>
                        <p className="text-2xl font-bold text-blue-500">{stats.notifications.sent}</p>
                      </div>
                      <Send className="w-8 h-8 text-blue-500/50" />
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Platform breakdown */}
              <Card className="bg-card/50 backdrop-blur-sm border-border/50">
                <CardHeader>
                  <CardTitle className="flex items-center text-base">
                    <BarChart3 className="w-5 h-5 mr-2 text-primary" />
                    Desglose por plataforma
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="flex items-center space-x-3 p-3 bg-muted/20 rounded-lg">
                      <Apple className="w-6 h-6 text-gray-400" />
                      <div>
                        <p className="text-sm text-muted-foreground">iOS</p>
                        <p className="text-xl font-bold">{stats.devices.platforms.ios || 0}</p>
                      </div>
                    </div>
                    <div className="flex items-center space-x-3 p-3 bg-muted/20 rounded-lg">
                      <Smartphone className="w-6 h-6 text-green-500" />
                      <div>
                        <p className="text-sm text-muted-foreground">Android</p>
                        <p className="text-xl font-bold">{stats.devices.platforms.android || 0}</p>
                      </div>
                    </div>
                    <div className="flex items-center space-x-3 p-3 bg-muted/20 rounded-lg">
                      <Monitor className="w-6 h-6 text-blue-500" />
                      <div>
                        <p className="text-sm text-muted-foreground">Web</p>
                        <p className="text-xl font-bold">{stats.devices.platforms.web || 0}</p>
                      </div>
                    </div>
                    <div className="flex items-center space-x-3 p-3 bg-muted/20 rounded-lg">
                      <AlertTriangle className="w-6 h-6 text-yellow-500" />
                      <div>
                        <p className="text-sm text-muted-foreground">Desconocido</p>
                        <p className="text-xl font-bold">{stats.devices.platforms.unknown || 0}</p>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </>
          ) : (
            <Card className="bg-card/50 backdrop-blur-sm border-border/50">
              <CardContent className="p-8 text-center text-muted-foreground">
                <AlertTriangle className="w-8 h-8 mx-auto mb-3 text-yellow-500" />
                <p className="font-medium">No se pudieron cargar las estadísticas</p>
                <p className="text-sm mt-1">
                  Verifica la conexión con Firebase
                </p>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* ─── Compose Tab ─────────────────────────────────────────────── */}
        <TabsContent value="compose" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-6">
              <Card className="bg-card/50 backdrop-blur-sm border-border/50">
                <CardHeader>
                  <CardTitle className="flex items-center">
                    {editingId ? (
                      <Pencil className="w-5 h-5 mr-2 text-primary" />
                    ) : (
                      <Send className="w-5 h-5 mr-2 text-primary" />
                    )}
                    {editingId ? 'Editar notificación programada' : 'Componer Notificación'}
                  </CardTitle>
                  <CardDescription>
                    {editingId
                      ? 'Estás editando una programada pendiente. Guarda los cambios o descártalos para volver a crear una nueva.'
                      : 'Configura el contenido y opciones de tu notificación push'}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-5">
                  {/* Title */}
                  <div className="space-y-2">
                    <Label htmlFor="title">Título *</Label>
                    <Input
                      id="title"
                      placeholder="Ej: Nueva canción disponible"
                      value={form.title}
                      onChange={(e) => updateForm('title', e.target.value.slice(0, MAX_TITLE))}
                      className="bg-input border-border/50"
                      maxLength={MAX_TITLE}
                    />
                    <div className="text-xs text-muted-foreground text-right">
                      {form.title.length}/{MAX_TITLE}
                    </div>
                  </div>

                  {/* Body */}
                  <div className="space-y-2">
                    <Label htmlFor="body">Cuerpo del mensaje *</Label>
                    <Textarea
                      id="body"
                      placeholder="Escribe el contenido de tu notificación..."
                      value={form.body}
                      onChange={(e) => updateForm('body', e.target.value.slice(0, MAX_BODY))}
                      className="bg-input border-border/50 min-h-[100px]"
                      maxLength={MAX_BODY}
                    />
                    <div className="text-xs text-muted-foreground text-right">
                      {form.body.length}/{MAX_BODY}
                    </div>
                  </div>

                  {/* Extended description (bodyLong) */}
                  <div className="space-y-3 p-4 bg-muted/10 rounded-lg border border-border/30">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="bodylong-enabled" className="text-sm font-medium">
                        Añadir descripción detallada
                      </Label>
                      <Switch
                        id="bodylong-enabled"
                        checked={form.bodyLongEnabled}
                        onCheckedChange={(v) => updateForm('bodyLongEnabled', v)}
                      />
                    </div>
                    {form.bodyLongEnabled ? (
                      <div className="space-y-2">
                        <Textarea
                          id="bodyLong"
                          placeholder="Texto largo con detalles, horarios, etc. Respeta saltos de línea."
                          value={form.bodyLong}
                          onChange={(e) => updateForm('bodyLong', e.target.value.slice(0, MAX_BODY_LONG))}
                          className="bg-input border-border/50 min-h-[120px]"
                          maxLength={MAX_BODY_LONG}
                        />
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                          <span>Solo se ve al abrir la notificación en la app (texto plano).</span>
                          <span>{form.bodyLong.length}/{MAX_BODY_LONG}</span>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Si lo dejas desactivado, al abrir la notificación se mostrará el cuerpo de arriba.
                      </p>
                    )}
                  </div>

                  {/* Category: drives the Android mute channel + the in-app chip */}
                  <div className="space-y-2">
                    <Label>Categoría</Label>
                    <Select value={form.category} onValueChange={(v) => updateForm('category', v)}>
                      <SelectTrigger className="bg-input border-border/50">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CATEGORIES.map((cat) => (
                          <SelectItem key={cat.id} value={cat.id}>{cat.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      En Android es el canal de sonido: cada persona puede silenciar «Cancionero»
                      sin silenciar «Urgente». Elige la que mejor describa el aviso.
                    </p>
                  </div>

                  {/* Image */}
                  <div className="space-y-2">
                    <Label>Imagen de notificación</Label>
                    <ImageUploadCropper
                      value={form.imageUrl}
                      onChange={(url) => updateForm('imageUrl', url)}
                      storagePath="notificaciones"
                      aspectRatio={2 / 1}
                      maxWidth={1024}
                      maxHeight={512}
                      quality={0.75}
                    />
                    <Input
                      id="imageUrl"
                      placeholder="O pega una URL directamente…"
                      value={form.imageUrl}
                      onChange={(e) => updateForm('imageUrl', e.target.value)}
                      className="bg-input border-border/50 text-xs"
                    />
                    <p className="text-xs text-muted-foreground">
                      Se ve en la notificación del sistema, en Android y en iOS.
                    </p>
                  </div>

                  {/* Advanced: icon + priority, rarely touched → collapsed by default */}
                  <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
                    <CollapsibleTrigger asChild>
                      <button
                        type="button"
                        className="flex w-full items-center justify-between rounded-md border border-border/30 bg-muted/10 px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground"
                      >
                        <span className="flex items-center gap-2">
                          <Settings2 className="w-4 h-4" />
                          Opciones avanzadas (icono, prioridad)
                        </span>
                        <ChevronDown className={cn('w-4 h-4 transition-transform', advancedOpen && 'rotate-180')} />
                      </button>
                    </CollapsibleTrigger>
                    <CollapsibleContent className="space-y-4 pt-3 px-1">
                      <div className="space-y-2">
                        <Label>Icono de notificación</Label>
                        <ImageUploadCropper
                          value={form.icon}
                          onChange={(url) => updateForm('icon', url)}
                          storagePath="notificaciones/iconos"
                          aspectRatio={1}
                          maxWidth={256}
                          maxHeight={256}
                          quality={0.9}
                        />
                        <Input
                          id="icon"
                          placeholder="O pega una URL directamente…"
                          value={form.icon}
                          onChange={(e) => updateForm('icon', e.target.value)}
                          className="bg-input border-border/50 text-xs"
                        />
                        <p className="text-xs text-muted-foreground">
                          Miniatura pequeña, solo dentro del centro de notificaciones de la app.
                          Casi nunca hace falta.
                        </p>
                      </div>

                      <div className="space-y-2">
                        <Label>Prioridad</Label>
                        <Select value={form.priority} onValueChange={(v) => updateForm('priority', v)}>
                          <SelectTrigger className="bg-input border-border/50">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {PRIORITIES.map((p) => (
                              <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <p className="text-xs text-muted-foreground">
                          Solo afecta a la velocidad de entrega. El sonido y el aviso emergente
                          ya los decide la Categoría de arriba: deja «Por defecto» salvo que
                          sepas que quieres cambiarlo.
                        </p>
                      </div>
                    </CollapsibleContent>
                  </Collapsible>

                  {/* Internal route / tap action */}
                  <div className="space-y-2">
                    <Label>Al tocar la notificación</Label>
                    <Select value={form.routeChoice} onValueChange={(v) => updateForm('routeChoice', v)}>
                      <SelectTrigger className="bg-input border-border/50">
                        <SelectValue placeholder="Elige qué pasa al tocarla" />
                      </SelectTrigger>
                      <SelectContent>
                        {/* Recommended default: open this notification expanded */}
                        <SelectItem value={DETAIL}>🔔 Abrir la notificación en grande</SelectItem>
                        {ROUTE_GROUPS.map((group) => (
                          <SelectGroup key={group.label}>
                            <SelectSeparator />
                            <SelectLabel className="text-muted-foreground">{group.label}</SelectLabel>
                            {group.routes.map((route) => (
                              <SelectItem key={route.id} value={route.id}>
                                {route.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        ))}
                        <SelectSeparator />
                        <SelectGroup>
                          <SelectLabel className="text-muted-foreground">Avanzado</SelectLabel>
                          <SelectItem value={PLAYLIST_ROUTE}>🎵 Abrir una playlist…</SelectItem>
                          <SelectItem value={EVENT_ROUTE}>🎉 Abrir un evento…</SelectItem>
                          <SelectItem value={CUSTOM_ROUTE}>Ruta personalizada (deep link)…</SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    {form.routeChoice === EVENT_ROUTE && (
                      <Select
                        value={form.routeEventId || undefined}
                        onValueChange={(v) => updateForm('routeEventId', v)}
                      >
                        <SelectTrigger className="bg-input border-border/50">
                          <SelectValue placeholder="Elige el evento a abrir" />
                        </SelectTrigger>
                        <SelectContent>
                          {eventOptions.map((e) => (
                            <SelectItem key={e.id} value={e.id}>
                              {e.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                    {form.routeChoice === PLAYLIST_ROUTE && (
                      <PlaylistCodeInput
                        value={form.playlistInput}
                        onChange={(v) => updateForm('playlistInput', v)}
                      />
                    )}
                    {form.routeChoice === CUSTOM_ROUTE && (
                      <>
                        <Input
                          placeholder="Ej: /(tabs)/mas"
                          value={form.customRoute}
                          onChange={(e) => setCustomRoute(e.target.value)}
                          className="bg-input border-border/50 font-mono text-xs"
                        />
                        {form.customAppLink && <p className="text-xs text-primary">{APP_LINK_NOTICE}</p>}
                      </>
                    )}
                    {form.routeChoice === EVENT_ROUTE &&
                      form.routeEventId &&
                      activityEvents.some((e) => e.id === form.routeEventId && e.restricted) &&
                      form.audEventId.trim() !== form.routeEventId && (
                        <p className="flex gap-1.5 text-xs text-warning">
                          <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>
                            Solo podrán abrirlo los inscritos; quizá quieras mandarlo a los suscritos del
                            evento.
                          </span>
                        </p>
                      )}
                    {form.routeChoice === EVENT_ROUTE && form.ignoredRoute && (
                      <p className="text-xs text-warning">
                        ⚠️ Esta notificación traía también la ruta <span className="font-mono">{form.ignoredRoute}</span>.
                        En la app manda el evento (eventId) y la ruta se ignora al tocar; al guardar se quita.
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {form.routeChoice === DETAIL
                        ? 'Recomendado: al tocarla se abre esta misma notificación desplegada en el centro de notificaciones.'
                        : form.routeChoice === EVENT_ROUTE
                          ? 'Al tocarla, la app abre el hub del evento elegido. El evento debe estar registrado en la app (constants/events.ts); si no, se abre el centro de notificaciones. Si además hubiera una ruta interna, la app la ignora: manda el evento.'
                          : form.routeChoice === PLAYLIST_ROUTE
                            ? 'Al tocarla, la app importa esa playlist y abre «Tu selección» con las canciones.'
                          : '⚠️ = la pantalla depende del perfil del usuario. Para todos, usa Inicio, Calendario, Fotos o Más.'}
                    </p>
                  </div>

                  {/* Action buttons (dynamic list, up to MAX_ACTION_BUTTONS) */}
                  <div className="space-y-3 p-4 bg-muted/10 rounded-lg border border-border/30">
                    <div className="flex items-center justify-between">
                      <Label className="text-sm font-medium flex items-center">
                        <MousePointerClick className="w-4 h-4 mr-2" />
                        Botones de acción (opcional)
                      </Label>
                      <span className="text-xs text-muted-foreground">
                        {form.actionButtons.length}/{MAX_ACTION_BUTTONS}
                      </span>
                    </div>

                    {form.actionButtons.length === 0 && (
                      <p className="text-xs text-muted-foreground">
                        Sin botones: la notificación no muestra ninguna acción extra.
                      </p>
                    )}

                    {form.actionButtons.map((btn, index) => (
                      <div
                        key={index}
                        className="space-y-2 p-3 bg-background/40 rounded-md border border-border/30"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-muted-foreground">
                            Botón {index + 1}
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-destructive hover:text-destructive"
                            onClick={() => removeActionButton(index)}
                          >
                            <X className="w-3.5 h-3.5 mr-1" />
                            Eliminar
                          </Button>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          <Input
                            placeholder="Texto del botón"
                            value={btn.text}
                            maxLength={MAX_BUTTON_TEXT}
                            onChange={(e) =>
                              updateActionButton(index, 'text', e.target.value.slice(0, MAX_BUTTON_TEXT))
                            }
                            className="bg-input border-border/50"
                          />
                          <Input
                            placeholder={btn.isInternal ? '/(tabs)/fotos' : 'https://…'}
                            value={btn.url}
                            onChange={(e) => updateActionButton(index, 'url', e.target.value)}
                            className="bg-input border-border/50 font-mono text-xs"
                          />
                        </div>
                        {btn.appLink && <p className="text-xs text-primary">{APP_LINK_NOTICE}</p>}
                        <div className="flex flex-wrap items-center gap-2">
                          <Select
                            value=""
                            onValueChange={(v) => {
                              if (v === PLAYLIST_ROUTE) {
                                updateActionButton(index, 'playlistOpen', true);
                                return;
                              }
                              updateActionButton(index, 'playlistOpen', false);
                              updateActionButton(index, 'url', v);
                              updateActionButton(index, 'isInternal', true);
                            }}
                          >
                            <SelectTrigger className="h-8 w-auto min-w-[200px] bg-input border-border/50 text-xs">
                              <SelectValue placeholder="Atajo: elegir una pantalla…" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={PLAYLIST_ROUTE}>🎵 Abrir una playlist…</SelectItem>
                              {ROUTE_GROUPS.map((group) => (
                                <SelectGroup key={group.label}>
                                  <SelectSeparator />
                                  <SelectLabel className="text-muted-foreground">{group.label}</SelectLabel>
                                  {group.routes.map((route) => (
                                    <SelectItem key={route.id} value={route.id}>
                                      {route.label}
                                    </SelectItem>
                                  ))}
                                </SelectGroup>
                              ))}
                            </SelectContent>
                          </Select>
                          {(btn.playlistOpen || playlistCodeOf(btn.url)) && (
                            <div className="min-w-[220px] flex-1">
                              <PlaylistCodeInput
                                value={playlistCodeOf(btn.url) ?? ''}
                                onChange={(v) => setButtonPlaylist(index, v)}
                              />
                            </div>
                          )}
                        </div>
                        <div className="flex items-center justify-between">
                          <Label
                            htmlFor={`btn-internal-${index}`}
                            className="text-xs text-muted-foreground font-normal"
                          >
                            Ruta interna de la app (no un enlace web)
                          </Label>
                          <Switch
                            id={`btn-internal-${index}`}
                            checked={btn.isInternal}
                            onCheckedChange={(v) => updateActionButton(index, 'isInternal', v)}
                          />
                        </div>
                      </div>
                    ))}

                    {form.actionButtons.length < MAX_ACTION_BUTTONS && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full"
                        onClick={addActionButton}
                      >
                        <Plus className="w-4 h-4 mr-2" />
                        Añadir botón
                      </Button>
                    )}
                  </div>

                  {/* Recipient segmentation (4 combinable axes + AND/OR) */}
                  <div className="p-4 bg-muted/10 rounded-lg border border-border/30 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-muted-foreground flex items-center">
                        <Users className="w-4 h-4 mr-2" />
                        Destinatarios
                      </p>
                      {/* Live recipient count */}
                      <Badge
                        variant={recipients.count === 0 ? 'destructive' : 'secondary'}
                        className="flex items-center gap-1"
                      >
                        <Megaphone className="w-3 h-3" />
                        ≈ {recipients.count} dispositivo{recipients.count === 1 ? '' : 's'}
                      </Badge>
                    </div>

                    {/* AND/OR match toggle (only matters with 2+ active axes) */}
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-md bg-background/40 border border-border/30 p-2.5">
                      <Label className="text-xs text-muted-foreground font-normal">
                        Coincidir
                      </Label>
                      <div className="grid grid-cols-2 gap-1 rounded-md bg-muted/40 p-0.5">
                        <button
                          type="button"
                          onClick={() => updateForm('audienceMatch', 'all')}
                          className={`px-3 py-1 text-xs rounded transition-colors ${
                            form.audienceMatch === 'all'
                              ? 'bg-primary text-primary-foreground font-medium'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          Todas (Y)
                        </button>
                        <button
                          type="button"
                          onClick={() => updateForm('audienceMatch', 'any')}
                          className={`px-3 py-1 text-xs rounded transition-colors ${
                            form.audienceMatch === 'any'
                              ? 'bg-primary text-primary-foreground font-medium'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          Cualquiera (O)
                        </button>
                      </div>
                    </div>

                    {/* Eje: Todos */}
                    <label className="flex items-start gap-3 cursor-pointer">
                      <Checkbox
                        checked={form.audTodos}
                        onCheckedChange={(v) => updateForm('audTodos', v === true)}
                        className="mt-0.5"
                      />
                      <span className="space-y-0.5">
                        <span className="block text-sm font-medium">Todos los onboarded</span>
                        <span className="block text-xs text-muted-foreground">
                          Dispositivos con el topic «general» (avisos transversales).
                        </span>
                      </span>
                    </label>

                    {/* Eje: Perfil */}
                    <div className="space-y-2">
                      <Label className="text-xs">Por perfil</Label>
                      <div className="flex flex-wrap gap-2">
                        {PROFILE_OPTIONS.map((p) => {
                          const active = form.audPerfiles.includes(p.id);
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => togglePerfil(p.id)}
                              className={`px-3 py-1 text-xs rounded-full border transition-colors ${
                                active
                                  ? 'bg-primary text-primary-foreground border-primary'
                                  : 'bg-background/40 border-border/50 text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              {p.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Eje: Delegación */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs">Por delegación</Label>
                        {form.audDelegaciones.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setForm((prev) => ({ ...prev, audDelegaciones: [] }))}
                            className="text-[11px] text-muted-foreground hover:text-foreground"
                          >
                            Limpiar ({form.audDelegaciones.length})
                          </button>
                        )}
                      </div>
                      {delegations.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          No hay delegaciones configuradas (en Perfiles → delegationList).
                        </p>
                      ) : (
                        <ScrollArea className="h-32 rounded-md border border-border/30 bg-background/40 p-2">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {delegations.map((d) => {
                              const active = form.audDelegaciones.includes(d.id);
                              return (
                                <label
                                  key={d.id}
                                  className="flex items-center gap-2 cursor-pointer text-sm px-1 py-0.5 rounded hover:bg-muted/30"
                                >
                                  <Checkbox
                                    checked={active}
                                    onCheckedChange={() => toggleDelegacion(d.id)}
                                  />
                                  <span className="truncate">{d.label}</span>
                                </label>
                              );
                            })}
                          </div>
                        </ScrollArea>
                      )}
                    </div>

                    {/* Eje: Evento (topic event-<id>, suscripción opt-in) */}
                    <div className="space-y-2">
                      <Label className="text-xs">Por evento (suscritos)</Label>
                      <Select
                        value={eventSelectValue}
                        onValueChange={(v) => {
                          if (v === EVENT_NONE) {
                            setEventCustomMode(false);
                            updateForm('audEventId', '');
                          } else if (v === EVENT_CUSTOM) {
                            setEventCustomMode(true);
                            updateForm('audEventId', '');
                          } else {
                            setEventCustomMode(false);
                            updateForm('audEventId', v);
                          }
                        }}
                      >
                        <SelectTrigger className="bg-input border-border/50">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={EVENT_NONE}>Sin filtro de evento</SelectItem>
                          {eventOptions.map((e) => (
                            <SelectItem key={e.id} value={e.id}>
                              {e.label}
                              <span className="text-muted-foreground"> · {e.count} suscrito{e.count === 1 ? '' : 's'}</span>
                            </SelectItem>
                          ))}
                          <SelectSeparator />
                          <SelectItem value={EVENT_CUSTOM}>Otro evento (id manual)…</SelectItem>
                        </SelectContent>
                      </Select>
                      {(eventCustomMode || eventSelectValue === EVENT_CUSTOM) && (
                        <Input
                          placeholder="id del evento (p. ej. evento2027)"
                          value={form.audEventId}
                          onChange={(e) => updateForm('audEventId', e.target.value.trim())}
                          className="bg-input border-border/50 font-mono text-xs"
                        />
                      )}
                      {form.audEventId && (
                        <p className="text-[11px] text-muted-foreground">
                          Topic: <code className="bg-muted px-1 rounded">event-{form.audEventId}</code>
                        </p>
                      )}
                    </div>

                    {/* Resumen + avisos */}
                    <div className="text-xs text-muted-foreground space-y-1 pt-1 border-t border-border/30">
                      <p>
                        {segmented ? (
                          <>Llega a <strong>{audienceSummary}</strong> · ≈ {recipients.count} de {recipients.total} dispositivos.</>
                        ) : (
                          <>Sin filtros: la notificación llega a <strong>TODOS</strong> los dispositivos ({recipients.total}).</>
                        )}
                      </p>
                      {recipients.count === 0 && (
                        <p className="text-destructive">
                          Ningún dispositivo cumple el filtro: revisa los ejes o el modo Y/O.
                        </p>
                      )}
                      {recipients.nullProfile > 0 && (
                        <p className="text-yellow-500 flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 flex-shrink-0" />
                          {recipients.nullProfile} sin perfil (saltaron el onboarding) entran en el recuento.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Scheduling */}
                  <div className="p-4 bg-muted/10 rounded-lg border border-border/30 space-y-3">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="schedule-mode" className="text-sm font-medium flex items-center">
                        <CalendarClock className="w-4 h-4 mr-2" />
                        Programar envío
                      </Label>
                      <Switch
                        id="schedule-mode"
                        checked={scheduleMode}
                        disabled={!!editingId}
                        onCheckedChange={(v) => {
                          setScheduleMode(v);
                          if (v && !scheduledFor) setScheduledFor(defaultScheduleValue());
                        }}
                      />
                    </div>
                    {scheduleMode && (
                      <div className="space-y-2">
                        <Input
                          type="datetime-local"
                          value={scheduledFor}
                          min={minScheduleValue()}
                          onChange={(e) => setScheduledFor(e.target.value)}
                          className="bg-input border-border/50"
                        />
                        <p className="text-xs text-muted-foreground">
                          Se enviará automáticamente a la fecha y hora indicadas (tu hora local).
                          Puedes verla y cancelarla en la pestaña «Programadas».
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Send button */}
                  <Button
                    onClick={handleSend}
                    className="w-full tech-glow relative overflow-hidden group"
                    size="lg"
                    disabled={
                      sending ||
                      !form.title.trim() ||
                      !form.body.trim() ||
                      (scheduleMode && !scheduledFor) ||
                      (segmented && recipients.count === 0)
                    }
                  >
                    {sending ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        {editingId ? 'Guardando...' : scheduleMode ? 'Programando...' : 'Enviando...'}
                      </>
                    ) : editingId ? (
                      <>
                        <CalendarClock className="w-4 h-4 mr-2" />
                        {segmented ? `Guardar cambios · ≈ ${recipients.count}` : 'Guardar cambios'}
                      </>
                    ) : scheduleMode ? (
                      <>
                        <CalendarClock className="w-4 h-4 mr-2" />
                        {segmented ? `Programar para ≈ ${recipients.count}` : 'Programar para todos'}
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4 mr-2" />
                        {segmented ? `Enviar a ≈ ${recipients.count} dispositivos` : 'Enviar a todos'}
                      </>
                    )}
                  </Button>
                  {editingId && (
                    <Button variant="ghost" className="w-full" disabled={sending} onClick={resetComposer}>
                      Descartar cambios
                    </Button>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Preview sidebar */}
            <div className="space-y-6">
              <Card className="bg-card/50 backdrop-blur-sm border-border/50">
                <CardHeader>
                  <CardTitle className="flex items-center text-sm">
                    <Smartphone className="w-4 h-4 mr-2 text-primary" />
                    Vista previa móvil
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="bg-gray-900 rounded-2xl p-4">
                    <div className="bg-gray-800 rounded-lg p-3 space-y-2">
                      <div className="flex items-start space-x-3">
                        {/* Azul MCM, no el cian del panel: esto es una
                            previsualización de lo que verá la persona en el
                            móvil. Ver `design.md` §3. */}
                        <div
                          className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
                          style={{ backgroundColor: brand.primary }}
                        >
                          {form.icon ? (
                            <img
                              src={form.icon}
                              alt=""
                              className="w-6 h-6 rounded"
                              onError={(e) => {
                                (e.target as HTMLImageElement).style.display = 'none';
                              }}
                            />
                          ) : (
                            <Bell className="w-4 h-4 text-white" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-white font-medium text-sm truncate">
                            {form.title || 'Título de la notificación'}
                          </div>
                          <div className="text-gray-300 text-xs mt-1 line-clamp-3">
                            {form.body || 'El cuerpo del mensaje aparecerá aquí...'}
                          </div>
                          {form.imageUrl && (
                            <div className="mt-2 w-full h-20 bg-gray-700 rounded overflow-hidden">
                              <img
                                src={form.imageUrl}
                                alt=""
                                className="w-full h-full object-cover"
                                onError={(e) => {
                                  const container = (e.target as HTMLImageElement).parentElement;
                                  if (container) {
                                    container.innerHTML = '<div class="flex items-center justify-center h-full"><span class="text-gray-500 text-xs">Imagen</span></div>';
                                  }
                                }}
                              />
                            </div>
                          )}
                          {form.actionButtons.some((b) => b.text.trim() || b.url.trim()) && (
                            <div className="mt-2 flex flex-wrap gap-1">
                              {form.actionButtons
                                .filter((b) => b.text.trim() || b.url.trim())
                                .slice(0, MAX_ACTION_BUTTONS)
                                .map((b, i) => (
                                  <span
                                    key={i}
                                    className="text-[10px] px-2 py-0.5 rounded"
                                    style={{
                                      backgroundColor: `${brand.secondary}33`,
                                      color: brand.secondary,
                                    }}
                                  >
                                    {b.text.trim() || 'Ver'}
                                  </span>
                                ))}
                            </div>
                          )}
                          <div className="text-gray-400 text-xs mt-2">ahora</div>
                        </div>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Data preview */}
              <Card className="bg-card/50 backdrop-blur-sm border-border/50">
                <CardHeader>
                  <CardTitle className="flex items-center text-sm">
                    <Target className="w-4 h-4 mr-2 text-primary" />
                    Datos del envío
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Categoría:</span>
                    <Badge variant="secondary">{form.category}</Badge>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground flex-shrink-0">Canal Android:</span>
                    <code className="text-xs bg-muted px-1.5 py-0.5 rounded">{channelIdFor(form.category)}</code>
                  </div>
                  {advancedOpen && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Prioridad:</span>
                      <Badge variant={form.priority === 'high' ? 'destructive' : 'secondary'}>
                        {form.priority}
                      </Badge>
                    </div>
                  )}
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground flex-shrink-0">Al tocar:</span>
                    {resolveRoute(form) ? (
                      <code className="text-xs bg-muted px-1.5 py-0.5 rounded truncate">{describeTapAction(form)}</code>
                    ) : (
                      <span className="text-right flex items-center gap-1">
                        <Bell className="w-3 h-3" /> Abre la notificación
                      </span>
                    )}
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground flex-shrink-0">Destinatarios:</span>
                    <span className="text-right">
                      {segmented ? (
                        <span className="text-xs">{audienceSummary}</span>
                      ) : (
                        <span className="flex items-center justify-end gap-1"><Megaphone className="w-3 h-3" /> Todos</span>
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground flex-shrink-0">Alcance:</span>
                    <Badge variant={recipients.count === 0 && segmented ? 'destructive' : 'secondary'}>
                      ≈ {segmented ? recipients.count : recipients.total} dispositivos
                    </Badge>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Botones:</span>
                    <span>
                      {resolveActionButtons(form).length > 0
                        ? `${resolveActionButtons(form).length} de ${MAX_ACTION_BUTTONS}`
                        : 'Ninguno'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Desc. detallada:</span>
                    <span>{resolveBodyLong(form) ? 'Sí' : 'No'}</span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        {/* ─── Scheduled Tab ───────────────────────────────────────────── */}
        <TabsContent value="scheduled" className="space-y-4">
          <Card className="bg-card/50 backdrop-blur-sm border-border/50">
            <CardHeader>
              <CardTitle className="flex items-center">
                <CalendarClock className="w-5 h-5 mr-2 text-primary" />
                Notificaciones programadas
              </CardTitle>
              <CardDescription>
                Se envían automáticamente a su hora. Puedes cancelar las pendientes.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {scheduled.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <CalendarClock className="w-8 h-8 mx-auto mb-2 opacity-50" />
                  <p>No hay notificaciones programadas</p>
                  <p className="text-sm mt-1">
                    Crea una notificación y activa «Programar envío».
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {scheduled.map((item) => {
                    const meta = SCHEDULE_STATUS[item.status] ?? { label: item.status, variant: 'outline' as const };
                    const when = new Date(item.scheduledFor).toLocaleString('es-ES', {
                      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
                    });
                    return (
                      <div
                        key={item.id}
                        className="flex items-start justify-between p-4 bg-muted/20 rounded-lg border border-border/30"
                      >
                        <div className="flex-1 min-w-0 mr-4">
                          <div className="font-medium truncate">{item.title}</div>
                          <div className="text-sm text-muted-foreground mt-1 line-clamp-2">
                            {item.body}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-muted-foreground">
                            <Badge variant="outline" className="text-[10px]">{item.category}</Badge>
                            {item.audience || (item.topics && item.topics.length > 0) ? (
                              <Badge variant="outline" className="text-[10px]">
                                {item.audience
                                  ? summarizeAudience(item.audience, { delegationLabel, eventLabel })
                                  : item.topics!.join(' · ')}
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-[10px] flex items-center gap-1">
                                <Megaphone className="w-3 h-3" /> Todos
                              </Badge>
                            )}
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {when}
                            </span>
                            {item.status === 'failed' && item.error && (
                              <span className="text-destructive truncate max-w-[200px]" title={item.error}>
                                {item.error}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-2 flex-shrink-0">
                          <Badge variant={meta.variant} className="flex items-center">
                            {item.status === 'processing' ? (
                              <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                            ) : item.status === 'sent' ? (
                              <CheckCircle className="w-3 h-3 mr-1" />
                            ) : item.status === 'cancelled' ? (
                              <Ban className="w-3 h-3 mr-1" />
                            ) : item.status === 'failed' ? (
                              <XCircle className="w-3 h-3 mr-1" />
                            ) : (
                              <CalendarClock className="w-3 h-3 mr-1" />
                            )}
                            {meta.label}
                          </Badge>
                          {item.status === 'scheduled' && (
                            <div className="flex items-center gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7"
                                onClick={() => handleEditScheduled(item)}
                              >
                                <Pencil className="w-3.5 h-3.5 mr-1" />
                                Editar
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 text-destructive hover:text-destructive"
                                onClick={() => handleCancelScheduled(item.id)}
                              >
                                <Trash2 className="w-3.5 h-3.5 mr-1" />
                                Cancelar
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ─── Silent Tab ──────────────────────────────────────────────── */}
        <TabsContent value="silent">
          <SilentNotificationsTab history={history} />
        </TabsContent>

        {/* ─── History Tab ─────────────────────────────────────────────── */}
        <TabsContent value="history" className="space-y-4">
          <Card className="bg-card/50 backdrop-blur-sm border-border/50">
            <CardHeader>
              <CardTitle className="flex items-center">
                <Clock className="w-5 h-5 mr-2 text-primary" />
                Historial de Notificaciones
              </CardTitle>
              <CardDescription>
                Todas las notificaciones enviadas desde el panel
              </CardDescription>
            </CardHeader>
            <CardContent>
              {history.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Bell className="w-8 h-8 mx-auto mb-2 opacity-50" />
                  <p>No hay notificaciones enviadas aún</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {history.map((notif) => (
                    <div
                      key={notif.notificationId}
                      className="flex items-start justify-between p-4 bg-muted/20 rounded-lg border border-border/30"
                    >
                      <div className="flex-1 min-w-0 mr-4">
                        <div className="font-medium truncate">{notif.title}</div>
                        <div className="text-sm text-muted-foreground mt-1 line-clamp-2">
                          {notif.body}
                        </div>
                        <div className="flex flex-wrap gap-2 mt-2 text-xs text-muted-foreground">
                          <Badge variant="outline" className="text-[10px]">{notif.category}</Badge>
                          {notif.audience ? (
                            <Badge variant="outline" className="text-[10px]">
                              {summarizeAudience(notif.audience, { delegationLabel, eventLabel })}
                            </Badge>
                          ) : notif.topics && notif.topics.length > 0 ? (
                            <Badge variant="outline" className="text-[10px]">
                              {notif.topics.join(' · ')}
                            </Badge>
                          ) : null}
                          {notif.sentAt && (
                            <span>
                              {new Date(notif.sentAt).toLocaleString('es-ES', {
                                day: '2-digit', month: '2-digit', year: 'numeric',
                                hour: '2-digit', minute: '2-digit',
                              })}
                            </span>
                          )}
                          {notif.status !== 'silent' && (
                            <span>
                              {notif.sentCount}/{notif.totalTokens} enviados
                            </span>
                          )}
                          {notif.invalidTokens > 0 && (
                            <span className="text-yellow-500">
                              {notif.invalidTokens} tokens limpiados
                            </span>
                          )}
                        </div>
                      </div>
                      <Badge
                        variant={notif.status === 'completed' ? 'default' : 'secondary'}
                        className="flex-shrink-0"
                      >
                        {notif.status === 'completed' ? (
                          <>
                            <CheckCircle className="w-3 h-3 mr-1" />
                            Enviado
                          </>
                        ) : notif.status === 'silent' ? (
                          <>
                            <BellOff className="w-3 h-3 mr-1" />
                            Silenciosa
                          </>
                        ) : notif.status === 'sending' ? (
                          <>
                            <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                            Enviando
                          </>
                        ) : (
                          notif.status
                        )}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

// Campo del atajo «Abrir una playlist»: el código de 4 dígitos o el enlace
// https://mcm.expo.app/playlist?p=XXXX pegado tal cual.
function PlaylistCodeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const route = playlistRouteFromInput(draft);
  return (
    <div className="space-y-1">
      <Input
        placeholder="Código de 4 dígitos o enlace de la playlist"
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          onChange(e.target.value);
        }}
        className="h-8 bg-input border-border/50 font-mono text-xs"
      />
      <p className={cn('text-[11px]', route ? 'text-muted-foreground' : draft ? 'text-warning' : 'text-muted-foreground')}>
        {route ? <>Ruta: <span className="font-mono">{route}</span></> : draft ? 'Tienen que ser 4 dígitos (p. ej. 3751) o el enlace https://mcm.expo.app/playlist?p=3751' : 'P. ej. 3751'}
      </p>
    </div>
  );
}
