/**
 * BPM - Escrime - Formule v2 : arbre de phases pour toutes les armes (#2013 étape C, ADR-0036)
 * Clé `CompetitionSettings.formula`. Sans migration de schéma : une épreuve qui n'a pas encore de
 * formule v2 la reçoit à la lecture (`formulaOf`), construite depuis ses réglages plats (épée…
 * Sabre Laser) ou depuis `customFormula` v1 (arme « Autre »). Les réglages plats restent écrits
 * par dérivation (`flatSettingsOf`) tant que des lecteurs plats existent. Domaine pur.
 * Licensed under GPL-3.0
 */

import {
  AdvancementRule,
  Category,
  CompetitionSettings,
  CustomDEConfig,
  CustomFormulaConfig,
  CustomPoolRoundConfig,
  CustomScoringConfig,
  FormulaPhaseNode,
  Gender,
  PoolBoutOrder,
  PostPoolSplitCriteria,
  QuestPhaseConfig,
  Weapon,
} from '../../types';
import { allowsVictoryTieBreak } from '../../utils/tieBreak';
import { createDefaultCustomFormula } from '../../utils/tournamentTemplates';
import { draftFromSettings, effectivePoolRounds } from './formulaDraft';
import { normalizeCustomFormula } from './formulaFrieze';
import { isWavesOrder } from '../pools/waves';
import { normalizeRankingFilterKeys, type RankingFilterKey } from '../ranking/rankingFilters';
import type { RapieresTableauMode } from '../rapieres/tableauQualifiers';
import { isLegacyRapieres, legacyRapieresFormula } from './rapieresFormula';
import type { TeamEntryRankingRule } from '../teams/teamEntryRanking';
import {
  isTableauDrawBound,
  tableauDrawModeOf,
  type TableauDrawBounds,
  type TableauDrawMode,
} from '../tableau/tableauDraw';
import { isPlateSettings, type PlateSettings } from '../tableau/plateSettings';

/** Réglages v1 non exécutés, gardés pour l'aller-retour avec `customFormula` (retirés à la 3.0) */
export type LegacyPoolSettings = Pick<
  CustomPoolRoundConfig,
  'balanced' | 'seeding' | 'separation' | 'rankingCriteria'
>;
export type LegacyTableauSettings = Pick<
  CustomDEConfig,
  'placesToFence' | 'bracketSizeOverride' | 'fifthPlaceMatch'
>;

/**
 * Répartition d'un tour de poules : serpentin (défaut), par niveau déclaré (binômes,
 * docs/adr/0043) ou par rang, une poule par bloc de rangs consécutifs (2ᵉ tour et suivants,
 * ou premier tour d'une branche de scission et de l'épreuve fille, docs/adr/0081)
 */
export type PoolDistribution = 'serpentine' | 'byLevel' | 'byRank';

/** Ordre des relais d'une rencontre par équipes : FIE o.99.3 (3 titulaires) ou rotation (ADR-0044) */
export type TeamRelayOrder = 'fie' | 'rotation';

/**
 * Règle de rencontre d'une épreuve par équipes en relais FIE (ADR-0044) : titulaires (2 à 4),
 * remplaçants (0 à 2), palier en touches, ordre des relais ('fie' à 3 titulaires seulement),
 * nombre de relais (1 à 16 ; absent : `starters²`, ADR-0044 amendée le 2026-12-11, #2667).
 * Cible d'une rencontre : `relayStep × relayCount`. Lue par `teamMatchRuleOf`
 * (shared/domain/teams/teamMatchRule).
 */
export interface TeamMatchRule {
  starters: number;
  reserves: number;
  relayStep: number;
  relayOrder: TeamRelayOrder;
  /** Nombre de relais (« matchs à suivre ») ; absent : `starters²` (rejeu identique) */
  relayCount?: number;
}

/** Entrée (ADR-0043) : individuelle ou en binômes ; `levels` : du plus faible (niveau 1) au plus fort */
export type FormulaEntry = { kind: 'individual' } | { kind: 'team'; size: 2; levels: string[] };

/**
 * Entrée directe à une phase (docs/adr/0048) : tireurs (ou équipes) qui commencent l'épreuve à
 * cette phase. `from: 'initial'` : plage de places dans l'ordre d'entrée de l'épreuve (place 1 =
 * premier de l'ordre d'entrée, non la valeur du classement), ou intervalle de numéros de série
 * (`serials`, docs/adr/0082) ; sinon identifiant d'une phase antérieure, plage de son
 * classement. `ranks.to` absent : jusqu'au dernier ; `ranks.fill` : jusqu'à l'effectif cible
 * (docs/adr/0082).
 */
export interface DirectEntry {
  from: string;
  /** Plage de places ; absente avec `serials` */
  ranks?: {
    from: number;
    to?: number;
    /**
     * Entrée `from: <phase>` (docs/adr/0082) : autant de places qu'il en manque pour atteindre le
     * `target` de la phase, après les entrées `initial` présentes et les restants du tableau
     * arrêté qui la précède ; sans `to`
     */
    fill?: boolean;
  };
  /**
   * Entrée `from: 'initial'` (docs/adr/0082) : tireurs dont le numéro de série (`ranking`) est
   * dans l'intervalle, bornes comprises ; non classés exclus. À la place de `ranks`
   */
  serials?: { from?: number; to?: number };
  /** Avec `serials` : au plus `count` tireurs, les premiers de l'ordre d'entrée de l'épreuve */
  count?: number;
  /**
   * Entrée `from: <phase>` (docs/adr/0049) : départage des ex aequo à cheval sur la borne de fin
   * (`ranks.to`) ; absent : coupe par position
   */
  ties?: 'initial_ranking' | 'barrage';
}

/** Source « rang d'entrée de l'épreuve » d'une entrée directe (docs/adr/0048) */
export const ENTRY_FROM_INITIAL = 'initial';

/**
 * Réglages d'entrée d'un tour de poules ou d'un tableau (docs/adr/0048) : entrées directes et
 * effectif cible. `target` : effectif que la phase réunit ; qualifiés pris dans la phase
 * précédente = `target` − entrées directes présentes.
 */
