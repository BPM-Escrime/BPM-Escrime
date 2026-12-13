/**
 * BPM - Escrime - Export des tireurs aux formats TXT et FFF
 * Licensed under GPL-3.0
 */

import { Category, Competition, Fencer, FencerStatus, Gender, Weapon } from '../types';
import { birthYearOf, isoDay } from './birthDate';
import type { RankingFilter } from '../domain/ranking/rankingFilters';

/** Fin de ligne des fichiers FFF : CRLF, comme les exports Engarde reçus par l'extranet FFE */
export const FFF_EOL = '\r\n';

/**
 * Neutralise les séparateurs FFF (, et ;) dans un champ libre
 */
function fffField(value?: string): string {
  return (value || '').replace(/\s*[,;\r\n]+\s*/g, ' ').trim();
}

/**
 * Convertit le genre interne vers le format FFF (M/F ; X pour une épreuve mixte, comme
 * `gender_xml_image` de BellePoule)
 */
function genderToFFF(gender: Gender): string {
  switch (gender) {
    case Gender.MALE:
      return 'M';
    case Gender.FEMALE:
      return 'F';
    case Gender.MIXED:
      return 'X';
    default:
      return '';
  }
}

/**
 * Ligne 2 de l'en-tête FFF (compétition) : date;arme;sexe;catégorie;nom;nom réduit
 * Les lignes 1 et 2 sont communes à la liste des tireurs et aux résultats.
 */
function competitionHeaderLines(
  competition: Competition,
  results?: 'individuel' | 'par_equipes'
): string[] {
  const organizer = fffField(competition.organizer) || fffField(competition.title);
  const shortName = fffField(competition.shortTitle) || fffField(competition.title);
  return [
    // Résultats (#1949) : forme des fichiers acceptés par l'extranet (Engarde, BPM - Escrime 3)
    results ? `FFF;WIN;competition;${organizer};${results}` : `FFF;WIN;COMPETITION;${organizer}`,
    [
      formatDateFFFShort(competition.date),
      weaponToFFF(competition.weapon),
      // Sexe en majuscule, comme Engarde et BPM - Escrime 3 (#1949)
      genderToFFF(competition.gender),
      categoryToFFF(competition.category),
      fffField(competition.title),
      shortName,
    ].join(';'),
  ];
}

/** Partie 1 d'une ligne FFF : NOM,Prénom,date,sexe,nation */
function fencerGeneralPart(fencer: Fencer): string {
  return [
    fffField(fencer.lastName).toUpperCase(),
    fffField(fencer.firstName),
    formatDateFFFShort(fencer.birthDate),
    genderToFFF(fencer.gender),
    fffField(fencer.nationality) || 'FRA',
  ].join(',');
}

/**
 * Partie 3 d'une ligne FFF (fédération nationale) : licence,région,club,classement,points,département
 * N5 (points) reste vide ; le département (#1504) occupe le 6e champ, comme le lit le parseur.
 */
function fencerNationalPart(fencer: Fencer): string {
  return [
    fffField(fencer.license),
    fffField(fencer.region),
    fffField(fencer.club),
    fencer.ranking != null ? String(fencer.ranking) : '',
    '',
    fffField(fencer.department),
  ].join(',');
}

/**
 * Exporte la liste des tireurs au format FFF (forme des exports Engarde et de BellePoule,
 * `Checkin::ImportFFF`). Le texte est à encoder en Windows-1252 avec `encodeFFFWin1252` : le
 * mot-clé `WIN` de l'en-tête fait relire le fichier en ISO-8859-1 par BellePoule.
 *   ligne 1 : FFF;WIN;COMPETITION;<organisateur>
 *   ligne 2 : date;arme;sexe;catégorie;nom;nom réduit
 *   lignes  : NOM,Prénom,date,sexe,nation;;<national>;<position>,
 * La partie compétition ne porte que la position dans la liste (C1) : le statut T/P
 * n'existe qu'après la compétition.
 */
