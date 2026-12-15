/**
 * BPM - Escrime - Modèles fédéraux FFE, épée, saison 2025-2026 (docs/adr/0047), lecture seule
 * Source : FFE, Règlement sportif épée 2025-2026, version du 11-09-2025. Il renvoie à la FIE
 * pour ce qu'il ne précise pas (art. 1) : relais FIE (o.97, o.99), 3e place, tableau strict.
 * Tous « à valider ». Même méthode que le fleuret (ffe-2025-2026.ts) : chaque modèle reprend la
 * formule du règlement épée, avec ses numéros d'articles, et n'existe que si le règlement la donne.
 * - « jusqu'à N % d'éliminés » : N % par défaut, **à régler par le DT** ;
 * - décalage par club : séparation par club du tirage des poules (défaut de BPM) ;
 * - touches et chronos : valeurs par défaut de BPM (règles du jeu, non fournies) ;
 * - sexe (`genders`) : quand la formule d'un même championnat diffère entre dames et hommes,
 *   un modèle par sexe ; quand elle est la même (25.3 et 25.4, 26.1), un seul modèle ;
 * - motifs de championnat : à confirmer sur des XML réels de l'extranet ;
 * - épreuves nationales hommes M17 / M20 (19.2) : qualificative et nationale dans la même épreuve
 *   sur 1,5 jour au-delà de 96 inscrits (entrée directe, effectif cible, docs/adr/0048) ; ex
 *   aequo à la coupe de la nationale : barrage en 5 touches (docs/adr/0049) ;
 * - épreuve nationale épée hommes senior (23.2) : qualificative et nationale dans la même
 *   épreuve ; entrées par numéro de série (top 64 FIE, 16 premiers du classement FFE) et X
 *   qualifiés des poules qui complètent les 96 (docs/adr/0082).
 * Non livré : épreuve nationale M17 / M20 hommes de 96 inscrits ou moins (19 : « une journée,
 * sans épreuve qualificative », formule non donnée, docs/adr/0047) ; M23 (22) et vétérans (27,
 * 29) : catégories livrées depuis #2371 (docs/adr/0050), mais le
 * catalogue fleuret n'a pas encore de modèle équivalent ; Fête des Jeunes M15 par équipes (17.2 :
 * décalage par ligue, tableaux N1, N2, N3 et 16 B), M13 mixte par équipes (16.3 : 8 relais par
 * sexe), vétérans par équipes (28, 29.2, 29.3) ; équipes seniors dames N1 et N2 (24.1 : poule
 * unique de 16 équipes sur 3 épreuves, classement par points de bonus), ½ finale seniors hommes
 * N1 et N2 (24.2 : poules de 4 ou 3 puis tableau, sans équivalent fleuret) et ½ finale par équipes
 * M17 / M20 (20.1 : tour de poules d'équipes dont le règlement ne donne pas la taille, puis tableau
 * jusqu'à la 12e place) ; M17 / M20 dames sur 1,5 jour : le règlement épée n'en prévoit pas (19.1).
 * Licensed under GPL-3.0
 */

import { AdvancementRule, Category, Gender, Weapon } from '../../../types';
import type { FormulaTemplate, FormulaTemplateApplies } from '../formulaTemplate';
import {
  fieRelay,
  formulaV2,
  poolRound,
  RELAY_TARGET,
  tableau,
  TO_VALIDATE,
} from './presetBuilders';
import type { TableauPhase } from '../formulaV2';
import type { TeamEntryRankingRule } from '../../teams/teamEntryRanking';

const SEASON = '2025-2026';
const SOURCE = 'FFE, Règlement sportif épée 2025-2026 (11-09-2025)';
const M17_M20 = [Category.U17, Category.U20];
const N1 = 'N1|Nationale 1';
const N2 = 'N2|Nationale 2';
const N3 = 'N3|Nationale 3';

