/**
 * BPM - Escrime - Pointage par carte de membre du Mode Club (#2383, docs/adr/0051)
 * Lien carte → tireur par la licence normalisée ; repli par nom, jamais de pointage automatique.
 * Licensed under GPL-3.0
 */

/** Licence comparable : sans espaces, majuscules ; vide → null */
export function normalizeLicense(license: unknown): string | null {
  if (typeof license !== 'string' && typeof license !== 'number') return null;
  const l = String(license).replace(/\s+/g, '').toUpperCase();
  return l ? l : null;
}

/** Nom comparable : minuscules, sans accents, espaces et tirets réduits */
export function normalizePersonName(text: unknown): string {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[\s'’-]+/g, ' ')
    .trim();
}

interface Licensed {
  license?: string | null;
}

/** Tireurs de l'épreuve portant la licence (normalisée) ; liste vide si licence absente */
export function fencersWithLicense<F extends Licensed>(fencers: F[], license: unknown): F[] {
  const target = normalizeLicense(license);
  if (!target) return [];
  return fencers.filter(f => normalizeLicense(f.license) === target);
}

interface Named {
  lastName?: string | null;
  firstName?: string | null;
}

/**
 * Candidats au pointage par nom : nom et prénom normalisés égaux. Prénom vide : nom seul.
 * Ne pointe rien : l'écran confirme (un résultat) ou fait choisir (plusieurs).
 */
export function fencersMatchingName<F extends Named>(
  fencers: F[],
  lastName: unknown,
  firstName: unknown
): F[] {
  const last = normalizePersonName(lastName);
  if (!last) return [];
  const first = normalizePersonName(firstName);
  return fencers.filter(
    f =>
      normalizePersonName(f.lastName) === last &&
      (!first || normalizePersonName(f.firstName) === first)
  );
}