export function exportFencersToFFF(competition: Competition, fencers: Fencer[]): string {
  const lines: string[] = [...competitionHeaderLines(competition)];

  fencers.forEach((fencer, index) => {
    lines.push(`${fencerGeneralPart(fencer)};;${fencerNationalPart(fencer)};${index + 1},`);
  });

  return lines.join(FFF_EOL);
}

/** Membre du Mode Club exportable (sous-ensemble de ClubMember, #1872) */
export interface ClubMemberForFFF {
  firstName: string;
  lastName: string;
  license?: string;
  gender?: string;
  /** AAAA-MM-JJ */
  birthDate?: string;
}

/**
 * Exporte l'annuaire du club au format FFF (UTF-8), réimportable par « Importer » :
 *   ligne 1 : FFF;UTF8;COMPETITION;<club>
 *   lignes  : NOM,Prénom,date,sexe,FRA;;licence,,club,,,;<position>,
 */
export function exportClubMembersToFFF(
  clubName: string | undefined,
  members: ClubMemberForFFF[]
): string {
  const club = fffField(clubName);
  const lines = [`FFF;UTF8;COMPETITION;${club}`];
  members.forEach((m, index) => {
    const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(m.birthDate ?? '');
    const date = ymd ? `${Number(ymd[3])}/${Number(ymd[2])}/${ymd[1]}` : '';
    const gender = m.gender === 'M' || m.gender === 'F' ? m.gender : '';
    const general = [
      fffField(m.lastName).toUpperCase(),
      fffField(m.firstName),
      date,
      gender,
      'FRA',
    ];
    const national = [fffField(m.license), '', club, '', '', ''];
    lines.push(`${general.join(',')};;${national.join(',')};${index + 1},`);
  });
  return lines.join(FFF_EOL);
}

/**
 * Exporte la liste des tireurs au format TXT (texte lisible)
 * Format tabulaire avec colonnes alignees
 */
export function exportFencersToTXT(fencers: Fencer[], title?: string): string {
  const lines: string[] = [];

  // Titre
  if (title) {
    lines.push(title);
    lines.push('='.repeat(title.length));
    lines.push('');
  }

  lines.push(`Nombre de tireurs : ${fencers.length}`);
  lines.push('');

  if (fencers.length === 0) {
    lines.push('Aucun tireur.');
    return lines.join('\n');
  }

  // En-tete du tableau
  const header = [
    padRight('N\u00b0', 5),
    padRight('Nom', 20),
    padRight('Pr\u00e9nom', 15),
    padRight('Sexe', 6),
    padRight('N\u00e9(e)', 12),
    padRight('Nation', 7),
    padRight('Club', 25),
    padRight('Licence', 12),
    padRight('Classement', 10),
  ].join(' ');

  lines.push(header);
  lines.push('-'.repeat(header.length));

  for (const fencer of fencers) {
    const birthYear = birthYearOf(fencer.birthDate) ?? '-';

    const line = [
      padRight(String(fencer.ref), 5),
      padRight(fencer.lastName.toUpperCase(), 20),
      padRight(fencer.firstName, 15),
      padRight(genderToFFF(fencer.gender) || '-', 6),
      padRight(birthYear, 12),
      padRight(fencer.nationality || '-', 7),
      padRight(fencer.club || '-', 25),
      padRight(fencer.license || '-', 12),
      padRight(fencer.ranking != null ? `#${fencer.ranking}` : '-', 10),
    ].join(' ');

    lines.push(line);
  }

  lines.push('');
  lines.push(`--- Fin de la liste (${fencers.length} tireurs) ---`);

  return lines.join('\n');
}

function padRight(str: string, len: number): string {
  if (str.length >= len) return str.substring(0, len);
  return str + ' '.repeat(len - str.length);
}

