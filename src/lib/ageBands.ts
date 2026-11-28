import {
  eligibleResponses,
  getAnswer,
  isAnswered,
  type SurveyQuestion,
  type SurveyResponse,
} from '@/lib/surveys';

// ─────────────────────────────────────────────────────────────────────────────
// Franjas de un número (la edad) para segmentar el análisis de una encuesta.
//
// La app guarda la edad como una `scale` normal (número). Aquí la agrupamos en
// franjas legibles —12–15, 16–17, 18–20…— para filtrar con un clic y comparar
// cómo puntúan mayores y pequeños. Todo puro: los componentes solo pintan.
// ─────────────────────────────────────────────────────────────────────────────

export interface NumericBand {
  key: string;
  label: string;
  min: number;
  max: number;
}

/** ¿Es una pregunta de edad? id `edad*`, o unidad/enunciado que hablan de años. */
export function isAgeQuestion(q: SurveyQuestion): boolean {
  if (q.type !== 'scale') return false;
  if (/^edad|^age/i.test(q.id)) return true;
  if (q.unit && /años|año|years/i.test(q.unit)) return true;
  return /\bedad\b|cu[aá]ntos años/i.test(q.label);
}

/** La primera pregunta de edad de la encuesta (la que segmenta). */
export function findAgeQuestion(questions: SurveyQuestion[]): SurveyQuestion | undefined {
  return questions.find(isAgeQuestion);
}

/**
 * Cortes pensados para el MCM: pre-monitores (≤15), los de 16–17, recién
 * mayores de edad, veinteañeros, jóvenes adultos y el resto.
 */
const AGE_EDGES = [16, 18, 21, 26, 36];

function bandsFromEdges(min: number, max: number, edges: number[]): NumericBand[] {
  const cuts = edges.filter((e) => e > min && e <= max);
  const starts = [min, ...cuts];
  return starts.map((lo, i) => {
    const hi = i < starts.length - 1 ? starts[i + 1] - 1 : max;
    const last = i === starts.length - 1;
    const label = lo === hi ? String(lo) : last && hi - lo > 10 ? `${lo}+` : `${lo}–${hi}`;
    return { key: `${lo}-${hi}`, label, min: lo, max: hi };
  });
}

/** Franjas para una pregunta numérica: de edad si lo es, si no ~6 tramos iguales. */
export function bandsForQuestion(q: SurveyQuestion): NumericBand[] {
  const min = q.min ?? 0;
  const max = q.max ?? 10;
  if (isAgeQuestion(q)) return bandsFromEdges(min, max, AGE_EDGES);
  const span = max - min;
  const width = Math.max(1, Math.ceil((span + 1) / 6));
  const edges: number[] = [];
  for (let e = min + width; e <= max; e += width) edges.push(e);
  return bandsFromEdges(min, max, edges);
}

export function bandOf(v: number, bands: NumericBand[]): NumericBand | undefined {
  return bands.find((b) => v >= b.min && v <= b.max);
}

/** ¿Merece agruparse en franjas al pintar la distribución? (slider con muchos valores) */
export function shouldBin(q: SurveyQuestion): boolean {
  return q.type === 'scale' && q.display === 'slider' && (q.max ?? 10) - (q.min ?? 0) > 12;
}

export function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Valor numérico de una respuesta a la pregunta (o undefined). */
export function numericAnswer(r: SurveyResponse, questionId: string): number | undefined {
  const v = getAnswer(r, questionId);
  return typeof v === 'number' ? v : undefined;
}

// ─── Comparativa por franjas ──────────────────────────────────────────────────

export interface BandCell {
  /** Respuestas de esa franja que contestaron la pregunta (o el elemento). */
  n: number;
  /** Media (estrellas/escala) o % de Sí. null si n = 0. */
  value: number | null;
}

export interface BandRow {
  key: string;
  questionId: string;
  label: string;
  section?: string;
  /** `mean` = media en [scaleMin, scaleMax]; `pct` = % de Sí (0–100). */
  kind: 'mean' | 'pct';
  scaleMin: number;
  scaleMax: number;
  overall: BandCell;
  cells: BandCell[];
  /** Diferencia entre la franja más alta y la más baja (con n ≥ minN), normalizada 0–1. */
  spread: number;
}

