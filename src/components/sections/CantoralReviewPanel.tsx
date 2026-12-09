import { useMemo } from 'react';
import { AlertTriangle, Loader2, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { useCantoralReview } from '@/hooks/useCantoralReview';
import { summarizeReviewSongs } from '@/lib/cantoralReview';

interface CantoralReviewPanelProps {
  songs: unknown;
}

function formatSince(ms: number | null): string {
  if (!ms) return '';
  return new Date(ms).toLocaleString('es-ES', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Pestaña **Revisión** de Cantoral: el interruptor (el mismo que hay en la
 * barra lateral) y la lista de lo que verá quien revise la app.
 */
export function CantoralReviewPanel({ songs }: CantoralReviewPanelProps) {
  const review = useCantoralReview(songs);
  const summary = useMemo(() => summarizeReviewSongs(songs, review.tag), [songs, review.tag]);
  const empty = summary.visible === 0;

  return (
    <div className="space-y-4">
      <Card className={review.enabled ? 'border-warning/50' : undefined}>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
          <div className="flex items-start gap-3 min-w-0">
            {review.enabled ? (
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
            ) : (
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
            )}
            <div className="min-w-0">
              <p className="font-medium">
                {review.enabled ? 'Modo revisión ACTIVO' : 'Modo revisión apagado'}
                {review.enabled && review.since && (
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    desde {formatSince(review.since)}
                  </span>
                )}
              </p>
              <p className="text-sm text-muted-foreground">
                {review.enabled
                  ? `MCM Cantoral solo enseña ${summary.visible} de ${summary.total} canciones.`
                  : `Al encenderlo, MCM Cantoral solo enseñará las ${summary.visible} canciones con la etiqueta «${review.tag}».`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {review.busy && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
            <Label htmlFor="cantoral-review" className="cursor-pointer">
              Solo canciones de la Consolación
            </Label>
            <Switch
              id="cantoral-review"
              checked={review.enabled}
              disabled={review.busy || (empty && !review.enabled)}
              onCheckedChange={(v) => void review.setEnabled(v)}
            />
          </div>
        </CardContent>
      </Card>

      <ul className="space-y-1 rounded-lg border border-border/40 bg-muted/30 p-3 text-xs text-muted-foreground">
        <li>
          Para la revisión de las tiendas: así no salen canciones con derechos de terceros.
          En la app <strong>no se ve ningún aviso</strong>; el cantoral simplemente es más corto.
        </li>
        <li>
          Solo afecta a MCM Cantoral (y le apaga el modo Navidad mientras dure). MCM App y{' '}
          <code className="font-mono">songs/data</code> no se tocan.
          Escribe <code className="font-mono">songs/cantoralConfig/data/review</code>.
        </li>
        <li>
          Enciéndelo <strong>antes de sacar la build</strong> que vas a mandar a revisión: la build
          lleva el catálogo dentro y así sale ya filtrado desde el primer segundo.
        </li>
      </ul>

      {empty ? (
        <p className="flex items-center gap-2 text-sm text-warning">
          <AlertTriangle className="h-4 w-4" /> Ninguna canción publicada tiene la etiqueta «{review.tag}»:
          la app se quedaría vacía, así que no se puede encender.
        </p>
      ) : (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">
              Lo que se verá{' '}
              <span className="font-mono text-sm font-normal text-muted-foreground">
                {summary.visible}/{summary.total}
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="divide-y divide-border/40 rounded-md border border-border/40">
              {summary.categories.map((c) => (
                <div key={c.key} className="flex gap-3 px-3 py-2 text-sm">
                  <span className="w-44 shrink-0 truncate font-medium" title={c.title}>
                    {c.title}
                  </span>
                  <span className="min-w-0 flex-1 text-muted-foreground">{c.songs.join(' · ')}</span>
                  <span className="shrink-0 font-mono text-xs text-muted-foreground">{c.songs.length}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
