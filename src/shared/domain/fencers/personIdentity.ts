/**
 * BPM - Escrime - Même personne dans deux épreuves (#2701, docs/adr/0071 §1) : tireur inscrit
 * deux fois dans la journée, arbitre qui tire. Seule règle, pour tireurs et arbitres.
 * Licensed under GPL-3.0
 */
/** Fiche vue par la règle : licence, nom, prénom, date de naissance (jour AAAA-MM-JJ, lu par
 * l'appelant avec `isoDay`) */
export interface PersonLike {
  license?: string | null;
  lastName?: string | null;
  firstName?: string | null;
  birthDate?: string | null;
}

/** Licence sans espaces, en capitales ; null si absente */
export function licenseKey(p: PersonLike): string | null {
  const key = String(p.license ?? '')
    .replace(/\s+/g, '')
    .toUpperCase();
  return key || null;
}

/** Texte comparé sans casse, accents, espaces, tirets ni apostrophes */
const fold = (s: string | null | undefined): string =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\s'’-]+/g, '');

/** Nom + prénom + date de naissance ; null si l'un des trois manque */
export function nameKey(p: PersonLike): string | null {
  const last = fold(p.lastName);
  const first = fold(p.firstName);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(p.birthDate ?? '') ? p.birthDate : null;
  return last && first && day ? `${last}|${first}|${day}` : null;
}

/**
 * Même personne : même licence ; deux licences différentes : non ; sinon (une licence au moins
 * absente) même nom, prénom et date de naissance, connus des deux côtés.
 */
export function samePerson(a: PersonLike, b: PersonLike): boolean {
  const la = licenseKey(a);
  const lb = licenseKey(b);
  if (la && lb) return la === lb;
  const na = nameKey(a);
  return na !== null && na === nameKey(b);
}

/**
 * Paires [i, j] (i < j) de fiches d'une même personne, sans tout comparer à tout : candidates
 * par licence ou par nom, puis vérifiées par samePerson.
 */
export function samePersonPairs(people: ReadonlyArray<PersonLike>): Array<[number, number]> {
  const buckets = new Map<string, number[]>();
  const add = (key: string, i: number) => buckets.set(key, [...(buckets.get(key) ?? []), i]);
  people.forEach((p, i) => {
    const l = licenseKey(p);
    const n = nameKey(p);
    if (l) add(`l:${l}`, i);
    if (n) add(`n:${n}`, i);
  });
  const seen = new Set<string>();
  const out: Array<[number, number]> = [];
  for (const list of buckets.values()) {
    for (let x = 0; x < list.length; x++)
      for (let y = x + 1; y < list.length; y++) {
        const i = list[x];
        const j = list[y];
        const key = `${i}:${j}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (samePerson(people[i], people[j])) out.push([i, j]);
      }
  }
  return out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

/** Nom court affiché dans une alerte : « T. Roux » */
export function shortName(p: PersonLike): string {
  const first = String(p.firstName ?? '').trim();
  const last = String(p.lastName ?? '').trim();
  return first ? `${first.charAt(0).toUpperCase()}. ${last}`.trim() : last;
}