function meanCell(nums: number[]): BandCell {
  return { n: nums.length, value: nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null };
}

/**
 * Una fila por cada cosa que se puede puntuar (estrellas, escalas que no son
 * la edad, cada elemento de `ratings`, y el % de Sí de las `yesno`), con su
 * valor por franja. La base de cada fila respeta las rutas (`showIf`).
 */
export function compareByBands(
  questions: SurveyQuestion[],
  responses: SurveyResponse[],
  ageQ: SurveyQuestion,
  bands: NumericBand[],
  minN = 3,
): BandRow[] {
  const bandIdx = (r: SurveyResponse) => {
    const v = numericAnswer(r, ageQ.id);
    if (v === undefined) return -1;
    const b = bandOf(v, bands);
    return b ? bands.indexOf(b) : -1;
  };

  const rows: BandRow[] = [];
  const push = (
    base: Omit<BandRow, 'overall' | 'cells' | 'spread'>,
    pairs: { band: number; value: number }[],
  ) => {
    const overall = meanCell(pairs.map((p) => p.value));
    if (overall.n === 0) return;
    const cells = bands.map((_, i) => meanCell(pairs.filter((p) => p.band === i).map((p) => p.value)));
    const solid = cells.filter((c) => c.n >= minN && c.value != null).map((c) => c.value!);
    const range = base.scaleMax - base.scaleMin || 1;
    const spread = solid.length >= 2 ? (Math.max(...solid) - Math.min(...solid)) / range : 0;
    rows.push({ ...base, overall, cells, spread });
  };

  for (const q of questions) {
    if (q.id === ageQ.id) continue;
    const eligible = eligibleResponses(q, questions, responses);
    if (q.type === 'stars' || q.type === 'scale') {
      const pairs = eligible
        .map((r) => ({ band: bandIdx(r), value: getAnswer(r, q.id) }))
        .filter((p): p is { band: number; value: number } => isAnswered(q, p.value) && typeof p.value === 'number');
      push(
        {
          key: q.id,
          questionId: q.id,
          label: q.label,
          section: q.section,
          kind: 'mean',
          scaleMin: q.type === 'stars' ? 1 : (q.min ?? 0),
          scaleMax: q.type === 'stars' ? 5 : (q.max ?? 10),
        },
        pairs,
      );
    } else if (q.type === 'yesno') {
      const pairs = eligible
        .map((r) => ({ band: bandIdx(r), value: getAnswer(r, q.id) }))
        .filter((p) => typeof p.value === 'boolean')
        .map((p) => ({ band: p.band, value: p.value ? 100 : 0 }));
      push(
        { key: q.id, questionId: q.id, label: q.label, section: q.section, kind: 'pct', scaleMin: 0, scaleMax: 100 },
        pairs,
      );
    } else if (q.type === 'ratings') {
      for (const it of q.items ?? []) {
        const pairs = eligible
          .map((r) => {
            const m = getAnswer(r, q.id);
            const v = m && typeof m === 'object' && !Array.isArray(m) ? (m as Record<string, number>)[it.value] : undefined;
            return { band: bandIdx(r), value: v };
          })
          .filter((p): p is { band: number; value: number } => typeof p.value === 'number' && p.value > 0);
        push(
          {
            key: `${q.id}.${it.value}`,
            questionId: q.id,
            label: it.label,
            section: q.section ?? q.label,
            kind: 'mean',
            scaleMin: 1,
            scaleMax: 5,
          },
          pairs,
        );
      }
    }
  }
  return rows;
}

/** Recuento de respuestas por franja (para el histograma). */
export function bandCounts(responses: SurveyResponse[], ageQ: SurveyQuestion, bands: NumericBand[]) {
  const counts = bands.map(() => 0);
  let withAge = 0;
  const ages: number[] = [];
  for (const r of responses) {
    const v = numericAnswer(r, ageQ.id);
    if (v === undefined) continue;
    withAge++;
    ages.push(v);
    const b = bandOf(v, bands);
    if (b) counts[bands.indexOf(b)]++;
  }
  return { counts, withAge, ages };
}