export interface PhaseEntrySettings {
  entries?: DirectEntry[];
  target?: number;
}

/** Classement de clôture d'un tour de poules (#2735) */
export type PoolRoundRanking = 'round' | 'cumulative';

export interface PoolRoundPhase extends PhaseEntrySettings {
  kind: 'pool';
  id: string;
  label?: string;
  sizeMin: number;
  sizeMax: number;
  maxScore: number;
  timerSeconds: number;
  /** Barème à zones (arme « Autre ») */
  scoring?: CustomScoringConfig;
  /** Vers la phase suivante */
  qualification: AdvancementRule;
  /** Répartition du tour (Q4) : classement du tour précédent (défaut) ou cumul des tours */
  seeding: 'previous_round' | 'cumulative';
  /**
   * Classement de clôture du tour (#2735, ADR-0036) : tour seul (défaut, absent) ou cumul des tours
   * joués. Il donne la coupe, le classement général, l'entrée au tableau et le classement final.
   */
  ranking?: PoolRoundRanking;
  /** Ordre des matchs : FIE, libre, ou en vagues (réglage avancé, docs/adr/0043) */
  boutOrder: PoolBoutOrder;
  /**
   * Pistes par poule (docs/adr/0074) : poule dédoublée sur N pistes à la fois, 1 à 4 ; absent : 1.
   * Défaut du tour ; la préparation peut le changer poule par poule. Exclu avec l'ordre en vagues.
   */
  stripsPerPool?: number;
  /** Répartition (réglage expert, ADR-0043, ADR-0081) : serpentin (défaut, absent), par niveau ou par rang */
  distribution?: PoolDistribution;
  /**
   * Abandon pendant ce tour d'un tireur issu d'une phase antérieure (RS FFE : tireur issu de la
   * qualificative) : classé à la dernière place des tireurs de la phase, au classement final
   * (docs/adr/0083). Réglage expert ; absent : classement générique. Refusé sur un tour sans
   * phase de combat avant lui et en équipes.
   */
  abandonLast?: boolean;
  /** Épreuve par équipes : surcharge de la règle de rencontre, champ par champ (ADR-0044) */
  teamMatch?: Partial<TeamMatchRule>;
  legacy?: LegacyPoolSettings;
}

export interface QuestPhase {
  kind: 'quest';
  id: string;
  config: QuestPhaseConfig;
}

export interface TableauPhase extends PhaseEntrySettings {
  kind: 'tableau';
  id: string;
  label?: string;
  maxScore: number;
  timerSeconds: number;
  thirdPlace: boolean;
  allPlaces: boolean;
  /**
   * Dernière place tirée en « toutes les places » (docs/adr/0046) : 4, 8, 16… 256 ; lue avec
   * `allPlaces` seulement. Absente : toutes les places. Réglage de structure, figé une fois le
   * tableau tiré (S6). Aucun réglage plat ne la porte.
   */
  placesUpTo?: number;
  scoring?: CustomScoringConfig;
  /** Étape D : tableau arrêté quand il reste N tireurs (tableau intercalé) */
  stopAt?: number;
  /**
   * Mode de tirage du tableau (docs/adr/0045) : strict (absent), par paires, par groupes ou
   * intégral ; réglage de structure, figé une fois le tableau tiré (S6). Aucun réglage plat ne
   * le porte.
   */
  draw?: TableauDrawMode;
  /**
   * Tirage par paires (docs/adr/0045, amendée le 2026-11-28) : nombre de rangs placés avant les
   * paires (0 par défaut ; 4 pour la Coupe du monde par équipes, o.102.1). Lu avec
   * `draw: 'pairs'` seulement ; figé une fois le tableau tiré (S6).
   */
  drawHeads?: number;
  /**
   * Tirage par paires : dernier rang tiré par paires, placement strict au-delà (16 pour le
   * tableau de 64, o.87.2) ; absent : jusqu'au dernier qualifié. Lu avec `draw: 'pairs'`
   * seulement ; figé une fois le tableau tiré (S6).
   */
  drawUpTo?: number;
  /** Épreuve par équipes : surcharge de la règle de rencontre, champ par champ (ADR-0044) */
  teamMatch?: Partial<TeamMatchRule>;
  /**
   * Consolante (docs/adr/0078) : tableau à part pour les éliminés des poules, les perdants du
   * premier tour, ou les deux ; classement à part. Réglage de structure, figé une fois le
   * tableau tiré (S6). Refusée en équipes, sur un tableau arrêté et sur le tableau qui le suit.
   */
  plate?: PlateSettings;
  legacy?: LegacyTableauSettings;
}

/** Critère de répartition d'une scission (ADR-0039) */
export type SplitCriterion = 'gender' | 'category' | 'rank' | 'manual';

/** Branche d'une scission : devient une compétition fille (ADR-0039) */
export interface SplitBranch {
  /** « Tableau A », « N1 », « Dames », « V1 »… : titre de la fille, libellé GREG */
  label: string;
  /** Formule de la branche : poules et / ou tableau (sans scission ni Tour Quest) */
  phases: FormulaPhaseV2[];
  /** Critère gender */
  gender?: Gender;
  /** Critère category : une ou plusieurs */
  categories?: Category[];
  /** Critère rank : fixed_count ou percentage ; absent = le reste */
  take?: AdvancementRule;
  /**
   * Branche réduite à un tableau restée dans l'épreuve (étape E3) : critère sexe seulement, et
   * toutes les branches ou aucune (compétition couplée) ; tableaux séparés (`groupTableaux`,
   * ADR-0024)
   */
  stayInCompetition?: boolean;
}

/** Étape E : scission, toujours en dernière phase ; chaque branche est une suite de phases */
export interface SplitPhase {
  kind: 'split';
  id: string;
  criterion: SplitCriterion;
  branches: SplitBranch[];
}

export type FormulaPhaseV2 = PoolRoundPhase | QuestPhase | TableauPhase | SplitPhase;

