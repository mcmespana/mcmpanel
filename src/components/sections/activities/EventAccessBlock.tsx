import { Copy, Lock, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import {
  EVENT_ACCESS_MESSAGE_MAX,
  EVENT_ACCESS_MODES,
  parseEventAccess,
  serializeEventAccess,
  type EventAccess,
  type EventAccessMode,
} from '@/lib/eventAccess';

interface EventAccessBlockProps {
  eventId: string;
  /** `_meta.access` tal cual viene de Firebase. */
  raw: unknown;
  onChange: (access: EventAccess) => void;
}

/**
 * «Acceso al evento» (`activities/<id>/_meta.access`). Plan:
 * mcmapp/docs/planes/PLAN_EVENTOS_RESTRINGIDOS.md §2.7. Qué inscritos cuentan
 * no se elige aquí: lo enlaza Comunica Tools con el id de este evento.
 */
export function EventAccessBlock({ eventId, raw, onChange }: EventAccessBlockProps) {
  const { toast } = useToast();
  const access = parseEventAccess(raw);
  const mode: EventAccessMode = access?.mode ?? 'open';
  const family = access?.family ?? true;
  // El mensaje se pinta sin recortar (si no, se comería los espacios al teclear).
  const rawMessage =
    raw && typeof raw === 'object' && typeof (raw as { message?: unknown }).message === 'string'
      ? ((raw as { message: string }).message)
      : '';
  const restricted = mode !== 'open';

  // Volver a «Abierto» guarda mode: 'open' conservando family y message.
  const write = (patch: Partial<EventAccess>) =>
    onChange(serializeEventAccess({ mode, family, message: rawMessage, ...patch }));

  const copyId = () =>
    navigator.clipboard
      ?.writeText(eventId)
      .then(() => toast({ title: 'Id copiado', description: eventId }))
      .catch(() => undefined);

  return (
    <div className="space-y-3 sm:col-span-2 rounded-md border border-border/50 p-3">
      <div className="flex items-center gap-2">
        <Lock className="w-3.5 h-3.5 text-muted-foreground" />
        <h4 className="text-sm font-semibold">Acceso al evento</h4>
      </div>

      <div className="space-y-1 max-w-md">
        <Label className="text-xs">Quién puede entrar</Label>
        <Select value={mode} onValueChange={(v) => write({ mode: v as EventAccessMode })}>
          <SelectTrigger className="h-8 text-sm">
            {/* Solo la etiqueta en el botón; la línea de ayuda va en el menú y debajo. */}
            <SelectValue>{EVENT_ACCESS_MODES.find((m) => m.id === mode)?.label}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {EVENT_ACCESS_MODES.map((m) => (
              <SelectItem key={m.id} value={m.id}>
                <span className="flex flex-col">
                  <span>{m.label}</span>
                  <span className="text-xs text-muted-foreground">{m.hint}</span>
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          {EVENT_ACCESS_MODES.find((m) => m.id === mode)?.hint}
        </p>
      </div>

      {mode === 'strict' && (
        <div className="flex gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-muted-foreground">
          <TriangleAlert className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
          <span>Quien no haya entrado en Comunica no verá el evento ni sabrá que existe.</span>
        </div>
      )}

      <div className="flex items-center gap-2">
        <Switch
          id={`access-family-${eventId}`}
          checked={family}
          onCheckedChange={(v) => write({ family: v })}
        />
        <Label htmlFor={`access-family-${eventId}`} className="text-xs">
          Cuentan los hijos inscritos
        </Label>
      </div>

      <div className="space-y-1">
        <Label htmlFor={`access-message-${eventId}`} className="text-xs">
          Mensaje para quien no está inscrito (opcional)
        </Label>
        <Textarea
          id={`access-message-${eventId}`}
          className="text-sm min-h-[64px] resize-y"
          maxLength={EVENT_ACCESS_MESSAGE_MAX}
          placeholder="Si no te has inscrito, habla con tu monitor."
          value={rawMessage}
          onChange={(e) => write({ message: e.target.value })}
        />
        <p className="text-right text-xs text-muted-foreground tabular-nums">
          {rawMessage.length}/{EVENT_ACCESS_MESSAGE_MAX}
        </p>
      </div>

      <div className={`text-xs ${restricted ? 'text-muted-foreground' : 'text-muted-foreground/70'}`}>
        Qué inscritos cuentan lo decide <strong>Comunica Tools</strong>: en cada evento de cada
        delegación, Ajustes → «Evento de la MCM App» ={' '}
        <span className="inline-flex items-center gap-1 align-middle">
          <code className="bg-muted px-1 rounded font-mono">{eventId}</code>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-5 w-5"
            title="Copiar el id"
            onClick={copyId}
          >
            <Copy className="w-3 h-3" />
          </Button>
        </span>
        . Sin eso, nadie (salvo admins de la app) podrá entrar.
      </div>
    </div>
  );
}
