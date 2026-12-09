/**
 * BPM - Escrime - Étiquette compacte de l'épreuve pour les en-têtes de feuilles (#2491)
 * Catégorie puis sexe : « M11 F », « M13 H », « Senior M » (F : femmes, H : hommes, M : mixte).
 * Licensed under GPL-3.0
 */

/** Code de catégorie (`Category`) → libellé court de l'en-tête */
const CATEGORY_TAGS: Record<string, string> = {
  U9: 'M9',
  U11: 'M11',
  U13: 'M13',
  U15: 'M15',
  U17: 'M17',
  U20: 'M20',
  U23: 'M23',
  SEN: 'Senior',
  SENIOR: 'Senior',
  V35: '+35',
  V1: 'V1',
  V2: 'V2',
  V3: 'V3',
  V4: 'V4',
};

/** Code de sexe (`Gender`) → lettre de l'en-tête : M masculin → H, F féminin → F, X mixte → M */
const GENDER_TAGS: Record<string, string> = {
  M: 'H',
  F: 'F',
  X: 'M',
};

/**
 * Étiquette de l'épreuve (catégorie + sexe). Les métadonnées viennent de l'épreuve,
 * jamais d'un tireur. Un élément absent est omis ; code inconnu repris tel quel.
 */
export function epreuveTagOf(
  category: string | null | undefined,
  gender: string | null | undefined
): string {
  const cat = category ? (CATEGORY_TAGS[category] ?? category) : '';
  const sex = gender ? (GENDER_TAGS[gender] ?? gender) : '';
  return [cat, sex].filter(Boolean).join(' ');
}