export interface FormulaV2 {
  version: 2;
  /** Dans l'ordre ; l'appel et le classement final sont implicites */
  phases: FormulaPhaseV2[];
  general: {
    /** Repos entre périodes (armes modernes) ; absent : défaut de 60 s */
    restTimeSeconds?: number;
    /** Arme « Autre » : règles des armes modernes ou du Sabre Laser */
    ruleSet?: 'modern' | 'laser';
    /**
     * Ancienne forme de la compétition couplée, relue comme une scission par sexe dont les
     * branches restent dans l'épreuve (`coupledFormula`, ADR-0039 étape E3) ; gardée seulement
     * quand cette scission n'a pas sa place (Tour Quest, pas de tour de poules avant le tableau)
     */
    postPoolSplitCriteria?: PostPoolSplitCriteria;
    /** Entrée (réglage expert, ADR-0043) ; absente : individuelle */
    entry?: FormulaEntry;
    /**
     * Filtres du classement final affiché (réglage expert, ADR-0043, F4d) : critères proposés à
     * l'écran, aux PDF et au CSV ; absents : aucun filtre. Un affichage, pas une compétition fille.
     */
    rankingFilters?: RankingFilterKey[];
    /**
     * Égalité en fin de temps tranchée par un vainqueur désigné (tirage au sort avant la minute
     * supplémentaire, ou V manuel ; docs/adr/0043, F4e). Épée, fleuret, sabre et Sabre Laser
     * l'ont toujours ; ce réglage l'ouvre à l'arme « Autre ». Absent : selon l'arme.
     */
    tieBreakByVictory?: boolean;
    /**
     * Règle de rencontre d'une épreuve par équipes en relais FIE (ADR-0044) ; lue seulement si
     * l'épreuve est par équipes. Présente : la formule de l'épreuve par équipes fait foi (poules,
     * qualification, tableau) ; absente : formule « individuelle » enregistrée avant G0, relue
     * avec la règle des réglages d'épreuve et une poule unique.
     */
    teamMatch?: TeamMatchRule;
    /**
     * Rang calculé d'une équipe sans rang saisi (ADR-0044, amendée le 2026-11-28) : `'bpm'`
     * (absent : somme des classements des titulaires, règle de G0), `'ffe'` (RS FFE 9.2.1 :
     * total des trois meilleurs numéros de série) ou `'entered'` (FIE : pas de rang calculé).
     */
    teamEntryRanking?: TeamEntryRankingRule;
  };
  name?: string;
  notes?: string;
}

export interface FormulaSource {
  weapon: Weapon;
  category: Category;
  settings?: Partial<CompetitionSettings>;
  /**
   * Mode de tableau hérité d'une épreuve du mode spécial rapières (`rapieres.tableauMode` de
   * l'état de session) : lu avec elle, sans réécriture (docs/adr/0043, F4e)
   */
  legacyTableauMode?: RapieresTableauMode;
}

const pools = (f: FormulaV2) => f.phases.filter((p): p is PoolRoundPhase => p.kind === 'pool');
const questOf = (f: FormulaV2) => f.phases.find((p): p is QuestPhase => p.kind === 'quest');
/** Scission de la formule (dernière phase, ADR-0039) ; undefined : aucune */
export const splitOf = (f: FormulaV2): SplitPhase | undefined =>
  f.phases.find((p): p is SplitPhase => p.kind === 'split');

// ── Branches restées dans l'épreuve (ADR-0039, étape E3) ──────────────────

/**
 * Compétition couplée : scission par sexe dont toutes les branches restent dans l'épreuve (la
 * grammaire refuse qu'une partie seulement reste). Rien à créer : le déroulé est celui des
 * tableaux séparés (ADR-0024).
 */
export const isCoupledSplit = (split: SplitPhase | undefined): boolean =>
  !!split &&
  split.criterion === 'gender' &&
  split.branches.length > 0 &&
  split.branches.every(b => !!b.stayInCompetition);

/** Scission à lancer (`splitCompetition`) : toutes les branches deviennent des compétitions filles */
export function pendingSplitOf(f: FormulaV2): SplitPhase | undefined {
  const split = splitOf(f);
  return split && !isCoupledSplit(split) ? split : undefined;
}

/** Tableau des branches restées de la compétition couplée ; undefined : pas de couplée */
const coupledTableauOf = (f: FormulaV2) => {
  const split = splitOf(f);
  return split && isCoupledSplit(split) ? split.branches[0].phases[0] : undefined;
};

/** Tableau joué dans l'épreuve : le tableau de la formule, sinon celui des branches restées */
export function playedTableauOf(f: FormulaV2): TableauPhase | undefined {
  const own = f.phases.find((p): p is TableauPhase => p.kind === 'tableau');
  if (own) return own;
  const phase = coupledTableauOf(f);
  return phase?.kind === 'tableau' ? phase : undefined;
}

/** Libellés des branches de la compétition couplée (titre d'une fille, libellé GREG) */
const COUPLED_LABELS: Record<Gender.MALE | Gender.FEMALE, string> = {
  [Gender.MALE]: 'Hommes',
  [Gender.FEMALE]: 'Dames',
};

/** Scission par sexe de la compétition couplée : Hommes, Dames, chacun un tableau resté */
export function coupledSplit(tableau: TableauPhase, id = 'split'): SplitPhase {
  return {
    kind: 'split',
    id,
    criterion: 'gender',
    branches: [Gender.MALE, Gender.FEMALE].map(g => ({
      label: COUPLED_LABELS[g as Gender.MALE | Gender.FEMALE],
      gender: g,
      phases: [{ ...tableau }],
      stayInCompetition: true,
    })),
  };
}

/**
 * Compétition couplée (`postPoolSplitCriteria = 'gender'`) relue dans la formule (ADR-0039,
 * étape E3) : le tableau final, après un tour de poules, devient une scission par sexe dont les
 * deux branches sont ce tableau, restées dans l'épreuve. Sans cette place (Tour Quest, tableau
 * arrêté, pas de tour avant), l'ancienne forme est gardée.
 */
