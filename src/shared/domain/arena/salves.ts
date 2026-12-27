/**
 * BPM - Escrime - Salves du Sabre Laser (#2522, docs/adr/0056) : compteur par tireur sur le
 * combat, sans effet sur le score. Fonctions pures (docs/adr/0002). Copie côté tablette :
 * `salveButtonVisible` / `validateSalve` de src/remote/js/refereeScoring.js (test d'égalité).
 * Licensed under GPL-3.0
 */

/** Compte maximal de salves par tireur et par combat */
export const MAX_SALVES = 999;

/** État du combat utile à la règle */
export interface SalveContext {
  /** Serveur d'entraînement (Mode Club compris) */
  trainingMode: boolean;
  /** Réglage du poste `laserSalveCompetition` ; lu hors entraînement, absent = éteint */
  competitionEnabled?: boolean;
  /** Sabre Laser ; absent = non vérifié (le serveur ne connaît pas toujours l'arme du combat) */
  laserSabre?: boolean;
  hasMatch: boolean;
  matchStatus?: string;
}

export type SalveVerdict = { ok: true } | { ok: false; reason: 'not_allowed' | 'not_started' };

/**
 * Une salve peut-elle être comptée ? Sabre Laser, combat commencé et non terminé ; en compétition,
 * seulement si le réglage est allumé
 */
export function salveAllowed(c: SalveContext): SalveVerdict {
  const enabled = c.trainingMode || c.competitionEnabled === true;
  if (!enabled || c.laserSabre === false || !c.hasMatch) {
    return { ok: false, reason: 'not_allowed' };
  }
  if (c.matchStatus === 'not_started') return { ok: false, reason: 'not_started' };
  if (c.matchStatus === 'finished') return { ok: false, reason: 'not_allowed' };
  return { ok: true };
}

/** Compte normalisé : entier de 0 à MAX_SALVES, sinon undefined (valeur écartée) */
export function salveCount(n: unknown): number | undefined {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= MAX_SALVES ? n : undefined;
}

/** Compte après une salve, plafonné */
export function nextSalveCount(current: unknown): number {
  return Math.min((salveCount(current) ?? 0) + 1, MAX_SALVES);
}

/** Salves d'un combat terminé à garder : les deux côtés, seulement si au moins une est comptée */
export function finishedSalves(
  a: unknown,
  b: unknown
): { salvesA: number; salvesB: number } | null {
  const sa = salveCount(a) ?? 0;
  const sb = salveCount(b) ?? 0;
  return sa || sb ? { salvesA: sa, salvesB: sb } : null;
}

/** Total des salves d'une séance d'entraînement (les deux côtés de chaque combat) */
export function sessionSalvesTotal(
  records: readonly { salvesA?: number; salvesB?: number }[]
): number {
  return records.reduce(
    (n, r) => n + (salveCount(r.salvesA) ?? 0) + (salveCount(r.salvesB) ?? 0),
    0
  );
}
