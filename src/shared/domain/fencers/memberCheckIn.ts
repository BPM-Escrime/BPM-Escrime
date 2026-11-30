/**
 * BPM - Escrime - Pointage par carte de membre du Mode Club (#2383, docs/adr/0051)
 * Lien carte → tireur par la licence normalisée ; repli par nom, jamais de pointage automatique.
 * Licensed under GPL-3.0
 */
import { normalizeIdentity } from '../../utils/personIdentity';

/** Licence comparable : sans espaces, majuscules ; vide → null */
export function normalizeLicense(license: unknown): string | null {
  if (typeof license !== 'string' && typeof license !== 'number') return null;
  const l = String(license).replace(/\s+/g, '').toUpperCase();
  return l ? l : null;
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
 * Candidats au pointage par nom : nom et prénom normalisés égaux (`normalizeIdentity`). Prénom vide : nom seul.
 * Ne pointe rien : l'écran confirme (un résultat) ou fait choisir (plusieurs).
 */
export function fencersMatchingName<F extends Named>(
  fencers: F[],
  lastName: unknown,
  firstName: unknown
): F[] {
  const last = normalizeIdentity(lastName);
  if (!last) return [];
  const first = normalizeIdentity(firstName);
  return fencers.filter(
    f =>
      normalizeIdentity(f.lastName) === last && (!first || normalizeIdentity(f.firstName) === first)
  );
}
