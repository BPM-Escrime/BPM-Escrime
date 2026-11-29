/**
 * BPM - Escrime - Classement effectif du tableau et progression des matchs
 * Règles pures (#1979, docs/adr/0002), lues par l'écran et le moteur (MCP, sport.ts).
 * Licensed under GPL-3.0
 */
import { MatchStatus } from '../../types';
import type { AdvancementRule, Pool, PoolRanking, TiesAtBar } from '../../types';
import { filterPoolWinners } from '../../utils/poolCalculations';
import { countTableauBouts } from '../../utils/tableauBouts';
import { getTableauAdvancement, tableauAdvancementCut } from '../../utils/customFormulaSettings';
import type { TiedAtBar } from './advancement';
import { poolHeadsCut } from './poolHeads';
import type { getActiveFormula } from '../../utils/customFormulaSettings';
import { rapieresTableauQualifiers, type RapieresTableauMode } from '../rapieres/tableauQualifiers';
import type { TableauMatch } from '../tableau/tableauTypes';
import { filterSplitGroup } from './splitGroups';
import {
  composeEntryRanking,
  drawnEntryRanking,
  entrantQualifiers,
  type TableauEntries,
} from '../formula/directEntries';

export interface MatchProgress {
  done: number;
  total: number;
  label: 'poules' | 'tableau';
}

/** Progression des matchs : poules si elles existent, sinon tableau, sinon null. */
export function computeMatchProgress(
  pools: Pool[],
  tableauMatches: TableauMatch[]
): MatchProgress | null {
  if (pools.length > 0) {
    const total = pools.reduce((s, p) => s + p.matches.length, 0);
    const done = pools.reduce(
      (s, p) => s + p.matches.filter(m => m.status === MatchStatus.FINISHED).length,
      0
    );
    return { done, total, label: 'poules' };
  }
  if (tableauMatches.length > 0) {
    // Exempts hors décompte ; tours suivants comptés même sans tireurs connus (#1817)
    const { done, total } = countTableauBouts(tableauMatches);
    return { done, total, label: 'tableau' };
  }
  return null;
}

export interface TableauRankingOptions {
  /**
   * Épreuve enregistrée en mode spécial rapières, lue comme avant (lecture de compatibilité,
   * docs/adr/0043, F4e : `legacyRapieresRead`) : mode de tableau hérité (`rapieres.tableauMode`).
   * Absent : épreuve ordinaire, la qualification est celle de la formule.
   */
  legacyRapieres?: { mode: RapieresTableauMode | undefined };
  poolWinnersOnly: boolean;
  customFormula: ReturnType<typeof getActiveFormula>;
  /** Qualification du dernier tour vers le tableau, formule v2 (`tableauQualificationOf`) */
  tableauQualification?: AdvancementRule;
  /** Ex aequo à la barre pour ce tableau, prime sur la formule (docs/adr/0040) */
  ties?: TiesAtBar;
  /** Hasard injecté pour le tirage au sort des ex aequo ('draw') */
  random?: () => number;
  /** Ordre du barrage clos (docs/adr/0049) */
  barrageOrder?: readonly string[];
  postPoolSplitCriteria: string | undefined;
  activeSplitGroup: string | null;
  splitOffCompetitionIds: Partial<Record<string, string>> | undefined;
  /**
   * Entrées directes du tableau, ou tableau qui suit un tableau arrêté (docs/adr/0048,
   * `tableauEntriesOf`) : ordre d'entrée en blocs, qualifiés pris selon l'effectif cible
   */
  entries?: TableauEntries;
}

/** Classement effectif pour le tableau (filtré par vainqueurs de poule et/ou groupe actif). */
export function computeEffectiveTableauRanking(
  overallRanking: PoolRanking[],
  pools: Pool[],
  options: TableauRankingOptions
): PoolRanking[] {
  return tableauCut(overallRanking, pools, options).ranking;
}

/**
 * Classement effectif pour le tableau, avec les ex aequo à la barre de qualification au-delà
 * du quota (formule seulement ; docs/adr/0040).
 */
