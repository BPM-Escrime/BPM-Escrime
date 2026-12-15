/**
 * BPM - Escrime - Empreinte des documents imprimés (#2603, docs/adr/0064)
 * Une empreinte par document imprimable : feuille de poule, feuille de match du tableau, arbre.
 * Elle porte sur ce que la feuille imprime pour l'arbitre : poule (tireurs et ordre, ordre des
 * matchs, arbitres, piste) ; match (tireurs, piste, code, place dans le tableau). Pas sur les
 * scores saisis ensuite, sauf pour l'arbre qui les affiche. Heure annoncée par le plan publié
 * (docs/adr/0064 amendée, docs/adr/0079 §9) : feuille de poule (date et heure de la poule),
 * feuille de match (heure du tour), arbre (heure de chaque tour) ; absente sans version publiée,
 * et alors rien n'est ajouté à l'empreinte : celles déjà stockées ne changent pas. Identifiants,
 * nombres et instants ISO seulement : aucun nom, aucune donnée personnelle.
 * Règle pure : ni React, ni Electron, ni horloge.
 * Licensed under GPL-3.0
 */

/** Documents suivis (docs/adr/0064) */
export type PrintedDocumentKind = 'poolSheet' | 'tableauMatchSheet' | 'tableauTree';

/** Sortie d'une impression : papier ou export PDF */
export type PrintOutput = 'print' | 'pdf';

export interface PrintedDocumentRef {
  kind: PrintedDocumentKind;
  /** Identifiant de la poule, du match, ou du tableau (`main`, identifiant du groupe) */
  key: string;
  fingerprint: string;
}

