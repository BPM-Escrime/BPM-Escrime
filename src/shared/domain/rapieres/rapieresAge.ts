/**
 * BPM - Escrime - Tournoi des rapières : âge et catégorie des équipes (#1441)
 * Catégorie d'équipe = moyenne des années de naissance des deux tireurs
 * ((naissance 1 + naissance 2) / 2), appliquée aux tranches d'âge de la saison.
 * Âge = année de fin de saison − année de naissance (table FFE, jamais l'âge réel du jour).
 * Âge moyen décimal (ex. 39,5) arrondi au-dessus (40 → V1) (#1864).
 * Sexe d'équipe : M / F / mixte (un homme et une femme).
 * Licensed under GPL-3.0
 */

import { ageCategoryFromBirthYear } from '../fencers/ageCategory';
import {
  RapieresAgeCategory,
  RapieresFencer,
  RapieresTeamGender,
  RapieresTeamInfo,
} from './rapieres.types';

/** Année de naissance d'un tireur (depuis sa date AAAA-MM-JJ), sinon undefined */
export function rapieresBirthYear(fencer: Pick<RapieresFencer, 'birthDate'>): number | undefined {
  const m = /^(\d{4})-\d{1,2}-\d{1,2}/.exec(fencer.birthDate ?? '');
  return m ? Number(m[1]) : undefined;
}

/**
 * Catégorie d'âge pour une année de naissance (éventuellement moyenne décimale) :
 * âge atteint l'année de fin de saison (saison au 1er septembre, table FFE, #2665) − année
 * de naissance, arrondi au-dessus si la moyenne d'équipe est décimale (39,5 → 40) (#1864).
 * M20 ≤ 20 ans, Seniors 21-39, V1 40-49, V2 50-59, V3 60-69, V4 70+. Règle déplacée dans
 * `fencers/ageCategory` et `fencers/teamEntry` (docs/adr/0043) ; vue d'affichage du mode spécial.
 */
export function rapieresCategoryFromBirthYear(
  birthYear: number,
  /** Date de référence (saison) : fournie par l'appelant, domaine pur (docs/adr/0002) */
  refDate: Date
): RapieresAgeCategory {
  // Règle générique des catégories (docs/adr/0043, F4c) : l'âge moyen décimal est arrondi
  // au-dessus, donc l'année moyenne au-dessous ; les catégories jeunes se regroupent en M20.
  const category = ageCategoryFromBirthYear(Math.floor(birthYear), refDate);
  if (category === 'SEN') return 'SENIOR';
  return category.startsWith('U') ? 'M20' : (category as RapieresAgeCategory);
}

/**
 * Catégorie d'une équipe : moyenne des années de naissance connues (les deux tireurs,
 * ou le seul renseigné). Sans aucune date : catégorie saisie des tireurs (héritée).
 */
export function rapieresTeamCategory(
  info: RapieresTeamInfo,
  /** Date de référence (saison) : fournie par l'appelant, domaine pur (docs/adr/0002) */
  refDate: Date
): RapieresAgeCategory {
  const years = info.fencers
    .map(rapieresBirthYear)
    .filter((y): y is number => typeof y === 'number');
  if (years.length > 0) {
    const average = years.reduce((sum, y) => sum + y, 0) / years.length;
    return rapieresCategoryFromBirthYear(average, refDate);
  }
  return info.fencers.find(f => f.category)?.category ?? 'SENIOR';
}

/** Abréviation de catégorie (colonne « Cat. » des poules, #1864) */
export function rapieresCategoryAbbr(category: RapieresAgeCategory): string {
  if (category === 'SENIOR') return 'Sen';
  if (category === 'HANDI') return 'Hand';
  return category;
}

/** Sexe d'une équipe ; undefined si un des deux sexes n'est pas renseigné */
export function rapieresTeamGender(info: RapieresTeamInfo): RapieresTeamGender | undefined {
  const [a, b] = info.fencers.map(f => f.gender);
  if (!a || !b) return undefined;
  return a === b ? a : 'MIXED';
}