export function tableauCut(
  overallRanking: PoolRanking[],
  pools: Pool[],
  {
    legacyRapieres,
    poolWinnersOnly,
    customFormula,
    tableauQualification,
    ties,
    random,
    barrageOrder,
    postPoolSplitCriteria,
    activeSplitGroup,
    splitOffCompetitionIds,
    entries,
  }: TableauRankingOptions
): { ranking: PoolRanking[]; tiedAtBar: TiedAtBar | null } {
  // Tableau qui suit un tableau arrêté : ses restants (ADR-0048), sinon le classement général
  let ranking = entries?.qualifiers ?? overallRanking;
  let tiedAtBar: TiedAtBar | null = null;
  // Règle de qualification vers le tableau : formule « Autre » (v1), sinon formule v2
  const rule = customFormula ? getTableauAdvancement(customFormula) : tableauQualification;
  const withTies = rule && ties ? { ...rule, ties } : rule;
  if (entries?.plan.qualifierCount !== undefined) {
    // Effectif cible (ADR-0048) : qualifiés = cible − entrées directes présentes, pris dans le
    // classement sans les entrées directes ni les réservés ; coupe à la barre d'ADR-0040
    ({ ranking, tiedAtBar } = tableauAdvancementCut(
      entrantQualifiers(ranking, entries.plan),
      { mode: 'fixed_count', count: entries.plan.qualifierCount, ties },
      random,
      barrageOrder
    ));
  } else if (legacyRapieres && pools.length > 0) {
    // Épreuve du mode spécial : « têtes de poule » de la formule (demi-finales, docs/adr/0043,
    // F4b) ; sinon mode de tableau hérité (`rapieres.tableauMode`, valeur par défaut) : toutes
    // les équipes ou les 4 demi-finalistes (#1441)
    if (withTies?.mode === 'pool_heads') {
      ({ ranking, tiedAtBar } = poolHeadsCut(pools, ranking, withTies.count, {
        ties: withTies.ties,
        random,
        barrageOrder,
      }));
    } else {
      ranking = rapieresTableauQualifiers(pools, ranking, legacyRapieres.mode);
    }
  } else if (poolWinnersOnly && pools.length > 0) {
    ranking = filterPoolWinners(pools, ranking);
  } else if (withTies?.mode === 'pool_heads' && pools.length > 0) {
    // Têtes de poule, puis suivants (docs/adr/0043, F4b) : coupe à la barre sur le dernier rang
    ({ ranking, tiedAtBar } = poolHeadsCut(pools, ranking, withTies.count, {
      ties: withTies.ties,
      random,
      barrageOrder,
    }));
  } else if (customFormula || tableauQualification) {
    // Qualifiés pour le tableau selon la formule (pourcentage, nombre, taille de tableau) :
    // arme « Autre » (v1), sinon formule v2 pour toutes les armes (#2013 R1)
    ({ ranking, tiedAtBar } = tableauAdvancementCut(ranking, withTies, random, barrageOrder));
  }
  // Ordre d'entrée en blocs (ADR-0048) : entrées directes, puis qualifiés (sans les écartés)
  if (entries)
    ranking = composeEntryRanking([
      ...entries.plan.blocks,
      entrantQualifiers(ranking, entries.plan),
    ]);
  // Tableaux séparés : groupe affiché, ou groupes extraits écartés (docs/adr/0024)
  return {
    ranking: filterSplitGroup(
      ranking,
      postPoolSplitCriteria,
      activeSplitGroup,
      splitOffCompetitionIds
    ),
    tiedAtBar,
  };
}

/**
 * Coupe figée par le tableau tiré (docs/adr/0040) : depuis le classement pris avec tous les
 * ex aequo (« all », sur-ensemble de toute coupe), on retire les ex aequo à la barre absents du
 * tableau. On retrouve la coupe retenue à la génération, quel que soit le choix fait alors.
 * Sans ex aequo à la barre ou sans tableau tiré : classement inchangé.
 */
export function rankingOfDrawnTableau(
  cut: { ranking: PoolRanking[]; tiedAtBar: TiedAtBar | null },
  matches: readonly TableauMatch[]
): PoolRanking[] {
  if (!cut.tiedAtBar || matches.length === 0) return cut.ranking;
  const placed = new Set<string>();
  for (const m of matches) {
    if (m.fencerA) placed.add(m.fencerA.id);
    if (m.fencerB) placed.add(m.fencerB.id);
  }
  const left = new Set(cut.tiedAtBar.fencerIds.filter(id => !placed.has(id)));
  return cut.ranking.filter(r => !left.has(r.fencer.id));
}

/**
 * Classement du tableau de l'écran (classement, PDF, résultats ; docs/adr/0040) : tableau tiré,
 * coupe figée par le tableau (`rankingOfDrawnTableau`) ; avant, coupe avec le choix des ex
 * aequo (`options.ties`), sinon la formule.
 */
export function tableauRankingOfScreen(
  overallRanking: PoolRanking[],
  pools: Pool[],
  options: TableauRankingOptions,
  drawnMatches: readonly TableauMatch[]
): PoolRanking[] {
  if (drawnMatches.length === 0) return tableauCut(overallRanking, pools, options).ranking;
  // Tableau à entrées directes : ordre d'entrée relu sur les matchs tirés (ADR-0048)
  if (options.entries) return drawnEntryRanking(drawnMatches, overallRanking);
  return rankingOfDrawnTableau(
    tableauCut(overallRanking, pools, { ...options, ties: 'all' }),
    drawnMatches
  );
}