const ALL: AdvancementRule = { mode: 'all' };
/** « jusqu'à 30 % d'éliminés » : 70 % qualifiés par défaut, à régler par le DT */
const UP_TO_30: AdvancementRule = { mode: 'percentage', percentage: 70 };
/** « jusqu'à 25 % d'éliminés » : 75 % qualifiés par défaut, à régler par le DT */
const UP_TO_25: AdvancementRule = { mode: 'percentage', percentage: 75 };
/** « jusqu'à 20 % d'éliminés » : 80 % qualifiés par défaut, à régler par le DT */
const UP_TO_20: AdvancementRule = { mode: 'percentage', percentage: 80 };

/** Épée : poules à 7 ou 6 (le fleuret : 6 ou 5 en championnat de France M17 / M20 N1 et N2) */
const SIX_SEVEN = { sizeMin: 6, sizeMax: 7 };

/** Individuel : un tour de poules puis le tableau sans repêchage */
const poolsThenTableau = (qualification: AdvancementRule, scores = { pool: 5, table: 15 }) =>
  formulaV2([
    poolRound({ ...SIX_SEVEN, maxScore: scores.pool, qualification }),
    tableau({ maxScore: scores.table }),
  ]);

/** Nationale hommes M17 / M20 (19.2) : poules à 6, 64 qualifiés, barrage en 5 touches à la coupe */
const NATIONALE_QUALIFICATION: AdvancementRule = {
  mode: 'fixed_count',
  count: 64,
  ties: 'barrage',
};
const NATIONALE_POOLS = { sizeMin: 6, sizeMax: 6 };

/**
 * Épreuve nationale hommes M17 / M20 sur 1,5 jour (19.2 ; docs/adr/0048, docs/adr/0049) :
 * qualificative (tour de poules à 7 ou 6, jusqu'à 20 % d'éliminés), 32 premiers des poules
 * qualifiés directement (ex aequo départagés par le classement initial), tableau qui qualifie 64
 * tireurs ; nationale de 96 (32 directs puis 64 issus du tableau, placés selon la qualificative)
 * en poules de 6, 64 qualifiés (barrage en 5 touches), tableau sans repêchage
 */
const nationaleOnePointFive = () =>
  formulaV2([
    {
      ...poolRound({ ...SIX_SEVEN, maxScore: 5, qualification: UP_TO_20 }),
      id: 'qualificative',
    },
    tableau({ id: 'tableau-qualificatif', maxScore: 15, stopAt: 64 }),
    {
      ...poolRound({ ...NATIONALE_POOLS, maxScore: 5, qualification: NATIONALE_QUALIFICATION }),
      id: 'nationale',
      entries: [{ from: 'qualificative', ranks: { from: 1, to: 32 }, ties: 'initial_ranking' }],
      target: 96,
      // Abandon pendant ce tour d'un tireur issu de la qualificative : dernier (docs/adr/0083)
      abandonLast: true,
    },
    tableau({ id: 'tableau-national', maxScore: 15 }),
  ]);

/**
 * Épreuve nationale épée hommes senior (23.2 ; docs/adr/0048, docs/adr/0049, docs/adr/0082) :
 * qualificative open (tour de poules à 7 ou 6, jusqu'à 30 % d'éliminés), X premiers des poules
 * qualifiés directement pour compléter les 96 (ex aequo départagés par le classement initial),
 * tableau qui qualifie 64 tireurs ; nationale de 96 : jusqu'à 16 tireurs du top 64 FIE
 * (numéro de série ≤ 1000), 16 premiers du classement FFE (numéro > 1000), les X, puis les 64
 * du tableau ; poules de 6, 64 qualifiés (barrage en 5 touches), tableau sans repêchage
 */
