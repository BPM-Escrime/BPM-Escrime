/**
 * Mot de passe initial de l'image Raspberry Pi (docs/adr/0075 § 2) : 16 caractères au moins, alphabet
 * sans caractères ambigus, généré sur l'appareil. Règle pure : le hasard est injecté (docs/adr/0002).
 */

/** Sans `0`, `O`, `1`, `l`, `I` (ADR-0075 § 2) */
export const INITIAL_PASSWORD_ALPHABET =
  'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const INITIAL_PASSWORD_LENGTH = 16;

/** Octets aléatoires : `(n) => octets` (crypto.randomBytes côté main, suite fixe en test) */
export type RandomBytes = (count: number) => ArrayLike<number>;

/**
 * Tire sans biais (rejet des octets au-delà du plus grand multiple de la taille de l'alphabet).
 * Le hasard doit être fourni par un générateur cryptographique.
 */
export function generateInitialPassword(random: RandomBytes): string {
  const size = INITIAL_PASSWORD_ALPHABET.length;
  const limit = 256 - (256 % size);
  let out = '';
  while (out.length < INITIAL_PASSWORD_LENGTH) {
    const bytes = random(INITIAL_PASSWORD_LENGTH * 2);
    for (let i = 0; i < bytes.length && out.length < INITIAL_PASSWORD_LENGTH; i++) {
      const b = bytes[i];
      if (b < limit) out += INITIAL_PASSWORD_ALPHABET[b % size];
    }
  }
  return out;
}

/** Résultat de la commande du paquet (`--init-admin-password` / `--reset-admin-password`) */
export type AdminPasswordOutcome = 'created' | 'reset' | 'unchanged' | 'refused';

/** Code de sortie du process : 0 sauf refus (ADR-0075 § 6) */
export const adminPasswordExitCode = (outcome: AdminPasswordOutcome): 0 | 1 =>
  outcome === 'refused' ? 1 : 0;

/** Le mot de passe n'est affiché que si un nouveau mot de passe a été posé (ADR-0075 § 3) */
export const shouldShowPassword = (outcome: AdminPasswordOutcome): boolean =>
  outcome === 'created' || outcome === 'reset';