export function coupledFormula(f: FormulaV2): FormulaV2 {
  if (f.general.postPoolSplitCriteria !== 'gender' || splitOf(f)) return f;
  const last = f.phases[f.phases.length - 1];
  const prev = f.phases[f.phases.length - 2];
  if (last?.kind !== 'tableau' || last.stopAt || prev?.kind !== 'pool') return f;
  if (f.phases.some(p => p.kind === 'quest')) return f;
  const { postPoolSplitCriteria: _coupled, ...general } = f.general;
  return { ...f, phases: [...f.phases.slice(0, -1), coupledSplit(last)], general };
}

/** Compétition couplée défaite : la scission redevient le tableau de ses branches */
export function uncoupledFormula(f: FormulaV2): FormulaV2 {
  const split = splitOf(f);
  const tableau = playedTableauOf(f);
  if (!isCoupledSplit(split) || !tableau) return f;
  return { ...f, phases: f.phases.map(p => (p === split ? tableau : p)) };
}

// ── Réglages plats → v2 (épée, fleuret, sabre, Sabre Laser) ───────────────

function fromFlat(src: FormulaSource): FormulaV2 {
  const settings = src.settings as CompetitionSettings | undefined;
  const d = draftFromSettings(src.weapon, src.category, settings);
  const rounds = effectivePoolRounds(d, src.weapon);
  const phases: FormulaPhaseV2[] = [];
  for (let r = 0; r < rounds; r++) {
    const last = r === rounds - 1;
    const q = d.poolRoundQualifiers[r] ?? 0;
    phases.push({
      kind: 'pool',
      id: `pool-${r + 1}`,
      sizeMin: d.poolSizeMin,
      sizeMax: d.poolSizeMax,
      maxScore: d.poolMaxScore,
      timerSeconds: d.poolTimerSeconds,
      qualification: last
        ? d.poolWinnersOnly
          ? { mode: 'pool_winner' }
          : { mode: 'all' }
        : q > 0
          ? { mode: 'fixed_count', count: q }
          : { mode: 'all' },
      seeding: 'previous_round',
      boutOrder: d.poolBoutOrder,
    });
  }
  if (src.weapon === Weapon.LASER && d.questEnabled) {
    phases.push({
      kind: 'quest',
      id: 'quest',
      config: settings?.questConfig ?? {
        enabled: true,
        hasPreliminaryPools: d.questHasPools,
        qualifiersCount: d.questHasPools ? d.questQualifiers : undefined,
        opponentConstraint: 'none',
      },
    });
  }
  if (d.hasDirectElimination) {
    phases.push({
      kind: 'tableau',
      id: 'tableau',
      maxScore: d.tableMaxScore,
      timerSeconds: d.tableTimerSeconds,
      thirdPlace: d.thirdPlaceMatch,
      allPlaces: d.playAllPositions,
    });
  }
  return coupledFormula({
    version: 2,
    phases,
    general: {
      restTimeSeconds: d.restTimeSeconds,
      ...(d.postPoolSplitCriteria ? { postPoolSplitCriteria: d.postPoolSplitCriteria } : {}),
    },
  });
}

// ── customFormula v1 ↔ v2 (arme « Autre ») ────────────────────────────────

/** Formule v1 → v2, sans perte (réglages non exécutés gardés dans `legacy`) */
export function formulaFromCustom(custom: CustomFormulaConfig): FormulaV2 {
  const f = normalizeCustomFormula(custom);
  const phases: FormulaPhaseV2[] = f.phases.map(node => {
    if (node.type === 'pool_round') {
      const c = node.config as CustomPoolRoundConfig;
      return {
        kind: 'pool',
        id: node.id,
        ...(node.label !== undefined ? { label: node.label } : {}),
        sizeMin: c.minPoolSize,
        sizeMax: c.maxPoolSize,
        maxScore: c.maxScore,
        timerSeconds: c.timerSeconds,
        scoring: c.scoring,
        qualification: c.advancementRule,
        seeding: 'previous_round',
        boutOrder: 'fie',
        legacy: {
          balanced: c.balanced,
          seeding: c.seeding,
          separation: c.separation,
          rankingCriteria: c.rankingCriteria,
        },
      } satisfies PoolRoundPhase;
    }
    const c = node.config as CustomDEConfig;
    return {
      kind: 'tableau',
      id: node.id,
      ...(node.label !== undefined ? { label: node.label } : {}),
      maxScore: c.maxScore,
      timerSeconds: c.timerSeconds,
      thirdPlace: !!c.thirdPlaceMatch,
      allPlaces: false,
      scoring: c.scoring,
      legacy: {
        placesToFence: c.placesToFence,
        ...(c.bracketSizeOverride !== undefined
          ? { bracketSizeOverride: c.bracketSizeOverride }
          : {}),
        ...(c.fifthPlaceMatch !== undefined ? { fifthPlaceMatch: c.fifthPlaceMatch } : {}),
      },
    } satisfies TableauPhase;
  });
  return {
    version: 2,
    phases,
    general: {
      ...(f.restTimeSeconds !== undefined ? { restTimeSeconds: f.restTimeSeconds } : {}),
      ...(f.ruleSet ? { ruleSet: f.ruleSet } : {}),
    },
    ...(f.formulaName !== undefined ? { name: f.formulaName } : {}),
    ...(f.notes !== undefined ? { notes: f.notes } : {}),
  };
}

/**
 * Formule v2 → v1, lue par les lecteurs de `customFormula` (barème des tablettes, qualifiés par
 * tour) tant qu'ils ne passent pas par `phaseSettings`.
 */