const seniorsHommesNationale = () =>
  formulaV2([
    {
      ...poolRound({ ...SIX_SEVEN, maxScore: 5, qualification: UP_TO_30 }),
      id: 'qualificative',
    },
    tableau({ id: 'tableau-qualificatif', maxScore: 15, stopAt: 64 }),
    {
      ...poolRound({ ...NATIONALE_POOLS, maxScore: 5, qualification: NATIONALE_QUALIFICATION }),
      id: 'nationale',
      entries: [
        { from: 'initial', serials: { to: 1000 }, count: 16 },
        { from: 'initial', serials: { from: 1001 }, count: 16 },
        { from: 'qualificative', ranks: { from: 1, fill: true }, ties: 'initial_ranking' },
      ],
      target: 96,
      // Abandon pendant ce tour d'un tireur issu de la qualificative : dernier (docs/adr/0083)
      abandonLast: true,
    },
    tableau({ id: 'tableau-national', maxScore: 15 }),
  ]);

/** Équipes : tableau seul, relais FIE (3 titulaires, 1 remplaçant, 45 touches) */
const teamTableau = (t: Partial<TableauPhase>, teamEntryRanking: TeamEntryRankingRule) =>
  formulaV2([tableau({ maxScore: RELAY_TARGET, ...t })], {
    teamMatch: fieRelay(1),
    teamEntryRanking,
  });

/** Modèle FFE épée « à valider », domaine national */
function ffe(
  slug: string,
  name: string,
  applies: Omit<FormulaTemplateApplies, 'weapons' | 'domains'>,
  reference: string,
  formula: ReturnType<typeof formulaV2>
): FormulaTemplate {
  return {
    id: `ffe-2025-2026/epee-${slug}`,
    source: 'provided',
    name: `FFE épée · ${name}`,
    applies: { weapons: [Weapon.EPEE], domains: ['N'], ...applies },
    validation: TO_VALIDATE,
    season: SEASON,
    reference: `${SOURCE} : ${reference}`,
    body: { kind: 'formula', formula },
  };
}

const ONE_DAY_30 =
  '1 tour de poules à 7 ou 6, décalage par club, jusqu’à 30 % d’éliminés (30 % par défaut, à régler par le DT) ; tableau sans repêchage';
const M17_M20_N1_N2_HOMMES =
  'tour de poules à 7 ou 6, nombre identique de tireurs par poule, décalage par club, sans éliminé ; tableau sans repêchage';
const N3_UP_TO =
  'tour de poules à 7 ou 6, décalage par club, jusqu’à 20 % d’éliminés (20 % par défaut, à régler par le DT) ; tableau sans repêchage';
const TEAM_RELAY = 'relais FIE à 3 titulaires et 1 remplaçant (14.1, art. 1)';

