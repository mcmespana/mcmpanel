import { useMemo, useState } from 'react';
import { Cake, ArrowUpDown, Info } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  bandCounts,
  compareByBands,
  median,
  type BandCell,
  type BandRow,
  type NumericBand,
} from '@/lib/ageBands';
import type { SurveyQuestion, SurveyResponse } from '@/lib/surveys';

const MIN_N = 3;

/**
 * «Por edades»: cuánta gente hay en cada franja y cómo puntúa cada franja cada
 * pregunta. Clic en una franja = filtrar todo el análisis por ella (otro clic
 * la quita). Las celdas van en un degradado rojo → verde sobre la escala de la
 * pregunta, así que de un vistazo se ve dónde mayores y pequeños no opinan
 * igual. `responses` llega ya filtrado por todo MENOS la edad.
 */
export function AgeInsights({
  ageQuestion,
  bands,
  responses,
  questions,
  activeBand,
  onSelectBand,
}: {
  ageQuestion: SurveyQuestion;
  bands: NumericBand[];
  responses: SurveyResponse[];
  questions: SurveyQuestion[];
  activeBand: string | null;
  onSelectBand: (band: NumericBand | null) => void;
}) {
  const [sortBySpread, setSortBySpread] = useState(false);
  const { counts, withAge, ages } = useMemo(
    () => bandCounts(responses, ageQuestion, bands),
    [responses, ageQuestion, bands],
  );
  const rows = useMemo(
    () => compareByBands(questions, responses, ageQuestion, bands, MIN_N),
    [questions, responses, ageQuestion, bands],
  );
  const sorted = useMemo(
    () => (sortBySpread ? [...rows].sort((a, b) => b.spread - a.spread) : rows),
    [rows, sortBySpread],
  );

  const maxCount = Math.max(1, ...counts);
  const mean = ages.length ? ages.reduce((a, b) => a + b, 0) / ages.length : 0;
  const unit = ageQuestion.unit ?? 'años';
  const visibleBands = bands.map((b, i) => ({ b, i })).filter(({ i }) => counts[i] > 0);

  return (
    <Card className="border-primary/30 bg-card/50">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <Cake className="h-4 w-4 text-primary" />
          <CardTitle className="text-sm font-semibold">Por edades</CardTitle>
          <span className="text-xs text-muted-foreground">
            {withAge} de {responses.length} dijeron su edad
          </span>
          {ages.length > 0 && (
            <div className="ml-auto flex gap-1.5">
              <Badge variant="outline" className="font-mono text-[10px]">
                media {mean.toFixed(1)}
              </Badge>
              <Badge variant="outline" className="font-mono text-[10px]">
                mediana {median(ages)}
              </Badge>
              <Badge variant="outline" className="font-mono text-[10px]">
                {Math.min(...ages)}–{Math.max(...ages)} {unit}
              </Badge>
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {withAge === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            Todavía nadie ha contestado la edad (o lo hicieron con una versión sin la pregunta).
          </p>
        ) : (
          <>
            {/* Histograma clicable */}
            <div>
              <p className="mb-2 text-[11px] text-muted-foreground">
                Pulsa una franja para ver solo sus respuestas en todo el análisis.
              </p>
              <div className="flex h-36 items-end gap-2">
                {bands.map((b, i) => {
                  const active = activeBand === b.key;
                  const dim = activeBand != null && !active;
                  const pct = withAge ? Math.round((counts[i] / withAge) * 100) : 0;
                  return (
                    <button
                      key={b.key}
                      type="button"
                      onClick={() => onSelectBand(active ? null : b)}
                      disabled={counts[i] === 0}
                      className={cn(
                        'group flex h-full flex-1 flex-col items-center justify-end gap-1 rounded-md px-0.5 pb-0.5 transition-colors',
                        counts[i] > 0 && 'hover:bg-muted/40',
                        active && 'bg-primary/10 ring-1 ring-primary/50',
                      )}
                      title={`${b.label} ${unit}: ${counts[i]} (${pct}%)`}
                    >
                      <span className="font-mono text-[11px] font-semibold">{counts[i] || ''}</span>
                      <div
                        className={cn('w-full rounded-t-md transition-all', dim ? 'opacity-30' : 'opacity-100')}
                        style={{
                          height: `${Math.max(counts[i] ? 6 : 2, (counts[i] / maxCount) * 100)}%`,
                          background: counts[i]
                            ? 'linear-gradient(180deg, hsl(197 89% 61%), hsl(197 89% 61% / 0.45))'
                            : 'hsl(var(--muted))',
                        }}
                      />
                      <span
                        className={cn(
                          'whitespace-nowrap text-[11px] font-medium tabular-nums',
                          active ? 'text-primary' : 'text-muted-foreground',
                        )}
                      >
                        {b.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Comparativa */}
            {rows.length > 0 && visibleBands.length >= 1 && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs font-semibold">¿Cómo lo ve cada edad?</p>
                  <button
                    type="button"
                    onClick={() => setSortBySpread((v) => !v)}
                    className={cn(
                      'ml-auto inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition-colors',
                      sortBySpread
                        ? 'border-primary/40 bg-primary/10 text-primary'
                        : 'border-border/50 text-muted-foreground hover:text-foreground',
                    )}
                    title="Primero las preguntas en las que más se diferencian las franjas"
                  >
                    <ArrowUpDown className="h-3 w-3" />
                    {sortBySpread ? 'Ordenado por diferencia' : 'Ordenar por diferencia'}
                  </button>
                </div>
                <div className="overflow-x-auto rounded-md border border-border/50">
                  <table className="w-full min-w-[520px] border-collapse text-xs">
                    <thead>
                      <tr className="bg-muted/30">
                        <th className="sticky left-0 z-[1] bg-card px-3 py-2 text-left font-medium text-muted-foreground">
                          Pregunta
                        </th>
                        <th className="px-2 py-2 text-center font-medium text-muted-foreground">Todos</th>
                        {visibleBands.map(({ b, i }) => (
                          <th key={b.key} className="px-1 py-1 text-center">
                            <button
                              type="button"
                              onClick={() => onSelectBand(activeBand === b.key ? null : b)}
                              className={cn(
                                'w-full rounded px-1.5 py-1 font-semibold tabular-nums transition-colors hover:bg-muted/50',
                                activeBand === b.key && 'bg-primary/15 text-primary',
                              )}
                            >
                              {b.label}
                              <span className="block text-[10px] font-normal text-muted-foreground">n={counts[i]}</span>
                            </button>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {sorted.map((row, ri) => {
                        const showSection = !sortBySpread && row.section && row.section !== sorted[ri - 1]?.section;
                        return [
                          showSection ? (
                            <tr key={`${row.key}-s`}>
                              <td
                                colSpan={visibleBands.length + 2}
                                className="bg-muted/10 px-3 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground"
                              >
                                {row.section}
                              </td>
                            </tr>
                          ) : null,
                          <tr key={row.key} className="border-t border-border/30">
                            <td className="sticky left-0 z-[1] max-w-[260px] bg-card px-3 py-1.5">
                              <span className="line-clamp-2 leading-snug" title={row.label}>
                                {row.label}
                              </span>
                              {sortBySpread && row.spread > 0 && (
                                <span className="text-[10px] text-muted-foreground">
                                  diferencia {Math.round(row.spread * 100)}%
                                </span>
                              )}
                            </td>
                            <ScoreCell row={row} cell={row.overall} strong />
                            {visibleBands.map(({ b, i }) => (
                              <ScoreCell key={b.key} row={row} cell={row.cells[i]} />
                            ))}
                          </tr>,
                        ];
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="flex items-start gap-1 text-[10px] text-muted-foreground">
                  <Info className="mt-px h-3 w-3 flex-shrink-0" />
                  Media de cada franja sobre la escala de la pregunta (estrellas 1–5, escalas min–max); en las de Sí/No,
                  % de Sí. Color de rojo (bajo) a verde (alto). Con menos de {MIN_N} respuestas la celda sale atenuada:
                  no te fíes de ella.
                </p>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function ScoreCell({ row, cell, strong }: { row: BandRow; cell: BandCell; strong?: boolean }) {
  if (cell.value == null) {
    return <td className="px-2 py-1.5 text-center text-muted-foreground/40">—</td>;
  }
  const t = Math.min(1, Math.max(0, (cell.value - row.scaleMin) / (row.scaleMax - row.scaleMin || 1)));
  const hue = Math.round(t * 130); // 0 rojo → 130 verde
  const weak = cell.n < MIN_N;
  const text = row.kind === 'pct' ? `${Math.round(cell.value)}%` : cell.value.toFixed(1);
  return (
    <td className="px-1 py-1 text-center">
      <div
        className={cn(
          'rounded px-1.5 py-1 font-mono tabular-nums',
          strong ? 'font-bold' : 'font-semibold',
          weak && 'opacity-40',
        )}
        style={{ backgroundColor: `hsl(${hue} 70% 45% / ${strong ? 0.28 : 0.22})` }}
        title={`n=${cell.n}${weak ? ' · pocas respuestas' : ''}`}
      >
        {text}
      </div>
    </td>
  );
}