export function customFormulaOf(f: FormulaV2): CustomFormulaConfig {
  const defaults = createDefaultCustomFormula();
  const dPool = defaults.phases[0].config as CustomPoolRoundConfig;
  let round = 0;
  const phases: FormulaPhaseNode[] = [];
  // Branches restées dans l'épreuve : leur tableau se joue dans l'épreuve (ADR-0039, E3)
  const kept = coupledTableauOf(f);
  const played = f.phases.map(p =>
    p.kind === 'split' && kept?.kind === 'tableau' && !f.phases.some(x => x.kind === 'tableau')
      ? kept
      : p
  );
  for (const p of played) {
    if (p.kind === 'pool') {
      const legacy = p.legacy ?? {
        balanced: dPool.balanced,
        seeding: dPool.seeding,
        separation: dPool.separation,
        rankingCriteria: dPool.rankingCriteria,
      };
      phases.push({
        id: p.id,
        type: 'pool_round',
        ...(p.label !== undefined ? { label: p.label } : {}),
        config: {
          roundIndex: round++,
          minPoolSize: p.sizeMin,
          maxPoolSize: p.sizeMax,
          ...legacy,
          maxScore: p.maxScore,
          timerSeconds: p.timerSeconds,
          scoring: p.scoring ?? { type: 'standard', maxScore: p.maxScore },
          advancementRule: p.qualification,
        },
      });
    } else if (p.kind === 'tableau') {
      phases.push({
        id: p.id,
        type: 'direct_elimination',
        ...(p.label !== undefined ? { label: p.label } : {}),
        config: {
          maxScore: p.maxScore,
          timerSeconds: p.timerSeconds,
          thirdPlaceMatch: p.thirdPlace,
          placesToFence: p.legacy?.placesToFence ?? [],
          ...(p.legacy?.bracketSizeOverride !== undefined
            ? { bracketSizeOverride: p.legacy.bracketSizeOverride }
            : {}),
          ...(p.legacy?.fifthPlaceMatch !== undefined
            ? { fifthPlaceMatch: p.legacy.fifthPlaceMatch }
            : {}),
          scoring: p.scoring ?? { type: 'standard', maxScore: p.maxScore },
        },
      });
    }
  }
  return {
    version: 1,
    phases,
    ...(f.name !== undefined ? { formulaName: f.name } : {}),
    ...(f.notes !== undefined ? { notes: f.notes } : {}),
    ...(f.general.ruleSet ? { ruleSet: f.general.ruleSet } : {}),
    ...(f.general.restTimeSeconds !== undefined
      ? { restTimeSeconds: f.general.restTimeSeconds }
      : {}),
  };
}

// ── Lecture ───────────────────────────────────────────────────────────────

/** Formule v2 de l'épreuve : enregistrée, sinon décodée depuis l'ancien format (sans écriture) */
export function formulaOf(src: FormulaSource): FormulaV2 {
  const stored = src.settings?.formula;
  // Formule enregistrée avant l'étape E3 avec l'ancienne compétition couplée : relue (ADR-0039)
  if (stored && stored.version === 2 && !isLegacyRapieres(src.weapon, src.settings))
    return coupledFormula(stored);
  return legacyFormulaOf(src);
}

/**
 * Tour Quest de l'épreuve (ADR-0036, amendée le 2026-11-30, PR 2) : configuration de la brique
 * `quest` de sa formule (enregistrée, sinon décodée de l'ancien `questConfig`) ; undefined : pas
 * de Tour Quest. Le lancement ne dépend plus de l'arme.
 */
export function questConfigOf(src: FormulaSource): QuestPhaseConfig | undefined {
  const quest = questOf(formulaOf(src));
  return quest ? { ...quest.config, enabled: true } : undefined;
}

/**
 * Vue v1 (`CustomFormulaConfig`) d'une épreuve « Autre » pour les lecteurs v1 restants (onglet
 * Formule des Propriétés jusqu'à la PR 3, champ `customFormula` de getCompetitionFormula) :
 * dérivée de la formule enregistrée quand elle existe, sinon l'ancienne clé, sinon le défaut
 * (ADR-0036, amendée le 2026-11-30)
 */
export function legacyCustomView(
  weapon: Weapon,
  category: Category,
  settings: Partial<CompetitionSettings> | undefined
): CustomFormulaConfig {
  if (settings?.formula?.version === 2)
    return customFormulaOf(formulaOf({ weapon, category, settings }));
  return settings?.customFormula ?? createDefaultCustomFormula();
}

/**
 * Épreuve enregistrée sans `formula` (ADR-0036, amendée le 2026-11-30) : seul endroit où l'arme
 * dit comment les données ont été enregistrées — `customFormula` v1 (arme « Autre »), réglages
 * plats et `questConfig` (Sabre Laser et autres armes), mode spécial rapières (ADR-0043)
 */
export function legacyFormulaOf(src: FormulaSource): FormulaV2 {
  // Épreuve enregistrée en mode spécial rapières : lue comme la formule des rapières (ADR-0043)
  if (isLegacyRapieres(src.weapon, src.settings))
    return legacyRapieresFormula(src.settings, src.legacyTableauMode);
  if (src.weapon === Weapon.CUSTOM) {
    const f = formulaFromCustom(src.settings?.customFormula ?? createDefaultCustomFormula());
    // « Toutes les places » absent de la v1 : lu dans le réglage enregistré (#2013, F4g)
    if (!src.settings?.playAllPositions) return f;
    return {
      ...f,
      phases: f.phases.map(p => (p.kind === 'tableau' ? { ...p, allPlaces: true } : p)),
    };
  }
  return fromFlat(src);
}

/**
 * Phase lue par `phaseSettings` : tour de poules `round` (0 = 1er) ou tableau `index` (rang du
 * tableau dans la formule, 0 par défaut ; 1 : tableau qui suit un tableau arrêté, ADR-0048)
 */
export type PhaseRef = { kind: 'pool'; round: number } | { kind: 'tableau'; index?: number };

/**
 * Réglages d'une phase (entrée unique des lecteurs, ADR-0036) : tour de poules `round` (0 = 1er)
 * ou tableau `index` (0 : tableau joué, branche restée d'une scission comprise ; au-delà : le
 * tableau de ce rang dans la formule, undefined s'il n'existe pas)
 */
