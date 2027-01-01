/**
 * BPM - Escrime - Moyennes et retrait des extrêmes, sans arrondi intermédiaire (docs/adr/0087).
 * Licensed under GPL-3.0
 */

export function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function isValidMark(value: number | null, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max;
}

/** Note multiple du pas ; pas absent : note libre. */
export function fitsStep(value: number, step: number | undefined): boolean {
  if (step === undefined) return true;
  const steps = value / step;
  return Math.abs(steps - Math.round(steps)) < 1e-9;
}

/** Au-delà, les notes d'un critère ne tiennent plus en une rangée de boutons. */
export const MAX_CHOICES = 21;

/** Notes de 0 au maximum, au pas donné ; `null` : trop nombreuses, la saisie est libre. */
export function stepChoices(max: number, step: number): readonly number[] | null {
  const count = Math.floor(max / step + 1e-9) + 1;
  if (count > MAX_CHOICES) return null;
  // Arrondi du seul produit : 3 × 0,1 doit rendre 0,3
  return Array.from({ length: count }, (_, i) => Number((i * step).toFixed(9)));
}

/** Écarte une plus haute et une plus basse note (indices, stable) ; rien sous `minCount`. */
export function extremeIndexes(values: readonly number[], minCount: number): readonly number[] {
  if (values.length < Math.max(3, minCount)) return [];
  let lo = 0;
  let hi = 0;
  values.forEach((v, i) => {
    if (v < values[lo]) lo = i;
    if (v > values[hi]) hi = i;
  });
  return lo === hi ? [] : [lo, hi];
}

export function sumPenalties(decisions: readonly { points: number; eliminated?: boolean }[]) {
  return {
    points: decisions.reduce((a, d) => a + (d.eliminated ? 0 : d.points), 0),
    eliminated: decisions.some(d => d.eliminated === true),
  };
}
