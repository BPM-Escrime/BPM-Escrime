/**
 * BPM - Escrime - Modèles fournis par l'application (docs/adr/0033), lecture seule
 * Source « bpm » : les réglages par défaut de l'application, sans prétention réglementaire.
 * Les modèles fédéraux (FIE, FFE, ASL), un fichier par source et saison, sont assemblés ici
 * dans `providedTemplates()` (docs/adr/0047).
 * - standard : réglages de la fenêtre « Nouvelle compétition » pour l'arme, la catégorie et
 *   le type d'épreuve (buildDefaultCompetitionSettings), dont la 3e place du Sabre Laser
 *   individuel (#2370, docs/adr/0047 amendée le 2026-12-14) ;
 * - two_rounds : 2 tours de poules (tous qualifiés) puis le tableau, 3e place comme le standard ;
 * - pools_only : poules seules, classement aux poules, sans 3e place ;
 * - other : formule par défaut de l'arme « Autre » ;
 * - rapieres : Tournoi des rapières (#2013 D8), arme « Autre », formule en briques (ADR-0043).
 * Licensed under GPL-3.0
 */

import { rapieresFormula } from '../rapieresFormula';
import { Category, CompetitionSettings, Weapon } from '../../../types';
import { buildDefaultCompetitionSettings } from '../../../utils/defaultCompetitionSettings';
import { createDefaultCustomFormula } from '../../../utils/tournamentTemplates';
import { draftFromSettings } from '../formulaDraft';
import { normalizeCustomFormula } from '../formulaFrieze';
import type { FormulaTemplate } from '../formulaTemplate';
import { FIE_2026_2027 } from './fie-2026-2027';
import { FFE_2025_2026 } from './ffe-2025-2026';
import { FFE_EPEE_2025_2026 } from './ffe-2025-2026-epee';
import { ASL_2026_2027 } from './asl-2026-2027';

const WEAPON_NAMES: Record<string, string> = {
  [Weapon.EPEE]: 'Épée',
  [Weapon.FOIL]: 'Fleuret',
  [Weapon.SABRE]: 'Sabre',
  [Weapon.LASER]: 'Sabre Laser',
};

const CATEGORY_NAMES: Record<Category, string> = {
  [Category.U9]: 'M9',
  [Category.U11]: 'M11',
  [Category.U13]: 'M13',
  [Category.U15]: 'M15',
  [Category.U17]: 'M17',
  [Category.U20]: 'M20',
  [Category.U23]: 'M23',
  [Category.SENIOR]: 'Seniors',
  [Category.V35]: '+35',
  [Category.V1]: 'V1',
  [Category.V2]: 'V2',
  [Category.V3]: 'V3',
  [Category.V4]: 'V4',
};

const CODE_NAMES: Record<string, string> = {
  standard: 'Standard',
  two_rounds: '2 tours de poules + tableau',
  pools_only: 'Poules seules',
};

/**
 * Modèles « bpm » par brouillon : proposés (`offered`) ou retirés de l'offre. Les retirés
 * (équipes en relais FIE, Sabre Laser compris depuis #2370 : ni 2 tours, ni poules seules, G0 #1948,
 * docs/adr/0044) restent connus pour l'origine des épreuves existantes (docs/adr/0047,
 * Conséquences, amendée le 2026-11-29)
 */