/** Hachage non cryptographique 53 bits (cyrb53), rendu en base 36 : empreinte opaque, stable */
export function hashParts(parts: ReadonlyArray<string | number | null | undefined>): string {
  const text = parts.map(p => (p === null || p === undefined ? '' : String(p))).join('\u001f');
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

const idOf = (x: { id: string } | null | undefined): string => x?.id ?? '';

/**
 * Heure annoncée dans l'empreinte (docs/adr/0064, docs/adr/0079 §9) : une partie `announced:<ISO>`
 * seulement quand une version est publiée ; sans elle, rien, et l'empreinte reste celle
 * d'avant le plan publié.
 */
const announcedPart = (start: string | null | undefined): string[] =>
  start ? [`announced:${start}`] : [];

/** Poule telle que la feuille l'imprime (sous-ensemble structurel de `Pool`) */
export interface PoolSheetSource {
  id: string;
  number: number;
  fencers: ReadonlyArray<{ id: string }>;
  matches: ReadonlyArray<{
    number: number;
    fencerA: { id: string } | null;
    fencerB: { id: string } | null;
  }>;
  referees?: ReadonlyArray<{ id: string }>;
  strip?: number | null;
  /** Poule dédoublée (docs/adr/0074) : ses pistes, imprimées en tête et pour chaque match */
  strips?: ReadonlyArray<number> | null;
  /**
   * Début annoncé de la poule (ISO) par la dernière version publiée, imprimé en date et heure
   * sur la feuille (docs/adr/0079 §9) ; absent ou null sans version : case blanche
   */
  announcedStart?: string | null;
}

/**
 * Empreinte d'une feuille de poule : composition, ordre des matchs, arbitres, piste (pistes d'une
 * poule dédoublée), début annoncé s'il y en a un (docs/adr/0064, docs/adr/0079 §9)
 */
export function poolSheetFingerprint(pool: PoolSheetSource): string {
  const bouts = [...pool.matches]
    .sort((a, b) => a.number - b.number)
    .map(m => `${m.number}:${idOf(m.fencerA)}-${idOf(m.fencerB)}`);
  return hashParts([
    'pool',
    pool.id,
    pool.number,
    pool.fencers.map(f => f.id).join(','),
    bouts.join(','),
    (pool.referees ?? []).map(r => r.id).join(','),
    pool.strip ?? '',
    // Poule dédoublée : toutes ses pistes (docs/adr/0074 §7). Poule sur une piste : rien
    // d'ajouté, l'empreinte des feuilles déjà imprimées reste la même
    ...(pool.strips && pool.strips.length > 1 ? [`strips:${pool.strips.join(',')}`] : []),
    // Heure annoncée (docs/adr/0079 §9) : ajoutée seulement si elle existe
    ...announcedPart(pool.announcedStart),
  ]);
}

/**
 * Référence de la feuille de poule pour recordPrint / l'état d'impression. `printedStrip` : piste
 * imprimée sur la feuille quand elle diffère de celle de la poule (saisie distante : départ et
 * pistes indisponibles) ; absente, la piste de la poule. `announcedStart` : début annoncé de la
 * poule imprimé sur la feuille (docs/adr/0079 §9) ; absent, celui de `pool`.
 */
export const poolSheetDocument = (
  pool: PoolSheetSource,
  printedStrip?: number | null,
  announcedStart?: string | null
): PrintedDocumentRef => ({
  kind: 'poolSheet',
  key: pool.id,
  fingerprint: poolSheetFingerprint({
    ...pool,
    ...(printedStrip == null ? {} : { strip: printedStrip }),
    ...(announcedStart === undefined ? {} : { announcedStart }),
  }),
});

/** Match du tableau tel que sa feuille l'imprime (sous-ensemble de `TableauMatch`) */
export interface TableauMatchSheetSource {
  id: string;
  round: number;
  position: number;
  fencerA: { id: string } | null;
  fencerB: { id: string } | null;
  arena?: number | null;
  /** Code du match affiché sur la feuille */
  code?: string | null;
  /**
   * Début annoncé du tour du match (ISO) par la dernière version publiée, imprimé en heure sur la
   * feuille et en en-tête de l'arbre (docs/adr/0079 §9) ; absent ou null sans version : case blanche
   */
  announcedStart?: string | null;
}

/**
 * Empreinte d'une feuille de match du tableau : tireurs, piste, code, place, heure annoncée du
 * tour s'il y en a une (docs/adr/0064, docs/adr/0079 §9). L'arbitre est laissé en blanc sur la
 * feuille (rempli à la main) : hors empreinte. Sans version publiée, l'heure reste en blanc et
 * l'empreinte est celle d'avant le plan publié.
 */
export function tableauMatchSheetFingerprint(m: TableauMatchSheetSource): string {
  return hashParts([
    'match',
    m.id,
    m.round,
    m.position,
    idOf(m.fencerA),
    idOf(m.fencerB),
    m.arena ?? '',
    m.code ?? '',
    ...announcedPart(m.announcedStart),
  ]);
}

/** Référence de la feuille de match pour recordPrint / l'état d'impression */
export const tableauMatchSheetDocument = (m: TableauMatchSheetSource): PrintedDocumentRef => ({
  kind: 'tableauMatchSheet',
  key: m.id,
  fingerprint: tableauMatchSheetFingerprint(m),
});

/** Match de l'arbre : la feuille de match plus le résultat, que l'arbre affiche */
export interface TableauTreeMatchSource extends TableauMatchSheetSource {
  referee?: { id: string } | null;
  scoreA: number | null;
  scoreB: number | null;
  winner: { id: string } | null;
  isBye?: boolean;
}

/**
 * Empreinte de l'arbre entier : tableau principal puis tableaux de classement, triés par
 * identifiant (ordre d'affichage indifférent), résultats compris. L'heure annoncée de chaque tour,
 * imprimée en en-tête, y est comprise par le début annoncé de ses matchs (docs/adr/0064,
 * docs/adr/0079 §9) : une republication qui la change signale l'arbre « à réimprimer ».
 */
export function tableauTreeFingerprint(
  matches: ReadonlyArray<TableauTreeMatchSource>,
  brackets: ReadonlyArray<{ id: string; matches: ReadonlyArray<TableauTreeMatchSource> }> = []
): string {
  const line = (m: TableauTreeMatchSource) =>
    [
      tableauMatchSheetFingerprint(m),
      m.referee?.id ?? '',
      m.scoreA ?? '',
      m.scoreB ?? '',
      idOf(m.winner),
      m.isBye ? 'b' : '',
    ].join(':');
  const sorted = (ms: ReadonlyArray<TableauTreeMatchSource>) =>
    [...ms].sort((a, b) => a.id.localeCompare(b.id)).map(line);
  return hashParts([
    'tree',
    ...sorted(matches),
    ...[...brackets]
      .sort((a, b) => a.id.localeCompare(b.id))
      .flatMap(b => [`#${b.id}`, ...sorted(b.matches)]),
  ]);
}

/** Référence de l'arbre entier ; `key` : `main`, ou le groupe d'un tableau séparé */
export const tableauTreeDocument = (
  key: string,
  matches: ReadonlyArray<TableauTreeMatchSource>,
  brackets: ReadonlyArray<{ id: string; matches: ReadonlyArray<TableauTreeMatchSource> }> = []
): PrintedDocumentRef => ({
  kind: 'tableauTree',
  key,
  fingerprint: tableauTreeFingerprint(matches, brackets),
});
