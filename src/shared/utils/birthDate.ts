/**
 * BPM - Escrime - Jour calendaire AAAA-MM-JJ : date de naissance, date de l'épreuve (saisie,
 * import, contrat) et jour courant local
 * Licensed under GPL-3.0
 */

const pad2 = (n: number) => String(n).padStart(2, '0');

/**
 * Jour AAAA-MM-JJ d'une date de naissance. Texte AAAA-MM-JJ gardé tel quel. Date à minuit local
 * (fichiers FFF, XML, saisie) : jour local, sinon minuit UTC (base) : jour UTC. Évite la veille
 * à l'est de Greenwich (date de naissance décalée d'un jour à l'import).
 */
export const isoDay = (v: unknown): string | null => {
  if (!v) return null;
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim())) return v.trim();
  const date = v instanceof Date ? v : new Date(String(v));
  if (Number.isNaN(date.getTime())) return null;
  const localMidnight =
    date.getHours() === 0 &&
    date.getMinutes() === 0 &&
    date.getSeconds() === 0 &&
    date.getMilliseconds() === 0;
  return localMidnight
    ? `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
    : date.toISOString().slice(0, 10);
};

/**
 * Jour AAAA-MM-JJ local de `date` (par défaut maintenant) : jamais toISOString, qui donne le jour
 * UTC (la veille en France entre minuit et 1 h ou 2 h, le lendemain le soir en Amérique).
 */
export const localToday = (date: Date = new Date()): string =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

/** Jour AAAA-MM-JJ saisi → date à minuit local (relu à l'identique par isoDay) */
export const birthDateOf = (day: string): Date | undefined => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day.trim());
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : undefined;
};

/** Année de naissance « AAAA » à afficher, même jour que isoDay (sans décalage de fuseau). */
export const birthYearOf = (v: unknown): string | null => isoDay(v)?.slice(0, 4) ?? null;

/**
 * Même jour (isoDay) à minuit local : entrée des règles du domaine qui lisent le jour en heure
 * locale (catégorie d'âge, saison). Minuit UTC en base : sinon la veille à l'ouest de Greenwich.
 */
export const localDayDate = (v: unknown): Date | undefined => {
  const day = isoDay(v);
  return day ? birthDateOf(day) : undefined;
};
