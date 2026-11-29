/**
 * BPM - Escrime - Modèles fédéraux ASL (Sabre Laser), saison 2026-2027 (docs/adr/0047)
 * Source : ASL-FFE, livret 2 « Combat sportif », septembre 2026 (formule « ASL Compétition »,
 * IX ; saisons senior et M17, X et XI). Individuel seulement : la compétition par équipes est
 * « à venir » (XII). Pratique mixte (I) : aucun critère de sexe. Tous « à valider ».
 * - Combats en 15 points, 3 minutes (IX.1) ;
 * - poules « à 8 ou moins », homogènes (IX.2.2) : 5 à 8 par défaut, **à régler par le DT** ;
 * - décalage par club puis par région (IX.2) : séparation par défaut du tirage des poules ;
 * - tableau de la FIE, 3e place tirée (IX.2.3-IX.2.4, IX.5).
 * Non livré : formule Quest (VIII), pré-tournoi (IX.2.1, barrage), épreuves par équipes.
 * Licensed under GPL-3.0
 */

import { AdvancementRule, Category, Weapon } from '../../../types';
import type { FormulaTemplate, FormulaTemplateApplies } from '../formulaTemplate';
import { formulaV2, poolRound, tableau, TO_VALIDATE } from './presetBuilders';

const SEASON = '2026-2027';
const SOURCE = 'ASL-FFE, livret 2 « Combat sportif », septembre 2026';
const CFSL = 'CFSL|Championnat de France';

/** Formule « ASL Compétition » sans pré-tournoi : poules puis tableau avec 3e place */
const aslCompetition = (qualified: number) =>
  formulaV2([
    poolRound({
      sizeMin: 5,
      sizeMax: 8,
      maxScore: 15,
      qualification: { mode: 'fixed_count', count: qualified } satisfies AdvancementRule,
    }),
    tableau({ maxScore: 15, thirdPlace: true }),
  ]);

function asl(
  slug: string,
  name: string,
  applies: Omit<FormulaTemplateApplies, 'weapons' | 'team'>,
  reference: string,
  qualified: number
): FormulaTemplate {
  return {
    id: `asl-2026-2027/${slug}`,
    source: 'provided',
    name: `ASL · ${name}`,
    applies: { weapons: [Weapon.LASER], team: false, ...applies },
    validation: TO_VALIDATE,
    season: SEASON,
    reference: `${SOURCE} : ${reference}. Poules de 5 à 8 par défaut (« à 8 ou moins »), à régler par le DT`,
    body: { kind: 'formula', formula: aslCompetition(qualified) },
  };
}

export const ASL_2026_2027: readonly FormulaTemplate[] = [
  asl(
    'ind-epreuve-nationale',
    'Épreuve nationale senior',
    { categories: [Category.SENIOR], domains: ['N'] },
    'X.2, IX.2.2-IX.2.4, IX.5 — ASL Compétition sans pré-tournoi, 64 qualifiés pour le tableau',
    64
  ),
  asl(
    'ind-epreuve-internationale',
    'Épreuve internationale senior',
    { categories: [Category.SENIOR], domains: ['I'] },
    'X.3, IX.2.2-IX.2.4, IX.5 — ASL Compétition (pré-tournoi non livré), 64 qualifiés pour le tableau',
    64
  ),
  asl(
    'ind-cfsl-senior',
    'Championnat de France senior (CFSL)',
    { categories: [Category.SENIOR], domains: ['N'], championship: CFSL },
    'X.4, IX.2.2-IX.2.4, IX.5 — version CFSL, 40 combattants et 40 qualifiés pour le tableau',
    40
  ),
  asl(
    'ind-cfsl-m17',
    'Championnat de France M17 (CFSL)',
    { categories: [Category.U17], domains: ['N'], championship: CFSL },
    'XI.2, IX.2.2-IX.2.4, IX.5 — ASL Compétition, 40 combattants sur quotas, 64 qualifiés pour le tableau (tous)',
    64
  ),
];