export function phaseSettings<R extends PhaseRef>(
  f: FormulaV2,
  ref: R
): R extends { kind: 'pool' } ? PoolRoundPhase : TableauPhase | undefined {
  type Out = R extends { kind: 'pool' } ? PoolRoundPhase : TableauPhase | undefined;
  if (ref.kind === 'tableau') {
    const index = (ref as { index?: number }).index ?? 0;
    if (index <= 0) return playedTableauOf(f) as Out;
    return f.phases.filter((p): p is TableauPhase => p.kind === 'tableau')[index] as Out;
  }
  const list = pools(f);
  // Tour au-delà de la formule (épreuve en cours plus longue) : réglages du dernier tour
  const round = (ref as { round: number }).round;
  return list[Math.min(Math.max(0, round), list.length - 1)] as Out;
}

/**
 * Ordre des matchs du tour `round` (1 = 1er) : réglage du tour dans la formule, sinon le
 * réglage plat (ADR-0036, ADR-0042 : écran et moteur tirent le tour avec ses réglages).
 */
export function poolBoutOrderOfRound(
  settings: Partial<CompetitionSettings> | undefined,
  round: number
): PoolBoutOrder | undefined {
  const f = readableFormulaOf(settings);
  if (f && pools(f).length > 0)
    return phaseSettings(f, { kind: 'pool', round: round - 1 }).boutOrder;
  return settings?.poolBoutOrder;
}

/**
 * Formule enregistrée de l'épreuve, ou celle que lit une épreuve du mode spécial rapières
 * (lecture de compatibilité, docs/adr/0043, F4e) ; undefined : réglages plats seulement.
 */
export function readableFormulaOf(
  settings: Partial<CompetitionSettings> | undefined,
  legacyTableauMode?: RapieresTableauMode
): FormulaV2 | undefined {
  return isLegacyRapieres(undefined, settings)
    ? legacyRapieresFormula(settings, legacyTableauMode)
    : settings?.formula;
}

/**
 * Pistes par poule du tour `round` (1 = 1er), docs/adr/0074 : réglage du tour dans la formule ;
 * 1 sans formule ou sans réglage
 */
export function stripsPerPoolOfRound(
  settings: Partial<CompetitionSettings> | undefined,
  round: number
): number {
  const f = readableFormulaOf(settings);
  if (!f || pools(f).length === 0) return 1;
  const n = phaseSettings(f, { kind: 'pool', round: round - 1 }).stripsPerPool;
  return Number.isInteger(n) && n! >= 1 ? n! : 1;
}

/** Le tour `round` (1 = 1er) est-il un tour en vagues ? Ordre « waves » ou « waves_classic » de la formule. */
export function isWavesRound(
  settings: Partial<CompetitionSettings> | undefined,
  round: number
): boolean {
  return isWavesOrder(poolBoutOrderOfRound(settings, round));
}

/**
 * Égalité tranchée par un vainqueur désigné (#1442) : épée, fleuret, sabre et Sabre Laser
 * toujours ; arme « Autre » quand la formule le demande (`general.tieBreakByVictory`, ADR-0043).
 */
export function tieBreakByVictoryOf(
  weapon: Weapon | string | undefined,
  settings: Partial<CompetitionSettings> | undefined
): boolean {
  return allowsVictoryTieBreak(weapon, readableFormulaOf(settings)?.general.tieBreakByVictory);
}

/**
 * Mode de tirage du tableau joué (docs/adr/0045) : celui de la formule enregistrée, strict sans
 * formule (aucun réglage plat ne le porte) ou sans réglage
 */
export function tableauDrawOf(
  settings: Partial<CompetitionSettings> | undefined,
  /** Tableaux arrêtés clos : tableau suivant (ADR-0048) */
  closedStages = 0
): TableauDrawMode {
  const f = readableFormulaOf(settings);
  return tableauDrawModeOf(f ? phaseSettings(f, currentTableauRef(closedStages))?.draw : undefined);
}

/**
 * Bornes du tirage par paires d'une phase tableau (docs/adr/0045, amendée le 2026-11-28) :
 * `drawHeads` et `drawUpTo`, lus avec `draw: 'pairs'` seulement ; valeur invalide ignorée
 */
export function drawBoundsOfPhase(t: TableauPhase | undefined): TableauDrawBounds {
  if (!t || t.draw !== 'pairs') return {};
  return {
    ...(isTableauDrawBound(t.drawHeads) && t.drawHeads > 0 ? { heads: t.drawHeads } : {}),
    ...(isTableauDrawBound(t.drawUpTo) ? { upTo: t.drawUpTo } : {}),
  };
}

/** Bornes du tirage par paires du tableau joué : celles de la formule enregistrée */
export function tableauDrawBoundsOf(
  settings: Partial<CompetitionSettings> | undefined,
  /** Tableaux arrêtés clos : tableau suivant (ADR-0048) */
  closedStages = 0
): TableauDrawBounds {
  const f = readableFormulaOf(settings);
  return drawBoundsOfPhase(f ? phaseSettings(f, currentTableauRef(closedStages)) : undefined);
}

/** Valeurs admises de `placesUpTo` (docs/adr/0046) */
export const TABLEAU_PLACES_UP_TO = [4, 8, 16, 32, 64, 128, 256] as const;

/**
 * Dernière place tirée d'une phase tableau (docs/adr/0046) : `placesUpTo` avec « toutes les
 * places » seulement ; undefined : toutes les places (ou pas de « toutes les places »)
 */
export function placesUpToOfPhase(t: TableauPhase | undefined): number | undefined {
  return t?.allPlaces && t.placesUpTo ? t.placesUpTo : undefined;
}

/**
 * Dernière place tirée du tableau joué (docs/adr/0046) : celle de la formule enregistrée ;
 * undefined sans formule, sans « toutes les places » ou sans borne. Même lecture à l'écran et
 * au moteur.
 */
export function tableauPlacesUpToOf(
  settings: Partial<CompetitionSettings> | undefined,
  /** Tableaux arrêtés clos : tableau suivant (ADR-0048) */
  closedStages = 0
): number | undefined {
  const f = readableFormulaOf(settings);
  return placesUpToOfPhase(f ? phaseSettings(f, currentTableauRef(closedStages)) : undefined);
}

