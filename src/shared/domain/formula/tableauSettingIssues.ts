/**
 * BPM - Escrime - Remarques des réglages de la phase tableau (extrait de formulaV2Operations) :
 * places tirées (docs/adr/0046), bornes du tirage par paires (docs/adr/0045), consolante
 * (docs/adr/0078). Domaine pur.
 * Licensed under GPL-3.0
 */
import {
  TABLEAU_PLACES_UP_TO,
  type FormulaPhaseV2,
  type SplitPhase,
  type TableauPhase,
} from './formulaV2';
import { isTableauDrawBound } from '../tableau/tableauDraw';
import {
  PLATE_ENTRANTS,
  isPlateSettings,
  takesFirstRoundLosers,
  takesPoolEliminated,
} from '../tableau/plateSettings';

/**
 * Réglage `plate` reçu par setPhase : null retire la consolante ; un objet est gardé tel quel,
 * sa forme et sa place sont jugées par plateIssue. 'invalid' : ni objet ni null.
 */
export function readPlatePatch(plate: unknown): TableauPhase['plate'] | null | 'invalid' {
  if (plate === null) return null;
  if (!plate || typeof plate !== 'object' || Array.isArray(plate)) return 'invalid';
  return plate as TableauPhase['plate'];
}

/** Message du refus d'une valeur qui n'est ni un objet ni null */
export const PLATE_PATCH_HINT = `« plate » attend { entrants: ${PLATE_ENTRANTS.join(' | ')}, thirdPlace } (ou null : aucune)`;

/**
 * Forme du réglage, puis place du tableau dans la formule. Éliminés des poules : un tour de
 * poules juste avant le tableau (début d'une branche admis : la scission suit le tour). Perdants
 * du premier tour : sans « toutes les places », qui les fait déjà jouer. Ni sur un tableau
 * arrêté, ni sur le tableau qui le suit. null : réglage admis ou absent.
 */
export function plateIssue(
  phases: FormulaPhaseV2[],
  t: TableauPhase,
  inBranch: boolean
): string | null {
  if (t.plate === undefined) return null;
  if (!isPlateSettings(t.plate))
    return `consolante : entrants ${PLATE_ENTRANTS.join(' | ')} et petite finale (booléen) attendus`;
  if (t.stopAt) return 'consolante : refusée sur un tableau arrêté';
  const at = phases.indexOf(t);
  if (phases.slice(0, at).some(p => p.kind === 'tableau' && !!p.stopAt))
    return 'consolante : refusée sur le tableau qui suit un tableau arrêté';
  if (takesFirstRoundLosers(t.plate) && t.allPlaces)
    return 'consolante des perdants du premier tour : sans « toutes les places », qui les fait déjà jouer';
  const prev = phases[at - 1];
  if (takesPoolEliminated(t.plate) && !(prev ? prev.kind === 'pool' : inBranch))
    return 'consolante des éliminés des poules : un tour de poules juste avant le tableau';
  return null;
}

/**
 * Consolante d'un tableau de branche jugée avec les phases qui précèdent la scission (tour de
 * poules juste avant, tableau arrêté avant) : ce que la branche seule admet en début de branche.
 * Messages préfixés par la branche ; une remarque déjà donnée par la branche seule n'est pas
 * répétée (docs/adr/0078).
 */
export function branchPlateIssues(phases: FormulaPhaseV2[], split: SplitPhase): string[] {
  const before = phases.slice(0, phases.indexOf(split));
  return split.branches.flatMap((b, i) =>
    b.phases
      .filter((p): p is TableauPhase => p.kind === 'tableau')
      .flatMap(t => {
        const issue = plateIssue([...before, ...b.phases], t, false);
        return issue && !plateIssue(b.phases, t, true)
          ? [`branche « ${(b.label ?? '').trim() || i + 1} » : tableau : ${issue}`]
          : [];
      })
  );
}

/**
 * Places tirées (docs/adr/0046) : `placesUpTo` parmi 4, 8… 256, et avec « toutes les places »
 * seulement ; null : réglage admis ou absent
 */
export function placesUpToIssue(t: TableauPhase): string | null {
  if (t.placesUpTo === undefined) return null;
  if (!(TABLEAU_PLACES_UP_TO as readonly number[]).includes(t.placesUpTo))
    return `places tirées jusqu’à ${t.placesUpTo} : ${TABLEAU_PLACES_UP_TO.join(', ')} attendu`;
  if (!t.allPlaces) return 'places tirées jusqu’à N : avec « toutes les places » seulement';
  return null;
}

/**
 * Bornes du tirage par paires (docs/adr/0045, amendée le 2026-11-28) : `drawHeads` et
 * `drawUpTo` entiers ≥ 0, lus avec `draw: 'pairs'` seulement ; null : réglage admis ou absent
 */
export function drawBoundsIssue(t: TableauPhase): string | null {
  const set = (['drawHeads', 'drawUpTo'] as const).filter(k => t[k] !== undefined);
  if (set.length === 0) return null;
  const bad = set.find(k => !isTableauDrawBound(t[k]));
  if (bad) return `« ${bad} » : entier ≥ 0 attendu (${String(t[bad])})`;
  if (t.draw !== 'pairs') return `« ${set.join(' », « ')} » : avec le tirage par paires seulement`;
  return null;
}