/**
 * Date FFF sans zéro de tête (ex. 7/6/2000) ; les exports Engarde réels écrivent les deux formes,
 * l'import lit les deux. Jour enregistré (isoDay), jamais celui de l'heure locale (minuit UTC :
 * la veille à l'ouest de Greenwich)
 */
function formatDateFFFShort(date?: Date | string): string {
  const day = isoDay(date);
  if (!day) return '';
  return `${Number(day.slice(8, 10))}/${Number(day.slice(5, 7))}/${day.slice(0, 4)}`;
}

/** Arme au vocabulaire FFF (fleuret, epee, sabre) */
function weaponToFFF(weapon: Weapon): string {
  switch (weapon) {
    case Weapon.FOIL:
      return 'fleuret';
    case Weapon.EPEE:
      return 'epee';
    case Weapon.SABRE:
    case Weapon.LASER:
      return 'sabre';
    default:
      return '';
  }
}

/**
 * Catégorie d'âge au vocabulaire FFF : le code FFE du XML de l'extranet en minuscules, comme
 * l'export Engarde réel (`Categorie="M17"` dans le XML, `m17` en ligne 2 du .fff ; M9, M11, M13,
 * M15, M17, M20, senior, V1 à V4). BellePoule écrit le libellé affiché de l'interface
 * (`Category::GetDisplayImage`, traduit) : pas de forme stable à imiter.
 * U23 → `m23` (code FFE `M23` du RS et de BellePoule) et V35 → `veteran` (pas de code FFE
 * confirmé) sont fixés par l'ADR-0050.
 */
function categoryToFFF(category: Category): string {
  switch (category) {
    case Category.U9:
      return 'm9';
    case Category.U11:
      return 'm11';
    case Category.U13:
      return 'm13';
    case Category.U15:
      return 'm15';
    case Category.U17:
      return 'm17';
    case Category.U20:
      return 'm20';
    case Category.U23:
      return 'm23';
    case Category.SENIOR:
      return 'senior';
    case Category.V1:
      return 'v1';
    case Category.V2:
      return 'v2';
    case Category.V3:
      return 'v3';
    case Category.V4:
      return 'v4';
    default:
      return 'veteran';
  }
}

/**
 * Exporte les résultats finaux au format FFF « résultat de compétition », comme l'export
 * Engarde réel accepté par l'extranet (et `Classification::DumpToFFF` de BellePoule) :
 *   ligne 1 : FFF;WIN;competition;<organisateur>;individuel
 *   ligne 2 : date;arme;sexe;catégorie;nom;nom réduit
 *   lignes  : NOM,Prénom,date,sexe,nation,<dossard vide>;,,;<national>;<rang>,
 * Section 2 (FIE) : `,,`. Fin de ligne `rang,` sans statut : Engarde n'écrit ni T ni P
 * (BellePoule écrit `t` / `p` en minuscules, forme plus ancienne). Les tireurs exclus sont
 * omis. Les tireurs sans rang (carton noir) ont un rang vide. Texte à encoder avec
 * `encodeFFFWin1252`.
 */
export function exportResultsToFFF(
  competition: Competition,
  results: Array<{ rank?: number | null; fencer: Fencer; eliminatedAt?: string }>
): string {
  const lines: string[] = [...competitionHeaderLines(competition, 'individuel')];

  const sorted = results
    .filter(r => r.fencer.status !== FencerStatus.EXCLUDED)
    .sort((a, b) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER));

  for (const { rank, fencer } of sorted) {
    // Section 1 : 6e champ (dossard) vide, BPM - Escrime n'en gère pas ; section 2 (FIE) : `,,`
    lines.push(
      `${fencerGeneralPart(fencer)},;,,;${fencerNationalPart(fencer)};${rank != null ? rank : ''},`
    );
  }

  return lines.join(FFF_EOL);
}