function draftTemplates(): { offered: FormulaTemplate[]; retired: FormulaTemplate[] } {
  const offered: FormulaTemplate[] = [];
  const retired: FormulaTemplate[] = [];
  for (const weapon of [Weapon.EPEE, Weapon.FOIL, Weapon.SABRE, Weapon.LASER]) {
    for (const team of [false, true]) {
      for (const category of Object.values(Category)) {
        const settings = buildDefaultCompetitionSettings({
          weapon,
          category,
          isTeamEvent: team,
        }) as CompetitionSettings;
        const standard = draftFromSettings(weapon, category, settings);
        const variants = {
          standard,
          two_rounds: { ...standard, poolRounds: 2, poolRoundQualifiers: [0] },
          // Sans tableau, pas de 3e place : la 3e place du standard Sabre Laser individuel
          // ne passe pas aux poules seules (#2370, docs/adr/0047 amendée le 2026-12-14)
          pools_only: { ...standard, hasDirectElimination: false, thirdPlaceMatch: false },
        };
        // Épreuve par équipes en relais FIE (toutes armes, Sabre Laser compris : format par
        // défaut `fie-relay`, #2370) : un tour de poules puis un tableau, ou un tableau seul
        // (docs/adr/0044) ; ni 2 tours, ni poules seules
        const relay = team;
        for (const [code, draft] of Object.entries(variants)) {
          (relay && code !== 'standard' ? retired : offered).push({
            id: `bpm/${weapon}/${category}/${team ? 'team' : 'ind'}/${code}`,
            source: 'provided',
            code,
            name: `${CODE_NAMES[code]} · ${WEAPON_NAMES[weapon]} · ${CATEGORY_NAMES[category]}${
              team ? ' · équipes' : ''
            }`,
            applies: { weapons: [weapon], categories: [category], team },
            body: { kind: 'draft', draft },
          });
        }
      }
    }
  }
  return { offered, retired };
}

function otherTemplates(): FormulaTemplate[] {
  const formula = normalizeCustomFormula(createDefaultCustomFormula());
  // Identifiants de phase stables : le catalogue est identique d'un chargement à l'autre
  const stable = {
    ...formula,
    phases: formula.phases.map((p, i) => ({ ...p, id: `bpm-phase-${i + 1}` })),
  };
  return [
    {
      id: 'bpm/C/standard',
      source: 'provided',
      code: 'standard',
      name: 'Standard · Autre',
      applies: { weapons: [Weapon.CUSTOM] },
      body: { kind: 'custom', formula: stable },
    },
    {
      id: 'bpm/C/rapieres',
      source: 'provided',
      code: 'rapieres',
      name: 'Tournoi des rapières',
      applies: { weapons: [Weapon.CUSTOM] },
      // Formule v2 en briques (docs/adr/0043, F4e) : un tour en vagues par niveau, binômes, tableau,
      // filtres du classement, départage par la victoire
      body: { kind: 'formula', formula: rapieresFormula(), other: true },
    },
  ];
}

let catalogue: FormulaTemplate[] | null = null;
let retired: FormulaTemplate[] | null = null;

/** Modèles fédéraux, un fichier par source et saison (docs/adr/0047) */
export const FEDERAL_TEMPLATES: readonly FormulaTemplate[] = [
  ...FIE_2026_2027,
  ...FFE_2025_2026,
  ...FFE_EPEE_2025_2026,
  ...ASL_2026_2027,
];

/** Modèles fournis, calculés une fois (lecture seule) : « bpm » puis fédéraux */
export function providedTemplates(): FormulaTemplate[] {
  catalogue ??= Object.freeze([
    ...draftTemplates().offered,
    ...otherTemplates(),
    ...FEDERAL_TEMPLATES,
  ]) as FormulaTemplate[];
  return catalogue;
}

/**
 * Modèles « bpm » retirés de l'offre (équipes en relais FIE : `…/team/two_rounds` et
 * `…/team/pools_only`), jamais proposés ni appliqués : ils ne servent qu'à résoudre l'origine
 * d'une épreuve existante, pour son badge Standard / Adaptée / Libre (docs/adr/0047)
 */
export function retiredTemplates(): FormulaTemplate[] {
  retired ??= Object.freeze(draftTemplates().retired) as FormulaTemplate[];
  return retired;
}

/**
 * Modèles où chercher l'origine d'une épreuve : ceux donnés (fournis et personnels) puis les
 * retirés. Pour `formulaDeviations` et l'affichage de l'origine, jamais pour proposer ou appliquer.
 */
export function withRetiredTemplates(templates: readonly FormulaTemplate[]): FormulaTemplate[] {
  const known = new Set(templates.map(t => t.id));
  return [...templates, ...retiredTemplates().filter(t => !known.has(t.id))];
}

/** Modèle d'origine d'une épreuve : fournis, personnels puis retirés ; undefined : inconnu */
export function templateForOrigin(
  id: string | undefined,
  templates: readonly FormulaTemplate[]
): FormulaTemplate | undefined {
  return id ? withRetiredTemplates(templates).find(t => t.id === id) : undefined;
}
