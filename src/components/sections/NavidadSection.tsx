import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CalendarRange,
    KeyRound,
  Loader2,
  Plus,
  Radio,
  Save,
  Snowflake,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { useChoirOptions } from '@/hooks/useChoirOptions';
import {
  LEAD_CODE_RE,
  LIVE_TRANSPORT_LABEL,
  buildEventOptions,
  editionPacks,
  effectiveModeToday,
  effectivePackIds,
  explainEffectiveMode,
  homePreviewLine,
  leadPinIsStale,
  parseCategoryOptions,
  parseNavidadForm,
  parsePackOptions,
  proposeEventTitle,
  saveNavidadConfig,
  slugify,
  validateNavidadForm,
  withEdition,
  yearOptions,
  type LiveTransport,
  type NavidadForm,
} from '@/lib/cantoralNavidad';

/** `songs` entero tal y como lo trae `JSONManager` (con `data`, `packs`, `cantoralConfig`…). */
interface NavidadSectionProps {
  songs: unknown;
}

const NONE = '__none__';
/** «Otro…» en los desplegables de evento y coro: pasa a texto libre. */
const OTHER = '__other__';

/** «sáb 19 dic» de un `YYYY-MM-DD` (igual que Inicio en la app). */
function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const days = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${days[new Date(y, m - 1, d).getDay()]} ${d} ${months[m - 1]}`;
}

/** «Evento 2026 · sáb 19 dic · 12 canciones · 25 min» de un pack. */
function packMeta(p: {
  event: string;
  date: string;
  songs: number;
  minutes: number;
}): string {
  return [
    p.event,
    p.date && shortDate(p.date),
    `${p.songs} canciones`,
    p.minutes > 0 && `${p.minutes} min`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Sección **Cantoral · Navidad**: enciende y configura el modo Navidad de
 * MCM Cantoral (`songs/cantoralConfig`). Lee de la suscripción a `songs` que ya
 * tiene `JSONManager` y escribe **granular** (`src/lib/cantoralNavidad.ts`),
 * sin pasar por el guardado de nodo completo.
 */
export function NavidadSection({ songs }: NavidadSectionProps) {
  const { toast } = useToast();
  const node = songs as Record<string, unknown> | null | undefined;
  const configNode = node?.cantoralConfig;
  const remote = useMemo(() => parseNavidadForm(configNode), [configNode]);
  const packOptions = useMemo(() => parsePackOptions(node?.packs), [node?.packs]);
  const categories = useMemo(() => parseCategoryOptions(songs), [songs]);
  const events = useMemo(() => buildEventOptions(packOptions), [packOptions]);
  const choirs = useChoirOptions();

  // Sin edición en curso se enseña lo remoto (y se actualiza en directo); en
  // cuanto se toca algo, el borrador manda hasta guardar o descartar.
  const [draft, setDraft] = useState<NavidadForm | null>(null);
  const [saving, setSaving] = useState(false);
  // «Cambiar» el código: enseña el campo aunque ya haya uno puesto.
  const [changingLead, setChangingLead] = useState(false);
  // «Otro…» elegido a mano (evento / coro): se queda en texto libre aunque lo
  // tecleado coincida con uno de la lista.
  const [customEvent, setCustomEvent] = useState(false);
  const [customChoir, setCustomChoir] = useState(false);
  const form = draft ?? remote;
  const dirty = draft !== null;
  const edit = (patch: Partial<NavidadForm>) => setDraft({ ...form, ...patch });

  const issues = useMemo(
    () => validateNavidadForm(form, packOptions),
    [form, packOptions],
  );
  const errors = issues.filter((i) => i.level === 'error');
  const warnings = issues.filter((i) => i.level === 'warning');
  const active = effectiveModeToday(form) === 'navidad';

  const packById = useMemo(
    () => new Map(packOptions.map((p) => [p.id, p])),
    [packOptions],
  );
  const edition = !!form.eventId && form.year !== null;
  const inEdition = useMemo(
    () => editionPacks(packOptions, form.eventId, form.year),
    [packOptions, form.eventId, form.year],
  );
  // Sin edición (formato antiguo) se eligen siempre, entre todos los packs.
  const picking = edition ? form.pickPacks : true;
  const candidates = edition ? inEdition : packOptions;
  const unselected = candidates.filter((p) => !form.packs.includes(p.id));
  const eventIsCustom =
    customEvent ||
    (!!form.eventId && !events.some((e) => e.id === form.eventId));
  const years = useMemo(
    () => yearOptions(events, form.eventId, form.year),
    [events, form.eventId, form.year],
  );
  const choirIsCustom = customChoir || (!!form.choirName && !form.choirId);
  const choirKnown = choirs.some((c) => c.id === form.choirId);
  const previewIds = effectivePackIds(form, packOptions);
  const featuredKnown = categories.some((c) => c.key === form.featuredCategory);
  const featured = categories.find((c) => c.key === form.featuredCategory);
  const hasLeadCode = !!form.leadPinHash && !leadPinIsStale(form);
  const showLeadInput = !hasLeadCode || changingLead;
  const leadCodeInvalid = !!form.leadCode && !LEAD_CODE_RE.test(form.leadCode);

  const movePack = (index: number, delta: -1 | 1) => {
    const next = [...form.packs];
    const to = index + delta;
    if (to < 0 || to >= next.length) return;
    [next[index], next[to]] = [next[to], next[index]];
    setPacks(next);
  };
  const setPacks = (packs: string[]) =>
    edit({ packs, pickPacks: edition ? form.pickPacks : true });
  const resetUi = () => {
    setDraft(null);
    setChangingLead(false);
    setCustomEvent(false);
    setCustomChoir(false);
  };
  const changeEdition = (
    change: Parameters<typeof withEdition>[1],
  ) => setDraft(withEdition(form, change));
  const pickEvent = (v: string) => {
    if (v === NONE) {
      setCustomEvent(false);
      changeEdition({ eventId: '', eventName: '', year: null });
    } else if (v === OTHER) {
      setCustomEvent(true);
      changeEdition({
        eventId: slugify(form.eventName),
        year: form.year ?? new Date().getFullYear(),
      });
    } else {
      setCustomEvent(false);
      const e = events.find((x) => x.id === v);
      changeEdition({
        eventId: v,
        eventName: e?.title ?? v,
        year: form.year ?? new Date().getFullYear(),
      });
    }
  };
  const pickChoir = (v: string) => {
    if (v === NONE) {
      setCustomChoir(false);
      edit({ choirId: '', choirName: '' });
    } else if (v === OTHER) {
      setCustomChoir(true);
      edit({ choirId: '' });
    } else {
      setCustomChoir(false);
      edit({ choirId: v, choirName: choirs.find((c) => c.id === v)?.name ?? form.choirName });
    }
  };
  const togglePick = (on: boolean) =>
    edit(
      on
        ? {
            pickPacks: true,
            packs: form.packs.length > 0 ? form.packs : inEdition.map((p) => p.id),
          }
        : { pickPacks: false, packs: [] },
    );

  const save = async () => {
    setSaving(true);
    try {
      await saveNavidadConfig(
        form,
        (configNode as Record<string, unknown> | undefined)?.updatedAt,
      );
      resetUi();
      toast({
        title: 'Guardado',
        description: form.enabled
          ? 'La app lo recogerá al actualizar su catálogo (al abrirla con internet).'
          : 'El modo Navidad queda apagado.',
      });
    } catch (e) {
      toast({
        title: 'No se pudo guardar',
        description: e instanceof Error ? e.message : String(e),
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* ─── Qué es ───────────────────────────────────────────────────── */}
      <details className="rounded-lg border border-border/40 bg-muted/30 p-3 text-xs text-muted-foreground">
        <summary className="cursor-pointer select-none">
          Convierte MCM Cantoral en la herramienta de una jornada de villancicos.{' '}
          <span className="text-foreground">Qué cambia en la app</span>
        </summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>
            <strong>Inicio</strong> enseña la tarjeta del evento con sus bloques y
            «Unirme al directo» a un toque.
          </li>
          <li>La categoría destacada pasa a ser la primera del cantoral.</li>
          <li>
            Todo lo demás sigue igual, también sin internet. Llega sin publicar
            versión, cuando la app actualiza el catálogo.
          </li>
          <li>
            Se apaga solo al pasar «Hasta», o con el interruptor. Hoy afecta a
            todas las personas que usan MCM Cantoral.
          </li>
        </ul>
      </details>

      {/* ─── Estado ───────────────────────────────────────────────────── */}
      <Card className={active ? 'tech-glow' : undefined}>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
          <div className="flex items-center gap-3">
            <Snowflake
              className={`h-6 w-6 ${active ? 'text-primary' : 'text-muted-foreground'}`}
            />
            <div>
              <p className="font-medium">
                {active ? 'Modo Navidad ACTIVO' : 'Modo normal'}
                {dirty && (
                  <Badge variant="outline" className="ml-2">
                    cambios sin guardar
                  </Badge>
                )}
              </p>
              <p className="text-sm text-muted-foreground">
                {explainEffectiveMode(form)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Label htmlFor="navidad-enabled" className="cursor-pointer">
              Modo Navidad encendido
            </Label>
            <Switch
              id="navidad-enabled"
              checked={form.enabled}
              onCheckedChange={(enabled) => edit({ enabled })}
            />
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* ─── Fechas y categoría ─────────────────────────────────────── */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarRange className="h-4 w-4" /> Cuándo y qué destacar
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="navidad-from">Desde</Label>
                <Input
                  id="navidad-from"
                  type="date"
                  value={form.from}
                  onChange={(e) => edit({ from: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="navidad-to">Hasta (incluido)</Label>
                <Input
                  id="navidad-to"
                  type="date"
                  value={form.to}
                  onChange={(e) => edit({ to: e.target.value })}
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Fuera de este rango la app va sola en modo normal. Déjalo vacío
              para controlarlo solo con el interruptor.
            </p>
            <div className="space-y-1.5">
              <Label>Categoría destacada (la primera del cantoral)</Label>
              <Select
                value={form.featuredCategory || NONE}
                onValueChange={(v) =>
                  edit({ featuredCategory: v === NONE ? '' : v })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Ninguna" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Ninguna</SelectItem>
                  {form.featuredCategory && !featuredKnown && (
                    <SelectItem value={form.featuredCategory}>
                      {form.featuredCategory} (no existe en el cantoral)
                    </SelectItem>
                  )}
                  {categories.map((c) => (
                    <SelectItem key={c.key} value={c.key}>
                      {c.title} · {c.songs}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {featured && (
                <p className="text-xs text-muted-foreground">
                  {featured.songs === 0
                    ? 'Esa categoría está vacía todavía.'
                    : `${featured.songs} canciones en «${featured.title}».`}
                </p>
              )}
              {form.featuredCategory && !featuredKnown && categories.length > 0 && (
                <p className="flex items-center gap-1 text-xs text-amber-500">
                  <AlertTriangle className="h-3 w-3" /> La clave «
                  {form.featuredCategory}» no está en <code>songs/data</code>.
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* ─── Evento ─────────────────────────────────────────────────── */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Radio className="h-4 w-4" /> El evento
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Edición en curso: qué repertorios saca Inicio. */}
            <div className="space-y-3 rounded-md border border-border p-3">
              <div className="grid grid-cols-[1fr_7rem] gap-3">
                <div className="space-y-1.5">
                  <Label>Evento</Label>
                  <Select
                    value={eventIsCustom ? OTHER : form.eventId || NONE}
                    onValueChange={pickEvent}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Sin edición</SelectItem>
                      {events.map((e) => (
                        <SelectItem key={e.id} value={e.id}>
                          {e.title}
                        </SelectItem>
                      ))}
                      <SelectItem value={OTHER}>Otro…</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Año</Label>
                  <Select
                    disabled={!form.eventId && !eventIsCustom}
                    value={form.year === null ? NONE : String(form.year)}
                    onValueChange={(v) =>
                      changeEdition({ year: v === NONE ? null : Number(v) })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="—" />
                    </SelectTrigger>
                    <SelectContent>
                      {form.year === null && <SelectItem value={NONE}>—</SelectItem>}
                      {years.map((y) => (
                        <SelectItem key={y} value={String(y)}>
                          {y}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {eventIsCustom && (
                <div className="space-y-1.5">
                  <Label htmlFor="navidad-eventname">Nombre del evento</Label>
                  <Input
                    id="navidad-eventname"
                    placeholder="Villancicos Solidarios"
                    value={form.eventName}
                    onChange={(e) =>
                      changeEdition({
                        eventName: e.target.value,
                        eventId: slugify(e.target.value),
                      })
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    Identificador: <code className="font-mono">{form.eventId || '—'}</code>
                  </p>
                </div>
              )}
              <div className="space-y-1.5">
                <Label>Coro</Label>
                <Select
                  value={choirIsCustom ? OTHER : form.choirId || NONE}
                  onValueChange={pickChoir}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Ninguno</SelectItem>
                    {form.choirId && !choirKnown && (
                      <SelectItem value={form.choirId}>
                        {form.choirName} (ya no está en /choirs)
                      </SelectItem>
                    )}
                    {choirs.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                    <SelectItem value={OTHER}>Otro…</SelectItem>
                  </SelectContent>
                </Select>
                {choirIsCustom && (
                  <Input
                    aria-label="Nombre del coro"
                    placeholder="Coro Consolación Castellón"
                    value={form.choirName}
                    onChange={(e) =>
                      edit({ choirId: '', choirName: e.target.value })
                    }
                  />
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="navidad-title">Título</Label>
              <Input
                id="navidad-title"
                placeholder="Villancicos Solidarios"
                value={form.title}
                onChange={(e) => edit({ title: e.target.value })}
              />
              {edition &&
                form.title !== proposeEventTitle(form.eventName, form.year) && (
                  <Button
                    type="button"
                    variant="link"
                    className="h-auto p-0 text-xs"
                    onClick={() =>
                      edit({ title: proposeEventTitle(form.eventName, form.year) })
                    }
                  >
                    Usar «{proposeEventTitle(form.eventName, form.year)}»
                  </Button>
                )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="navidad-place">Sitio</Label>
                <Input
                  id="navidad-place"
                  placeholder="Cuatro Esquinas"
                  value={form.place}
                  onChange={(e) => edit({ place: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="navidad-date">Fecha</Label>
                <Input
                  id="navidad-date"
                  type="date"
                  value={form.date}
                  onChange={(e) => edit({ date: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="navidad-livekey">Clave del directo</Label>
                <Input
                  id="navidad-livekey"
                  className="font-mono"
                  placeholder="villancicos-2026"
                  value={form.liveKey}
                  onChange={(e) => edit({ liveKey: e.target.value.trim() })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Por dónde va el directo</Label>
                <Select
                  value={form.liveTransport || NONE}
                  onValueChange={(v) =>
                    edit({
                      liveTransport: v === NONE ? '' : (v as LiveTransport),
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Que lo elija quien dirige</SelectItem>
                    {(Object.keys(LIVE_TRANSPORT_LABEL) as LiveTransport[]).map(
                      (k) => (
                        <SelectItem key={k} value={k}>
                          {LIVE_TRANSPORT_LABEL[k]}
                        </SelectItem>
                      ),
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              La clave identifica el directo del evento: la gente que pulsa
              «Unirme» entra en él sin teclear nada.
            </p>

            <div className="space-y-1.5 rounded-md border border-border p-3">
              <Label
                htmlFor="navidad-leadcode"
                className="flex items-center gap-2"
              >
                <KeyRound className="h-4 w-4" /> Código para dirigir
              </Label>
              {!form.liveKey ? (
                <>
                  <Input id="navidad-leadcode" disabled placeholder="----" />
                  <p className="text-xs text-muted-foreground">
                    Hace falta una clave del directo para poder poner un código.
                  </p>
                </>
              ) : (
                <>
                  {hasLeadCode && !changingLead && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">Hay un código puesto</Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setChangingLead(true)}
                      >
                        Cambiar
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => edit({ leadPinHash: '', leadCode: '' })}
                      >
                        Quitar
                      </Button>
                    </div>
                  )}
                  {showLeadInput && (
                    <div className="flex items-center gap-2">
                      <Input
                        id="navidad-leadcode"
                        className="w-28 font-mono tracking-widest"
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={4}
                        placeholder="0000"
                        value={form.leadCode}
                        aria-invalid={leadCodeInvalid}
                        onChange={(e) =>
                          edit({
                            leadCode: e.target.value.replace(/\D/g, '').slice(0, 4),
                          })
                        }
                      />
                      {changingLead && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setChangingLead(false);
                            edit({ leadCode: '' });
                          }}
                        >
                          Cancelar
                        </Button>
                      )}
                    </div>
                  )}
                  {leadCodeInvalid && (
                    <p className="text-xs text-destructive">
                      Tiene que ser de exactamente 4 cifras.
                    </p>
                  )}
                  {!hasLeadCode && !form.leadCode && form.leadPinHash && (
                    <p className="text-xs text-amber-500">
                      El código anterior ya no vale con esta clave: escribe uno
                      nuevo (si no, se quitará al guardar).
                    </p>
                  )}
                </>
              )}
              <p className="text-xs text-muted-foreground">
                Para quien dirige; quien sigue no necesita nada. Solo se guarda
                su huella, así que no se puede volver a ver. Si cambias la clave
                del directo, hay que ponerlo otra vez.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ─── Repertorios ──────────────────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Repertorios{edition ? ` de ${form.eventName || form.eventId} ${form.year}` : ''}{' '}
            <span className="text-sm font-normal text-muted-foreground">
              · de <code>songs/packs</code>
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {packOptions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Todavía no hay bloques publicados en <code>songs/packs</code>. Se
              publican desde el repo del cantoral (<code>packs.py publish</code>
              ). Mientras tanto, la app no enseñará bloques.
            </p>
          ) : (
            <>
              {edition && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">
                      {form.pickPacks
                        ? 'Elegidos a mano'
                        : `Todos los de ${form.eventName || form.eventId} ${form.year}`}
                      <span className="ml-2 text-muted-foreground">
                        · {inEdition.length}{' '}
                        {inEdition.length === 1 ? 'repertorio publicado' : 'repertorios publicados'}
                      </span>
                    </p>
                    {inEdition.length === 0 && (
                      <p className="flex items-center gap-1 text-xs text-amber-500">
                        <AlertTriangle className="h-3 w-3" /> Esta edición no
                        tiene ninguno: la app dirá que aún no hay repertorios de{' '}
                        {form.year}.
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Label htmlFor="navidad-pick" className="cursor-pointer">
                      Elegir y ordenar
                    </Label>
                    <Switch
                      id="navidad-pick"
                      checked={form.pickPacks}
                      onCheckedChange={togglePick}
                    />
                  </div>
                </div>
              )}

              {edition && !form.pickPacks && inEdition.length > 0 && (
                <ol className="divide-y divide-border rounded-md border border-border">
                  {inEdition.map((p, i) => (
                    <li key={p.id} className="flex items-center gap-3 p-2.5">
                      <span className="w-6 text-center font-mono text-xs text-muted-foreground">
                        {i + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{p.title}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {packMeta(p)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}

              {picking && (
                <>
                  <p className="text-sm text-muted-foreground">
                    Este orden es el de Inicio.{' '}
                    {edition
                      ? 'Si no dejas ninguno, se enseñan todos los de la edición.'
                      : <>Sin ninguno elegido, la app enseña todos los de <code className="font-mono">songs/packs</code>.</>}
                  </p>

                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      En el evento ({form.packs.length})
                    </p>
                    {form.packs.length === 0 ? (
                      <p className="text-sm text-muted-foreground">Ninguno elegido.</p>
                    ) : (
                      <ul className="divide-y divide-border rounded-md border border-border">
                        {form.packs.map((id, i) => {
                          const p = packById.get(id);
                          const stranger =
                            !!p &&
                            edition &&
                            (p.eventId !== form.eventId || p.year !== form.year);
                          return (
                            <li key={id} className="flex items-center gap-3 p-2.5">
                              <span className="w-6 text-center font-mono text-xs text-muted-foreground">
                                {i + 1}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium">
                                  {p?.title ?? id}
                                </p>
                                <p className="truncate text-xs text-muted-foreground">
                                  {p ? packMeta(p) : 'No existe ya en songs/packs: quítalo'}
                                </p>
                              </div>
                              {!p && <Badge variant="destructive">huérfano</Badge>}
                              {stranger && <Badge variant="outline">otra edición</Badge>}
                              <Button
                                size="icon"
                                variant="ghost"
                                aria-label="Subir"
                                disabled={i === 0}
                                onClick={() => movePack(i, -1)}
                              >
                                <ArrowUp className="h-4 w-4" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                aria-label="Bajar"
                                disabled={i === form.packs.length - 1}
                                onClick={() => movePack(i, 1)}
                              >
                                <ArrowDown className="h-4 w-4" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                aria-label="Quitar del evento"
                                onClick={() =>
                                  setPacks(form.packs.filter((x) => x !== id))
                                }
                              >
                                <X className="h-4 w-4" />
                              </Button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>

                  {unselected.length > 0 && (
                    <div>
                      <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Disponibles
                      </p>
                      <ul className="divide-y divide-border rounded-md border border-border">
                        {unselected.map((p) => (
                          <li key={p.id} className="flex items-center gap-3 p-2.5">
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium">{p.title}</p>
                              <p className="truncate text-xs text-muted-foreground">
                                {packMeta(p)}
                              </p>
                            </div>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setPacks([...form.packs, p.id])}
                            >
                              <Plus className="mr-1 h-4 w-4" /> Añadir
                            </Button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* ─── Vista previa de Inicio ───────────────────────────────────── */}
      {form.title && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Así sale en Inicio de la app</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="mb-3 text-sm text-muted-foreground">
              {homePreviewLine(form, packOptions)}
            </p>
            <div className="max-w-sm rounded-xl border border-border bg-background p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                {[form.date && shortDate(form.date), form.place]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <p className="mt-1 text-lg font-semibold">{form.title}</p>
              {form.liveKey && (
                <div className="mt-3 rounded-full bg-primary py-2 text-center text-sm font-semibold text-primary-foreground">
                  Unirme al directo
                </div>
              )}
              <ul className="mt-3 divide-y divide-border">
                {previewIds.map((id) => packById.get(id)?.title ?? id).map((t, i) => (
                  <li key={`${t}-${i}`} className="py-2 text-sm">
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ─── Guardar ──────────────────────────────────────────────────── */}
      {(errors.length > 0 || warnings.length > 0) && (
        <ul className="space-y-1.5">
          {errors.map((i) => (
            <li
              key={i.text}
              className="flex items-start gap-2 text-sm text-destructive"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {i.text}
            </li>
          ))}
          {warnings.map((i) => (
            <li
              key={i.text}
              className="flex items-start gap-2 text-sm text-amber-500"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {i.text}
            </li>
          ))}
        </ul>
      )}
      <div className="sticky bottom-4 flex justify-end gap-2">
        {dirty && (
          <Button variant="outline" disabled={saving} onClick={resetUi}>
            Descartar cambios
          </Button>
        )}
        <Button
          disabled={!dirty || errors.length > 0 || saving}
          onClick={save}
          className="gradient-primary"
        >
          {saving ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Save className="mr-2 h-4 w-4" />
          )}
          Guardar y publicar
        </Button>
      </div>
    </div>
  );
}