/** Classement exportable en FFF : au moins un tireur non exclu (les exclus sont omis) */
export function hasFFFResults(results: ReadonlyArray<{ fencer: Fencer }>): boolean {
  return results.some(r => r.fencer.status !== FencerStatus.EXCLUDED);
}

/**
 * FFF d'un classement filtré (docs/adr/0043, F4d) : en-tête (ligne 2) au sexe et à la catégorie
 * retenus ; niveau et HANDI ne changent pas l'en-tête ; lignes des tireurs inchangées, rangs du
 * classement filtré (`filterRanking`). Même fichier à l'écran et à l'export du moteur (#2734).
 */
export function exportFilteredResultsToFFF(
  competition: Competition,
  filtered: Array<{ rank?: number | null; fencer: Fencer; eliminatedAt?: string }>,
  filter: RankingFilter
): string {
  return exportResultsToFFF(
    {
      ...competition,
      ...(filter.gender ? { gender: filter.gender as Gender } : {}),
      ...(filter.category ? { category: filter.category as Category } : {}),
    },
    filtered
  );
}

/** Équipe classée pour l'export des résultats par équipes (#1949) */
export interface TeamResultForFFF {
  /** Identifiant de l'équipe : REF des phases du XML (docs/adr/0046) ; absent : sans phases */
  id?: string;
  rank: number | null;
  name: string;
  club?: string;
  /** Tireurs de l'équipe, remplaçants compris, dans l'ordre de l'équipe */
  fencers: Fencer[];
}

/**
 * Exporte les résultats d'une épreuve par équipes au format FFF, comme Engarde (#1949) :
 *   ligne 1 : FFF;WIN;competition;<organisateur>;par_equipes
 *   ligne 2 : date;arme;sexe;catégorie;nom;nom réduit
 *   tireurs : NOM,Prénom,date,sexe,nation,<dossard>,<équipe>;<FIE vide>;<national>;<rang équipe>,
 *   équipe  : ,,,,<nation>,,<équipe>;,,;,<ligue>,<club>,,;<rang équipe>,  (ligne sans tireur)
 * Le nom d'équipe est celui de la fédération quand l'épreuve a été créée depuis ses fichiers.
 */
export function exportTeamResultsToFFF(
  competition: Competition,
  teams: TeamResultForFFF[]
): string {
  const lines: string[] = [...competitionHeaderLines(competition, 'par_equipes')];
  const sorted = [...teams].sort(
    (a, b) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER)
  );
  for (const team of sorted) {
    const name = fffField(team.name);
    const rank = `${team.rank != null ? team.rank : ''},`;
    for (const fencer of team.fencers) {
      lines.push(`${fencerGeneralPart(fencer)},,${name};,,;${fencerNationalPart(fencer)};${rank}`);
    }
    const first = team.fencers[0];
    const nation = fffField(first?.nationality) || 'FRA';
    const club = fffField(team.club) || fffField(first?.club);
    lines.push(`,,,,${nation},,${name};,,;,${fffField(first?.region)},${club},,;${rank}`);
  }
  return lines.join(FFF_EOL);
}

/**
 * Encode un texte FFF en Windows-1252 (charset annoncé par « FFF;WIN »).
 * Les caractères absents de cp1252 sont remplacés par « ? ».
 */
export function encodeFFFWin1252(text: string): Uint8Array {
  const bytes: number[] = [];
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0x3f;
    if (code < 0x80 || (code >= 0xa0 && code <= 0xff)) {
      bytes.push(code);
    } else {
      const idx = CP1252_HIGH.indexOf(ch);
      bytes.push(idx >= 0 ? 0x80 + idx : 0x3f);
    }
  }
  return new Uint8Array(bytes);
}

/** Caractères cp1252 de 0x80 à 0x9F (les autres sont identiques à Latin-1) */
const CP1252_HIGH =
  '\u20ac\u0081\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u008d\u017d\u008f' +
  '\u0090\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u009d\u017e\u0178';