/** Consolante d'une phase tableau (docs/adr/0078) : réglage valide, sinon aucune */
export function plateOfPhase(t: TableauPhase | undefined): PlateSettings | undefined {
  return isPlateSettings(t?.plate) ? t.plate : undefined;
}

/**
 * Consolante du tableau joué (docs/adr/0078) : celle de la formule enregistrée ; undefined sans
 * formule ou sans réglage (aucun réglage plat ne la porte). Même lecture à l'écran et au moteur.
 */
export function tableauPlateOf(
  settings: Partial<CompetitionSettings> | undefined,
  /** Tableaux arrêtés clos : tableau suivant (ADR-0048) */
  closedStages = 0
): PlateSettings | undefined {
  const f = readableFormulaOf(settings);
  return plateOfPhase(f ? phaseSettings(f, currentTableauRef(closedStages)) : undefined);
}

/** Filtres du classement final de l'épreuve : ceux de la formule, aucun par défaut (docs/adr/0043, F4d) */
export function rankingFiltersOf(f: FormulaV2 | undefined): RankingFilterKey[] {
  return normalizeRankingFilterKeys(f?.general.rankingFilters);
}

/** Entrée de l'épreuve : celle de la formule, individuelle par défaut (docs/adr/0043) */
export function entryOf(f: FormulaV2 | undefined): FormulaEntry {
  return f?.general.entry ?? { kind: 'individual' };
}

/** Répartition du tour `round` (1 = 1er) : serpentin par défaut (docs/adr/0043) */
export function poolDistributionOfRound(
  settings: Partial<CompetitionSettings> | undefined,
  round: number
): PoolDistribution {
  const f = readableFormulaOf(settings);
  if (!f || pools(f).length === 0) return 'serpentine';
  return phaseSettings(f, { kind: 'pool', round: round - 1 }).distribution ?? 'serpentine';
}

/**
 * Qualification vers le tableau : règle du tour de poules qui précède le tableau (scission
 * ignorée). Aucune (undefined) sans tableau, sans tour de poules juste avant (Tour Quest, tableau
 * arrêté), ou si tous passent. Exécutée pour toutes les armes (#2013 R1, ADR-0036 : levée du
 * bridage P2). `index` : rang du tableau dans la formule (0 : le premier ; tableau qui suit un
 * tableau arrêté, ADR-0048).
 */
export function tableauQualificationOf(f: FormulaV2, index = 0): AdvancementRule | undefined {
  const own = f.phases.reduce<number[]>(
    (acc, p, i) => (p.kind === 'tableau' ? [...acc, i] : acc),
    []
  )[index];
  // Tableau d'une branche restée dans l'épreuve : à la place de la scission (ADR-0039, E3)
  const at =
    own !== undefined
      ? own
      : index === 0 && playedTableauOf(f)
        ? f.phases.findIndex(p => p.kind === 'split')
        : -1;
  if (at <= 0) return undefined;
  const before = f.phases.slice(0, at).filter(p => p.kind !== 'split');
  const prev = before[before.length - 1];
  if (prev?.kind !== 'pool' || prev.qualification.mode === 'all') return undefined;
  return prev.qualification;
}

/**
 * Référence du tableau joué après `closedStages` tableaux arrêtés clos (ADR-0048) : son rang dans
 * la formule. Les réglages se lisent par `phaseSettings(f, currentTableauRef(n))` (ADR-0036).
 */
export function currentTableauRef(closedStages = 0): { kind: 'tableau'; index: number } {
  return { kind: 'tableau', index: Math.max(0, closedStages) };
}

// ── Écriture : réglages plats dérivés ─────────────────────────────────────

/**
 * Réglages plats reportés dans la formule enregistrée (ADR-0036 amendée, 2026-11-27) : un réglage
 * plat qui a sa place dans la formule (scores, durées, repos, tailles et ordre des poules,
 * petite finale, toutes les places du tableau ; règle de rencontre générale des équipes si la
 * formule en a une, ADR-0044) la met à jour au lieu de la retirer. Comme la
 * relecture plate, un réglage des poules vaut pour tous les tours de poules de la formule.
 * null : le patch touche la structure (tours, qualification, tableau, Tour Quest, scission) ou
 * une phase absente ; la formule est alors retirée et relue depuis les réglages plats.
 */