export const FFE_EPEE_2025_2026: readonly FormulaTemplate[] = [
  // ── Individuel ──
  ffe(
    'ind-nationale-dames-1-jour',
    'Épreuve nationale dames sur 1 jour',
    {
      categories: [Category.U17, Category.U20, Category.SENIOR],
      team: false,
      genders: [Gender.FEMALE],
    },
    `18.3, 19.1, 23.1 — ${ONE_DAY_30}`,
    poolsThenTableau(UP_TO_30)
  ),
  ffe(
    'ind-semaine-de-l-epee-hommes',
    'Semaine de l’épée hommes sur 1 jour',
    {
      categories: [Category.U17, Category.U20, Category.SENIOR],
      team: false,
      genders: [Gender.MALE],
      championship: 'Semaine de l’épée',
    },
    `18.1, 18.3 — formule identique pour toutes les épreuves de la semaine (samedi seniors, dimanche M20, lundi M17) : ${ONE_DAY_30}`,
    poolsThenTableau(UP_TO_30)
  ),
  ffe(
    'ind-nationale-m17-m20-hommes-1-5-jour',
    'Épreuve nationale M17 / M20 hommes sur 1,5 jour',
    {
      categories: M17_M20,
      team: false,
      genders: [Gender.MALE],
      entries: { min: 97 },
    },
    '19, 19.2 — au-delà de 96 inscrits, qualificative la veille, sans quota : 1 tour de poules à 7 ou 6, décalage par club, jusqu’à 20 % d’éliminés (20 % par défaut, à régler par le DT), 32 qualifiés pour la nationale à l’issue des poules (en cas d’égalité, départagés par leur classement initial), tableau qui qualifie 64 tireurs ; nationale de 96 : tour de poules à 6, décalage par club, 64 qualifiés, en cas d’égalité départagés par un barrage en 5 touches (ADR-0049), tableau sans repêchage, tireurs placés dans les poules selon la qualificative ; abandon pendant le tour de poules d’un tireur issu de la qualificative classé dernier de la nationale (ADR-0083)',
    nationaleOnePointFive()
  ),
  ffe(
    'ind-nationale-seniors-hommes',
    'Épreuve nationale seniors hommes (qualificative et nationale)',
    { categories: [Category.SENIOR], team: false, genders: [Gender.MALE] },
    '9.1.3, 9.2, 23.2 — qualificative open : 1 tour de poules à 7 ou 6, décalage par club, jusqu’à 30 % d’éliminés (30 % par défaut, à régler par le DT ; au-delà, pour atteindre un T256 quand plus de 256 tireurs sont qualifiés après les poules : à régler par le DT), X premiers des poules qualifiés pour la nationale, X calculé pour atteindre 96 (en cas d’égalité, départagés par leur classement initial), tableau qui qualifie 64 tireurs ; nationale de 96 : jusqu’à 16 tireurs du top 64 FIE (numéro de série 1000 ou moins), les 16 premiers du classement FFE (numéro de série au-delà de 1000 ; un tireur à la fois du top 64 FIE et des 16 premiers FFE entre par le classement FIE, à valider), les X et les 64 ; tour de poules à 6, décalage par club, 64 qualifiés, en cas d’égalité départagés par un barrage en 5 touches (ADR-0049), tableau sans repêchage, tireurs de la qualificative placés dans les poules selon ses résultats (ADR-0082) ; poules en 1 ou 2 vagues : à régler par le DT ; abandon pendant le tour de poules d’un tireur issu de la qualificative classé dernier de la nationale (ADR-0083)',
    seniorsHommesNationale()
  ),
  ffe(
    'ind-m17-m20-n1',
    'Championnat de France M17 / M20 N1',
    { categories: M17_M20, team: false, championship: N1 },
    `21.1 — ${M17_M20_N1_N2_HOMMES}`,
    poolsThenTableau(ALL)
  ),
  ffe(
    'ind-m17-m20-n2-hommes',
    'Championnat de France M17 / M20 N2 hommes',
    { categories: M17_M20, team: false, championship: N2, genders: [Gender.MALE] },
    `21.2 — ${M17_M20_N1_N2_HOMMES}`,
    poolsThenTableau(ALL)
  ),
  ffe(
    'ind-m17-m20-n2-dames',
    'Championnat de France M17 / M20 N2 dames',
    { categories: M17_M20, team: false, championship: N2, genders: [Gender.FEMALE] },
    '21.3 — tour de poules à 7 ou 6, nombre identique de tireurs par poule, décalage par club, jusqu’à 20 % d’éliminées (20 % par défaut, à régler par le DT) ; tableau sans repêchage',
    poolsThenTableau(UP_TO_20)
  ),
  ffe(
    'ind-m17-m20-n3-hommes',
    'Championnat de France M17 / M20 N3 hommes',
    { categories: M17_M20, team: false, championship: N3, genders: [Gender.MALE] },
    '21.4 — tour de poules à 7 ou 6, nombre identique de tireurs par poule, décalage par club, jusqu’à 25 % d’éliminés (25 % par défaut, à régler par le DT) ; tableau sans repêchage',
    poolsThenTableau(UP_TO_25)
  ),
  ffe(
    'ind-seniors-n1',
    'Championnat de France seniors N1',
    { categories: [Category.SENIOR], team: false, championship: N1 },
    '25.1 — tableau d’élimination directe sans repêchage, sans poule',
    formulaV2([tableau({ maxScore: 15 })])
  ),
  ffe(
    'ind-seniors-n2',
    'Championnat de France seniors N2',
    { categories: [Category.SENIOR], team: false, championship: N2 },
    '25.2 — tableau d’élimination directe sans repêchage, sans poule, hommes et dames',
    formulaV2([tableau({ maxScore: 15 })])
  ),
  ffe(
    'ind-seniors-n3',
    'Championnat de France seniors N3',
    { categories: [Category.SENIOR], team: false, championship: N3 },
    `25.3, 25.4 — dames et hommes : ${N3_UP_TO}`,
    poolsThenTableau(UP_TO_20)
  ),
  ffe(
    'ind-challenge-m13',
    'Challenge de France M13',
    { categories: [Category.U13], team: false, championship: 'Challenge de France' },
    '16.1, 16.2 — 1 tour de poules à 7 ou 6, décalage par club, sans éliminé ; tableau d’élimination directe. Touches M13 : 4 et 8 (défaut de BPM)',
    poolsThenTableau(ALL, { pool: 4, table: 8 })
  ),
  ffe(
    'ind-fete-des-jeunes-m15',
    'Fête des Jeunes M15, ½ finale et finale',
    { categories: [Category.U15], team: false, championship: 'Fête des Jeunes' },
    '17.1.3, 17.1.4 — 1 tour de poules à 7 ou 6, décalage par club, sans éliminé ; tableau d’élimination directe',
    poolsThenTableau(ALL)
  ),

  // ── Équipes (relais FIE : 3 titulaires, 1 remplaçant, 45 touches) ──
  ffe(
    'eq-seniors-finale-n1-n2',
    'Finale des championnats de France par équipes seniors N1 et N2',
    { categories: [Category.SENIOR], team: true, championship: `${N1}|${N2}` },
    `26.1, 9.2.2 — ${TEAM_RELAY} ; tableau d’élimination directe, toutes les places tirées ; classement initial au classement national saisi (championnats N-1), hommes et dames`,
    teamTableau({ thirdPlace: true, allPlaces: true }, 'entered')
  ),
  ffe(
    'eq-seniors-n3',
    'Championnat de France par équipes seniors N3',
    { categories: [Category.SENIOR], team: true, championship: N3 },
    `26.2, 9.2.1 — ${TEAM_RELAY} ; tableau d’élimination directe, match pour la 3e place et tableau de classement de 5 à 8 ; classement initial aux numéros de série, dames et hommes`,
    teamTableau({ thirdPlace: true, allPlaces: true, placesUpTo: 8 }, 'ffe')
  ),
  ffe(
    'eq-m17-m20-finale-n1-n2',
    'Championnat de France par équipes M17 / M20 N1 et N2',
    { categories: M17_M20, team: true, championship: `${N1}|${N2}` },
    `21.5.1, 9.2.1 — ${TEAM_RELAY} ; 8 équipes classées selon la ½ finale (rang saisi), tableau d’élimination directe, match pour la 3e place ; les perdants des quarts tirent les demi-finales de N2 (places 5 à 8)`,
    teamTableau({ thirdPlace: true, allPlaces: true, placesUpTo: 8 }, 'ffe')
  ),
  ffe(
    'eq-m17-m20-n3',
    'Championnat de France par équipes M17 / M20 N3',
    { categories: M17_M20, team: true, championship: N3 },
    `21.5.2, 9.2.1 — ${TEAM_RELAY} ; tableau d’élimination directe, décalage par club au premier tour, match pour la 3e place ; équipes de la ½ finale classées de 1 à 4 (rang saisi), les autres aux numéros de série`,
    teamTableau({ thirdPlace: true }, 'ffe')
  ),
];
