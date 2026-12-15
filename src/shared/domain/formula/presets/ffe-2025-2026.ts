/**
 * BPM - Escrime - Modèles fédéraux FFE, fleuret, saison 2025-2026 (docs/adr/0047), lecture seule
 * Source : FFE, Règlement sportif fleuret 2025-2026, mis à jour le 01-09-2025. Il renvoie à la FIE
 * pour ce qu'il ne précise pas (art. 1) : relais FIE (o.97, o.99), 3e place, tableau strict.
 * Tous « à valider ». Arme fleuret seulement : l'épée est dans ffe-2025-2026-epee.ts, le règlement
 * du sabre n'est pas fourni.
 * - « jusqu'à N % d'éliminés » : N % par défaut, **à régler par le DT** ;
 * - décalage par club : séparation par club du tirage des poules (défaut de BPM) ;
 * - touches et chronos : valeurs par défaut de BPM (règles du jeu, non fournies) ;
 * - sexe (`genders`) : quand la formule d'un même championnat diffère entre dames et hommes,
 *   un modèle par sexe ;
 * - motifs de championnat : à confirmer sur des XML réels de l'extranet.
 * - épreuves nationales M17 / M20 sur 1,5 jour (19.1.1, 19.2.1) : qualificative et nationale dans
 *   la même épreuve, entrées directes et effectif cible (docs/adr/0048) ; ex aequo à la coupe :
 *   départage d'ADR-0040, barrage hors G5.
 * Non livré : seniors sur 1,5 jour (23.1 Île-de-France, 23.2 : entrées par le classement FIE et
 * le classement FFE, non par une plage du rang d'entrée, et nombre X de qualifiés des poules
 * variable), M23 et vétérans (catégories absentes, #2371), Fête des Jeunes M15 par équipes, M13
 * mixte par équipes, vétérans par équipes.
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
const SOURCE = 'FFE, Règlement sportif fleuret 2025-2026 (01-09-2025)';
const M17_M20 = [Category.U17, Category.U20];
const N1 = 'N1|Nationale 1';
const N2 = 'N2|Nationale 2';
const N3 = 'N3|Nationale 3';

const ALL: AdvancementRule = { mode: 'all' };
/** « jusqu'à 30 % d'éliminés » : 70 % qualifiés par défaut, à régler par le DT */
const UP_TO_30: AdvancementRule = { mode: 'percentage', percentage: 70 };
/** « jusqu'à 20 % d'éliminés » : 80 % qualifiés par défaut, à régler par le DT */
const UP_TO_20: AdvancementRule = { mode: 'percentage', percentage: 80 };

/** Individuel : un tour de poules puis le tableau sans repêchage */
const poolsThenTableau = (
  size: { sizeMin: number; sizeMax: number },
  qualification: AdvancementRule,
  scores = { pool: 5, table: 15 }
) =>
  formulaV2([
    poolRound({ ...size, maxScore: scores.pool, qualification }),
    tableau({ maxScore: scores.table }),
  ]);
const SIX_SEVEN = { sizeMin: 6, sizeMax: 7 };
const FIVE_SIX = { sizeMin: 5, sizeMax: 6 };

/**
 * Épreuve nationale sur 1,5 jour (19.1.1, 19.2.1 ; docs/adr/0048) : qualificative (tour de poules
 * à 7 ou 6, jusqu'à 30 % d'éliminés), `direct` premiers des poules qualifiés directement, tableau
 * qui qualifie `stopAt` tireurs ; nationale de `target` tireurs (directs puis issus du tableau,
 * placés selon la qualificative) en poules de 7, `qualified` qualifiés, tableau sans repêchage ;
 * `abandonLast` : abandon pendant les poules de la nationale d'un tireur issu de la qualificative
 * classé dernier de la nationale (19.2.1, docs/adr/0083 ; pas en 19.1.1)
 */
