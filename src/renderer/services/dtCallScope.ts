/**
 * BPM - Escrime - Épreuves dont l'écran suit les appels du DT (docs/adr/0059 §3) : onglets
 * ouverts et épreuves du jour. Une épreuve d'un autre jour, fermée, n'a pas de piste en cours ;
 * la base d'un poste serveur garde ses saisons, d'où le filtre (une requête et un abonnement
 * par épreuve, ADR-0029 : un compte ne s'abonne qu'à une épreuve désignée).
 * Licensed under GPL-3.0
 */

const sameLocalDay = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

export function dtCallCompetitionIds(
  competitions: ReadonlyArray<{ id: string; date: Date | string }>,
  openIds: readonly string[],
  now: Date
): string[] {
  const today = competitions
    .filter(c => {
      const d = new Date(c.date);
      return !Number.isNaN(d.getTime()) && sameLocalDay(d, now);
    })
    .map(c => c.id);
  return [...new Set([...openIds, ...today])].sort();
}