export function withFlatSettings(
  f: FormulaV2,
  patch: Partial<CompetitionSettings>
): FormulaV2 | null {
  const keys = Object.keys(patch) as Array<keyof CompetitionSettings>;
  const POOL: Partial<Record<keyof CompetitionSettings, keyof PoolRoundPhase>> = {
    defaultPoolMaxScore: 'maxScore',
    defaultPoolTimerSeconds: 'timerSeconds',
    poolSizeMin: 'sizeMin',
    poolSizeMax: 'sizeMax',
    poolBoutOrder: 'boutOrder',
  };
  const TABLEAU: Partial<Record<keyof CompetitionSettings, keyof TableauPhase>> = {
    defaultTableMaxScore: 'maxScore',
    defaultTableTimerSeconds: 'timerSeconds',
    thirdPlaceMatch: 'thirdPlace',
    playAllPositions: 'allPlaces',
  };
  // Règle de rencontre générale des équipes (ADR-0044) : reportée si la formule en a une
  const TEAM: Partial<Record<keyof CompetitionSettings, keyof TeamMatchRule>> = {
    minTeamSize: 'starters',
    teamReserveCount: 'reserves',
    teamRelayStepSize: 'relayStep',
  };
  if (
    keys.some(
      k =>
        !(k in POOL) &&
        !(k in TABLEAU) &&
        !(k in TEAM) &&
        k !== 'restTimeSeconds' &&
        k !== 'questConfig'
    )
  )
    return null;
  // Tour Quest (ADR-0036, amendée le 2026-11-30, PR 2) : ses réglages vont dans la brique ;
  // l'ajouter ou le retirer reste un changement de structure
  const questBrick = questOf(f);
  if ('questConfig' in patch && !!patch.questConfig?.enabled !== !!questBrick) return null;
  // Poules préliminaires du Tour Quest : structure (tour de poules avant la brique), pas un réglage
  if (
    questBrick &&
    patch.questConfig?.enabled &&
    !!patch.questConfig.hasPreliminaryPools !== !!questBrick.config.hasPreliminaryPools
  )
    return null;
  const poolList = pools(f);
  const tableau = playedTableauOf(f);
  if (keys.some(k => k in POOL) && poolList.length === 0) return null;
  if (keys.some(k => k in TABLEAU) && !tableau) return null;
  const set = <T extends object>(phase: T, map: Partial<Record<string, keyof T>>): T => {
    const out = { ...phase } as Record<string, unknown>;
    for (const k of keys) {
      const field = map[k];
      if (field && patch[k] !== undefined) out[field as string] = patch[k];
    }
    return out as T;
  };
  const replaced = new Map<FormulaPhaseV2, FormulaPhaseV2>();
  for (const pool of poolList) replaced.set(pool, set(pool, POOL));
  if (questBrick && patch.questConfig?.enabled) {
    // Réglages du Tour Quest seulement (mêmes champs que setPhase « quest »)
    const q = patch.questConfig;
    const config = Object.fromEntries(
      (
        [
          'qualifiersCount',
          'fightsPerFencer',
          'availableTimeMinutes',
          'numberOfArenas',
          'opponentConstraint',
        ] as const
      )
        .filter(k => q[k] !== undefined)
        .map(k => [k, q[k]])
    );
    replaced.set(questBrick, { ...questBrick, config: { ...questBrick.config, ...config } });
  }
  if (tableau) {
    const next = set(tableau, TABLEAU);
    // Borne des places tirées lue avec « toutes les places » seulement (docs/adr/0046)
    if (!next.allPlaces) delete next.placesUpTo;
    replaced.set(tableau, next);
  }
  const mapPhases = (list: FormulaPhaseV2[]): FormulaPhaseV2[] =>
    list.map(p => {
      const r = replaced.get(p);
      if (r) return r;
      if (p.kind !== 'split') return p;
      return { ...p, branches: p.branches.map(b => ({ ...b, phases: mapPhases(b.phases) })) };
    });
  let general =
    patch.restTimeSeconds !== undefined
      ? { ...f.general, restTimeSeconds: patch.restTimeSeconds }
      : f.general;
  if (general.teamMatch && keys.some(k => k in TEAM))
    general = { ...general, teamMatch: set(general.teamMatch, TEAM) };
  return { ...f, phases: mapPhases(f.phases), general };
}

/** Réglages plats de la règle de rencontre générale des équipes (ADR-0044) ; vide sans elle */
function teamFlatSettingsOf(f: FormulaV2): Partial<CompetitionSettings> {
  const rule = f.general.teamMatch;
  if (!rule) return {};
  return {
    minTeamSize: rule.starters,
    teamReserveCount: rule.reserves,
    teamRelayStepSize: rule.relayStep,
  };
}

/**
 * Réglages plats écrits avec `formula` tant que des lecteurs plats existent (ADR-0036) :
 * valeurs du premier tour et du tableau. Mêmes réglages pour toutes les armes (amendée le
 * 2026-11-30) : ni `customFormula` ni choix par l'arme ; `customFormula` d'avant effacée.
 */
export function flatSettingsOf(f: FormulaV2): Partial<CompetitionSettings> {
  // Tableaux séparés par sexe (ADR-0024) : scission par sexe dont toutes les branches restent
  // dans l'épreuve (ADR-0039, E3) ; ancienne forme gardée telle quelle
  const postPoolSplitCriteria: PostPoolSplitCriteria | undefined = isCoupledSplit(splitOf(f))
    ? 'gender'
    : f.general.postPoolSplitCriteria;
  const list = pools(f);
  const first = list[0];
  const last = list[list.length - 1];
  const tableau = playedTableauOf(f);
  // Tableau d'une branche restée : à la place de la scission, en dernier
  const tableauAt = tableau ? f.phases.indexOf(tableau) : -1;
  const beforeTableau = tableau
    ? f.phases
        .slice(0, tableauAt >= 0 ? tableauAt : f.phases.length)
        .filter((p): p is PoolRoundPhase => p.kind === 'pool')
        .pop()
    : undefined;
  const quest = questOf(f);
  const out: Partial<CompetitionSettings> = {
    poolRounds: list.length > 0 ? list.length : quest ? 0 : 1,
    poolRoundQualifiers: list
      .slice(0, -1)
      .map(p => (p.qualification.mode === 'fixed_count' ? (p.qualification.count ?? 0) : 0)),
    hasDirectElimination: !!tableau,
    // Vainqueurs de poule : tour qui précède le tableau (tableau arrêté suivi de tours, ADR-0037)
    poolWinnersOnly: (beforeTableau ?? last)?.qualification.mode === 'pool_winner',
    restTimeSeconds: f.general.restTimeSeconds ?? 60,
    postPoolSplitCriteria,
    ...teamFlatSettingsOf(f),
  };
  if (first) {
    out.defaultPoolMaxScore = first.maxScore;
    out.defaultPoolTimerSeconds = first.timerSeconds;
    out.poolSizeMin = first.sizeMin;
    out.poolSizeMax = first.sizeMax;
    out.poolBoutOrder = first.boutOrder;
  }
  if (tableau) {
    out.defaultTableMaxScore = tableau.maxScore;
    out.defaultTableTimerSeconds = tableau.timerSeconds;
    out.thirdPlaceMatch = tableau.thirdPlace;
    out.playAllPositions = tableau.allPlaces;
  }
  // Tour Quest : lancé et réglé par sa brique (ADR-0036, amendée le 2026-11-30, PR 2) ;
  // `questConfig` plus écrit, effacé (relu seulement sans `formula`)
  out.questConfig = undefined;
  // Ancien format de l'arme « Autre » : plus écrit, effacé (relu seulement sans `formula`)
  out.customFormula = undefined;
  return out;
}