const nationalOnePointFive = (o: {
  direct: number;
  stopAt: number;
  target: number;
  qualified: number;
  abandonLast?: boolean;
}) =>
  formulaV2([
    {
      ...poolRound({ ...SIX_SEVEN, maxScore: 5, qualification: UP_TO_30 }),
      id: 'qualificative',
    },
    tableau({ id: 'tableau-qualificatif', maxScore: 15, stopAt: o.stopAt }),
    {
      ...poolRound({
        sizeMin: 7,
        sizeMax: 7,
        maxScore: 5,
        qualification: { mode: 'fixed_count', count: o.qualified },
      }),
      id: 'nationale',
      entries: [{ from: 'qualificative', ranks: { from: 1, to: o.direct } }],
      target: o.target,
      ...(o.abandonLast ? { abandonLast: true } : {}),
    },
    tableau({ id: 'tableau-national', maxScore: 15 }),
  ]);
const ONE_POINT_FIVE =
  'ex aequo à la coupe : départage d’ADR-0040 (barrage hors G5) ; jusqu’à 30 % d’éliminés : 30 % par défaut, à régler par le DT';

/** Équipes : tableau seul, relais FIE (3 titulaires, 1 remplaçant, 45 touches) */
const teamTableau = (t: Partial<TableauPhase>, teamEntryRanking: TeamEntryRankingRule) =>
  formulaV2([tableau({ maxScore: RELAY_TARGET, ...t })], {
    teamMatch: fieRelay(1),
    teamEntryRanking,
  });

/** Modèle FFE fleuret « à valider », domaine national */
function ffe(
  slug: string,
  name: string,
  applies: Omit<FormulaTemplateApplies, 'weapons' | 'domains'>,
  reference: string,
  formula: ReturnType<typeof formulaV2>
): FormulaTemplate {
  return {
    id: `ffe-2025-2026/fleuret-${slug}`,
    source: 'provided',
    name: `FFE fleuret · ${name}`,
    applies: { weapons: [Weapon.FOIL], domains: ['N'], ...applies },
    validation: TO_VALIDATE,
    season: SEASON,
    reference: `${SOURCE} : ${reference}`,
    body: { kind: 'formula', formula },
  };
}

const M17_M20_N1_N2_HOMMES =
  'tour de poules à 6 ou 5, nombre identique de tireurs par poule, décalage par club, sans éliminé ; tableau sans repêchage';
const M17_M20_N2_DAMES_N3_HOMMES =
  'tour de poules à 7 ou 6, nombre identique de tireurs par poule, décalage par club, jusqu’à 20 % d’éliminés (20 % par défaut, à régler par le DT) ; tableau sans repêchage';

