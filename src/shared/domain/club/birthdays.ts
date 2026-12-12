/**
 * BPM - Escrime - Mode Club (#2681) : anniversaires proches. Fenêtre de ± 3 jours autour du
 * jour courant (veille, jour même, lendemain…). Pur : le jour AAAA-MM-JJ est injecté
 * (docs/adr/0002). Seule une date complète AAAA-MM-JJ compte (une année seule ne suffit pas).
 * Licensed under GPL-3.0
 */

/** Demi-fenêtre en jours : 3 jours avant, jour même, 3 jours après */
export const BIRTHDAY_WINDOW_DAYS = 3;

const DAY_MS = 86_400_000;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Numéro de jour depuis l'époque, sans heure ni fuseau (AAAA-MM-JJ en UTC) */
const dayNumber = (year: number, month: number, day: number): number =>
  Date.UTC(year, month - 1, day) / DAY_MS;

/**
 * Écart en jours entre l'anniversaire de la personne et `today` (AAAA-MM-JJ), en prenant
 * l'occurrence la plus proche (année précédente, courante ou suivante) : négatif = anniversaire
 * passé, 0 = aujourd'hui, positif = à venir. null si la date de naissance n'est pas complète.
 */
export const birthdayOffsetDays = (birthDate: string | undefined, today: string): number | null => {
  if (!birthDate || !ISO_DAY.test(birthDate) || !ISO_DAY.test(today)) return null;
  const [, month, day] = birthDate.split('-').map(Number);
  const year = Number(today.slice(0, 4));
  const now = dayNumber(...splitDay(today));
  let best: number | null = null;
  for (const y of [year - 1, year, year + 1]) {
    const offset = dayNumber(y, month, day) - now;
    if (best === null || Math.abs(offset) < Math.abs(best)) best = offset;
  }
  return best;
};

/**
 * Âge atteint (ou qui sera atteint) à l'occurrence la plus proche de l'anniversaire de `today`.
 * null si la date de naissance n'est pas complète. Pur : pas de `new Date()`.
 */
export const birthdayTurningAge = (birthDate: string | undefined, today: string): number | null => {
  const offset = birthdayOffsetDays(birthDate, today);
  if (offset === null || !birthDate) return null;
  const birthYear = Number(birthDate.slice(0, 4));
  // Jour de l'occurrence retenue (écart `offset` depuis `today`), puis son année
  const occurrenceYear = new Date(
    (dayNumber(...splitDay(today)) + offset) * DAY_MS
  ).getUTCFullYear();
  return occurrenceYear - birthYear;
};

/** true si l'anniversaire tombe dans la fenêtre (± BIRTHDAY_WINDOW_DAYS) */
export const isBirthdaySoon = (birthDate: string | undefined, today: string): boolean => {
  const offset = birthdayOffsetDays(birthDate, today);
  return offset !== null && Math.abs(offset) <= BIRTHDAY_WINDOW_DAYS;
};

/** Membres (actifs) dont l'anniversaire est dans la fenêtre, du plus proche au plus lointain */
export const membersWithBirthdaySoon = <
  T extends { birthDate?: string; active: boolean; lastName: string; firstName: string },
>(
  members: readonly T[],
  today: string
): T[] =>
  members
    .filter(m => m.active && isBirthdaySoon(m.birthDate, today))
    .sort(
      (a, b) =>
        Math.abs(birthdayOffsetDays(a.birthDate, today) ?? 0) -
          Math.abs(birthdayOffsetDays(b.birthDate, today) ?? 0) ||
        a.lastName.localeCompare(b.lastName) ||
        a.firstName.localeCompare(b.firstName)
    );

const splitDay = (day: string): [number, number, number] => {
  const [y, m, d] = day.split('-').map(Number);
  return [y, m, d];
};

/**
 * Prénoms et noms des membres à ± 3 jours, depuis des lignes « AAAA-MM-JJ|prénom|nom »
 * (une par membre actif, séparées par un saut de ligne, telles que les rend la base).
 */
export const birthdaysSoonFromRows = (rows: string | null | undefined, today: string): string[] => {
  const members = (rows ?? '')
    .split('\n')
    .filter(Boolean)
    .map(line => {
      const [birthDate = '', firstName = '', lastName = ''] = line.split('|');
      return { birthDate, firstName, lastName, active: true };
    });
  return membersWithBirthdaySoon(members, today).map(m => `${m.firstName} ${m.lastName}`);
};
