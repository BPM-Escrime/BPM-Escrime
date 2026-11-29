/**
 * BPM - Escrime - Briques des modèles fédéraux (docs/adr/0047) : tour de poules, tableau,
 * formule v2 et règle de rencontre des épreuves par équipes en relais FIE. Les valeurs
 * réglementaires restent dans les fichiers de chaque source et saison. Domaine pur.
 * Licensed under GPL-3.0
 */

import type { AdvancementRule } from '../../../types';
import type {
  FormulaV2,
  PoolRoundPhase,
  TableauPhase,
  TeamMatchRule,
  FormulaPhaseV2,
} from '../formulaV2';
import type { TeamEntryRankingRule } from '../../teams/teamEntryRanking';
import type { TemplateValidation } from '../formulaTemplate';

/** Chrono d'un match de poule, d'une période de tableau ou d'un relais : 3 minutes */
export const THREE_MINUTES = 180;

/** Un modèle fédéral naît « à valider » (docs/adr/0047) */
export const TO_VALIDATE: TemplateValidation = Object.freeze({ status: 'to_validate' as const });

/** Tour de poules unique, ordre des matchs FIE */
export function poolRound(o: {
  sizeMin: number;
  sizeMax: number;
  maxScore: number;
  qualification: AdvancementRule;
  timerSeconds?: number;
}): PoolRoundPhase {
  return {
    kind: 'pool',
    id: 'pool-1',
    sizeMin: o.sizeMin,
    sizeMax: o.sizeMax,
    maxScore: o.maxScore,
    timerSeconds: o.timerSeconds ?? THREE_MINUTES,
    qualification: o.qualification,
    seeding: 'previous_round',
    boutOrder: 'fie',
  };
}

/**
 * Tableau d'élimination directe ; tirage strict, sans petite finale, sauf réglage contraire ;
 * `id` : identifiant de la phase (« tableau » par défaut ; plusieurs tableaux, docs/adr/0048)
 */
export function tableau(
  o: { maxScore: number } & Partial<Omit<TableauPhase, 'kind'>>
): TableauPhase {
  return {
    kind: 'tableau',
    id: 'tableau',
    timerSeconds: THREE_MINUTES,
    thirdPlace: false,
    allPlaces: false,
    ...o,
  };
}

/** Formule v2 ; épreuve par équipes : règle de rencontre et rang calculé des équipes */
export function formulaV2(
  phases: FormulaPhaseV2[],
  team?: { teamMatch: TeamMatchRule; teamEntryRanking: TeamEntryRankingRule }
): FormulaV2 {
  return {
    version: 2,
    phases,
    general: team ? { teamMatch: team.teamMatch, teamEntryRanking: team.teamEntryRanking } : {},
  };
}

/** Relais FIE (o.97, o.99) : 3 titulaires, palier de 5 touches (9 relais, 45 touches) */
export function fieRelay(reserves: number): TeamMatchRule {
  return { starters: 3, reserves, relayStep: 5, relayOrder: 'fie' };
}

/** Cible d'une rencontre en relais FIE à 3 titulaires : 5 × 9 = 45 touches */
export const RELAY_TARGET = 45;