export const FFE_2025_2026: readonly FormulaTemplate[] = [
  // ── Individuel ──
  ffe(
    'ind-nationale-1-jour',
    'Épreuve nationale sur 1 jour, Semaine du fleuret',
    { categories: [Category.U17, Category.U20, Category.SENIOR], team: false },
    '18.3, 19.1.2, 19.2.2, 23.1 (province) — 1 tour de poules à 7 ou 6, décalage par club, jusqu’à 30 % d’éliminés (30 % par défaut, à régler par le DT) ; tableau sans repêchage',
    poolsThenTableau(SIX_SEVEN, UP_TO_30)
  ),
  ffe(
    'ind-nationale-m17-dames-1-5-jour',
    'Épreuve nationale M17 dames sur 1,5 jour',
    { categories: [Category.U17], team: false, genders: [Gender.FEMALE] },
    `19.1.1 — qualificative : 1 tour de poules à 7 ou 6, décalage par club, 17 qualifiées pour la nationale à l’issue des poules, tableau qui qualifie 32 tireuses ; nationale de 49 : tour de poules à 7, décalage par club, 42 qualifiées, tableau sans repêchage ; ${ONE_POINT_FIVE}`,
    nationalOnePointFive({ direct: 17, stopAt: 32, target: 49, qualified: 42 })
  ),
  ffe(
    'ind-nationale-m17-m20-hommes-1-5-jour',
    'Épreuve nationale M17 / M20 hommes sur 1,5 jour',
    { categories: M17_M20, team: false, genders: [Gender.MALE] },
    `19.2.1 — qualificative : 1 tour de poules à 7 ou 6, décalage par club, 34 qualifiés pour la nationale à l’issue des poules, tableau qui qualifie 64 tireurs ; nationale de 98 : tour de poules à 7, décalage par club, 88 qualifiés, tableau sans repêchage, tireurs placés dans les poules selon la qualificative ; abandon pendant le tour de poules d’un tireur issu de la qualificative classé dernier de la nationale (ADR-0083) ; ${ONE_POINT_FIVE}`,
    nationalOnePointFive({ direct: 34, stopAt: 64, target: 98, qualified: 88, abandonLast: true })
  ),
  ffe(
    'ind-m17-m20-n1',
    'Championnat de France M17 / M20 N1',
    { categories: M17_M20, team: false, championship: N1 },
    `21.1 — ${M17_M20_N1_N2_HOMMES}`,
    poolsThenTableau(FIVE_SIX, ALL)
  ),
  ffe(
    'ind-m17-m20-n2-hommes',
    'Championnat de France M17 / M20 N2 hommes',
    { categories: M17_M20, team: false, championship: N2, genders: [Gender.MALE] },
    `21.2 — ${M17_M20_N1_N2_HOMMES}`,
    poolsThenTableau(FIVE_SIX, ALL)
  ),
  ffe(
    'ind-m17-m20-n2-dames',
    'Championnat de France M17 / M20 N2 dames',
    { categories: M17_M20, team: false, championship: N2, genders: [Gender.FEMALE] },
    `21.3 — ${M17_M20_N2_DAMES_N3_HOMMES}`,
    poolsThenTableau(SIX_SEVEN, UP_TO_20)
  ),
  ffe(
    'ind-m17-m20-n3-hommes',
    'Championnat de France M17 / M20 N3 hommes',
    { categories: M17_M20, team: false, championship: N3, genders: [Gender.MALE] },
    `21.4 — ${M17_M20_N2_DAMES_N3_HOMMES}`,
    poolsThenTableau(SIX_SEVEN, UP_TO_20)
  ),
  ffe(
    'ind-seniors-n1',
    'Championnat de France seniors N1',
    { categories: [Category.SENIOR], team: false, championship: N1 },
    '24.1 — tableau d’élimination directe sans repêchage, sans poule',
    formulaV2([tableau({ maxScore: 15 })])
  ),
  ffe(
    'ind-seniors-n2-hommes',
    'Championnat de France seniors N2 hommes',
    { categories: [Category.SENIOR], team: false, championship: N2, genders: [Gender.MALE] },
    '24.2 — tableau d’élimination directe sans repêchage, sans poule',
    formulaV2([tableau({ maxScore: 15 })])
  ),
  ffe(
    'ind-seniors-n2-dames',
    'Championnat de France seniors N2 dames',
    { categories: [Category.SENIOR], team: false, championship: N2, genders: [Gender.FEMALE] },
    '24.3 — tour de poules à 7 ou 6, décalage par club, sans éliminée ; tableau sans repêchage',
    poolsThenTableau(SIX_SEVEN, ALL)
  ),
  ffe(
    'ind-seniors-n3-hommes',
    'Championnat de France seniors N3 hommes',
    { categories: [Category.SENIOR], team: false, championship: N3, genders: [Gender.MALE] },
    '24.4 — tour de poules à 7 ou 6, décalage par club, jusqu’à 20 % d’éliminés (20 % par défaut, à régler par le DT) ; tableau sans repêchage',
    poolsThenTableau(SIX_SEVEN, UP_TO_20)
  ),
  ffe(
    'ind-challenge-m13',
    'Challenge de France M13',
    { categories: [Category.U13], team: false, championship: 'Challenge de France' },
    '16.1, 16.2 — 1 tour de poules à 7 ou 6, décalage par club, sans éliminé ; tableau d’élimination directe. Touches M13 : 4 et 8 (défaut de BPM)',
    poolsThenTableau(SIX_SEVEN, ALL, { pool: 4, table: 8 })
  ),
  ffe(
    'ind-fete-des-jeunes-m15',
    'Fête des Jeunes M15, ½ finale et finale',
    { categories: [Category.U15], team: false, championship: 'Fête des Jeunes' },
    '17.1.3, 17.1.4 — 1 tour de poules à 7 ou 6, décalage par club, sans éliminé ; tableau d’élimination directe',
    poolsThenTableau(SIX_SEVEN, ALL)
  ),

  // ── Équipes (relais FIE : 3 titulaires, 1 remplaçant, 45 touches) ──
  ffe(
    'eq-seniors-n1',
    'Championnat de France par équipes seniors N1',
    { categories: [Category.SENIOR], team: true, championship: N1 },
    '25.1, 9.2.2 — tableau d’élimination directe, toutes les places tirées ; classement initial au rang saisi (championnats N-1), tirage au sort par groupes de 2',
    teamTableau({ thirdPlace: true, allPlaces: true, draw: 'pairs' }, 'entered')
  ),
  ffe(
    'eq-seniors-n2-hommes',
    'Championnat de France par équipes seniors N2 hommes',
    { categories: [Category.SENIOR], team: true, championship: N2, genders: [Gender.MALE] },
    '25.1, 9.2.2 — tableau d’élimination directe, toutes les places tirées ; classement initial au rang saisi (championnats N-1), tirage au sort par groupes de 2',
    teamTableau({ thirdPlace: true, allPlaces: true, draw: 'pairs' }, 'entered')
  ),
  ffe(
    'eq-seniors-n2-dames',
    'Championnat de France par équipes seniors N2 dames',
    { categories: [Category.SENIOR], team: true, championship: N2, genders: [Gender.FEMALE] },
    '25.2, 9.2.1 — tableau d’élimination directe, match pour la 3e place et tableau de classement de 5 à 8 ; classement initial aux numéros de série',
    teamTableau({ thirdPlace: true, allPlaces: true, placesUpTo: 8 }, 'ffe')
  ),
  ffe(
    'eq-seniors-n3-hommes',
    'Championnat de France par équipes seniors N3 hommes',
    { categories: [Category.SENIOR], team: true, championship: N3, genders: [Gender.MALE] },
    '25.3, 9.2.1 — tableau d’élimination directe, match pour la 3e place et tableau de classement de 5 à 8 ; classement initial aux numéros de série',
    teamTableau({ thirdPlace: true, allPlaces: true, placesUpTo: 8 }, 'ffe')
  ),
  ffe(
    'eq-m17-m20-demi-finale',
    'Équipes M17 / M20, ½ finale',
    { categories: M17_M20, team: true, championship: '½ finale|1/2 finale|demi-finale' },
    '20, 9.2.1 — tableau d’élimination directe, toutes les places tirées à partir du tableau de 16 ; classement initial aux numéros de série',
    teamTableau({ thirdPlace: true, allPlaces: true, placesUpTo: 16 }, 'ffe')
  ),
  ffe(
    'eq-m17-m20-finale-n1-n2',
    'Championnat de France par équipes M17 / M20 N1 et N2',
    { categories: M17_M20, team: true, championship: `${N1}|${N2}` },
    '21.5.1, 9.2.1 — 8 équipes, tableau d’élimination directe, match pour la 3e place ; les perdants des quarts tirent les demi-finales de N2 (places 5 à 8)',
    teamTableau({ thirdPlace: true, allPlaces: true, placesUpTo: 8 }, 'ffe')
  ),
  ffe(
    'eq-m17-m20-n3',
    'Championnat de France par équipes M17 / M20 N3',
    { categories: M17_M20, team: true, championship: N3 },
    '21.5.2, 21.5.3, 9.2.1 — tableau d’élimination directe, match pour la 3e place ; classement initial aux numéros de série',
    teamTableau({ thirdPlace: true }, 'ffe')
  ),
];
