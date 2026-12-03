import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CalendarRange,
  Info,
  KeyRound,
  Loader2,
  Plus,
  Radio,
  Save,
  Snowflake,
  X,
} from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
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
import {
  LEAD_CODE_RE,
  LIVE_TRANSPORT_LABEL,
  effectiveModeToday,
  explainEffectiveMode,
  leadPinIsStale,
  parseCategoryOptions,
  parseNavidadForm,
  parsePackOptions,
  saveNavidadConfig,
  validateNavidadForm,
  type LiveTransport,
  type NavidadForm,
} from '@/lib/cantoralNavidad';

/** `songs` entero tal y como lo trae `JSONManager` (con `data`, `packs`, `cantoralConfig`…). */
interface NavidadSectionProps {
  songs: unknown;
}

const NONE = '__none__';

/** «sáb 19 dic» de un `YYYY-MM-DD` (igual que Inicio en la app). */
function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const days = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${days[new Date(y, m - 1, d).getDay()]} ${d} ${months[m - 1]}`;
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

  // Sin edición en curso se enseña lo remoto (y se actualiza en directo); en
  // cuanto se toca algo, el borrador manda hasta guardar o descartar.
  const [draft, setDraft] = useState<NavidadForm | null>(null);
  const [saving, setSaving] = useState(false);
  // «Cambiar» el código: enseña el campo aunque ya haya uno puesto.
  const [changingLead, setChangingLead] = useState(false);
  const form = draft ?? remote;
  const dirty = draft !== null;
  const edit = (patch: Partial<NavidadForm>) => setDraft({ ...form, ...patch });

  const issues = useMemo(() => validateNavidadForm(form), [form]);
  const errors = issues.filter((i) => i.level === 'error');
  const warnings = issues.filter((i) => i.level === 'warning');
  const active = effectiveModeToday(form) === 'navidad';

  const packById = useMemo(
    () => new Map(packOptions.map((p) => [p.id, p])),
    [packOptions],
  );
  const unselected = packOptions.filter((p) => !form.packs.includes(p.id));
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
    edit({ packs: next });
  };

  const save = async () => {
    setSaving(true);
    try {
      await saveNavidadConfig(
        form,
        (configNode as Record<string, unknown> | undefined)?.updatedAt,
      );
      setDraft(null);
      setChangingLead(false);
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
      <Alert className="border-primary/40 bg-primary/5">
        <Info className="h-4 w-4" />
        <AlertTitle>¿Qué es el modo Navidad en MCM Cantoral?</AlertTitle>
        <AlertDescription className="space-y-3 text-sm">
          <p>
            Es el modo de <strong>MCM Cantoral</strong> (la app solo del cantoral)
            para una jornada de villancicos, como los{' '}
            <strong>Villancicos Solidarios del 19 de diciembre de 2026</strong>:
            ese día la app deja de ser «el cantoral» y pasa a ser la herramienta
            de la jornada, para cantar siguiendo al maestro.
          </p>
          <div>
            <p className="font-medium">Cuando está encendido, en la app:</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              <li>
                <strong>Inicio</strong> enseña una tarjeta del evento: título,
                sitio, fecha y sus <strong>bloques</strong> (los repertorios de
                una hora).
              </li>
              <li>
                Aparece <strong>«Unirme al directo»</strong>, a un toque, con la
                clave del directo del evento. Quien tenga el{' '}
                <strong>código para dirigir</strong> lo abre y lo dirige desde
                «Dirigir»; quien sigue no necesita nada.
              </li>
              <li>
                La <strong>categoría destacada</strong> (Navidad, con sus
                subcategorías) pasa a ser la primera del cantoral.
              </li>
            </ul>
          </div>
          <div>
            <p className="font-medium">Lo que no cambia:</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              <li>
                Todo el cantoral sigue ahí y la app sigue funcionando{' '}
                <strong>sin internet</strong>.
              </li>
              <li>
                No hace falta publicar una versión nueva: llega a los móviles
                cuando la app actualiza su catálogo (al abrirla con internet).
              </li>
            </ul>
          </div>
          <div>
            <p className="font-medium">Cuándo se apaga:</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              <li>
                <strong>Solo</strong> cuando pasa la fecha «Hasta» (vuelve sola
                al modo normal) o cuando apagas el interruptor.
              </li>
            </ul>
          </div>
          <p className="rounded-md border border-border bg-background/60 p-2">
            <strong>A quién le afecta:</strong> hoy, a{' '}
            <strong>todas las personas que usen MCM Cantoral</strong>. Más
            adelante se valorará que solo lo vea la gente del{' '}
            <strong>Coro Consolación Castellón</strong>.
          </p>
        </AlertDescription>
      </Alert>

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
            <div className="space-y-1.5">
              <Label htmlFor="navidad-title">Título</Label>
              <Input
                id="navidad-title"
                placeholder="Villancicos Solidarios"
                value={form.title}
                onChange={(e) => edit({ title: e.target.value })}
              />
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
                Quien lo escriba en la app abre y dirige el directo del evento.
                Quien sigue no necesita nada. Díselo solo a quienes vayan a
                dirigir.
              </p>
              <p className="text-xs text-muted-foreground">
                Solo se guarda su huella (<code>event.leadPinHash</code>), nunca
                el código: por eso no se puede volver a ver, solo cambiar o
                quitar. Si cambias la clave del directo, hay que poner el código
                otra vez.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ─── Bloques ──────────────────────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Bloques del evento{' '}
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
              <p className="text-sm text-muted-foreground">
                Los de 2026 aún no existen: <strong>sirven los del año pasado</strong>{' '}
                de forma temporal. El orden de abajo es el que se enseña en
                Inicio. Si no eliges ninguno, la app enseña{' '}
                <strong>todos</strong> los de <code>songs/packs</code>.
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
                              {p
                                ? [
                                    p.event,
                                    p.date && shortDate(p.date),
                                    `${p.songs} canciones`,
                                    p.minutes > 0 && `${p.minutes} min`,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')
                                : 'No existe ya en songs/packs: quítalo'}
                            </p>
                          </div>
                          {!p && (
                            <Badge variant="destructive">huérfano</Badge>
                          )}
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
                              edit({ packs: form.packs.filter((x) => x !== id) })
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
                            {[
                              p.event,
                              p.date && shortDate(p.date),
                              `${p.songs} canciones`,
                              p.minutes > 0 && `${p.minutes} min`,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => edit({ packs: [...form.packs, p.id] })}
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
        </CardContent>
      </Card>

      {/* ─── Vista previa de Inicio ───────────────────────────────────── */}
      {form.title && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Así sale en Inicio de la app</CardTitle>
          </CardHeader>
          <CardContent>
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
                {(form.packs.length > 0
                  ? form.packs.map((id) => packById.get(id)?.title ?? id)
                  : packOptions.map((p) => p.title)
                ).map((t, i) => (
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
          <Button variant="outline" disabled={saving} onClick={() => {
              setDraft(null);
              setChangingLead(false);
            }}
          >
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
