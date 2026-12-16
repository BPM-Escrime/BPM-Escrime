/**
 * BPM - Escrime - Multi-Format Export Utilities
 * Licensed under GPL-3.0
 */

import {
  Competition,
  Fencer,
  Pool,
  PoolRanking,
  FencerStatus,
  MatchStatus,
  MatchEventEntry,
  Referee,
  Weapon,
  type Match,
} from '../types';
import { formatDay, getActiveLocale } from './localeFormat';
import { escapeHtml } from './escapeHtml';
import { isoDay } from './birthDate';
import { finalRanking, type TableauResult } from '../domain/ranking/finalRanking';
import { GREG_DEFAULT_LEVEL } from './gregPublication';
import { isDns } from './forfeit';
import type { TeamResultForFFF } from './fencerExport';
import {
  individualBracket,
  layoutSuites,
  suitesXml,
  teamBracket,
  type XmlConsolationBracket,
} from './xmlTableauSuites';
import {
  mainBracketTable,
  type TeamBracketMatchState,
  type TeamBracketTable,
} from '../domain/teams/teamClassification';
import { generateSeedingChart } from '../domain/tableau/tableSeeding';
import { formulaOf, phaseSettings, tableauQualificationOf } from '../domain/formula/formulaV2';
import { poolQualifierSplit } from '../domain/ranking/advancement';
import { closingRanking } from '../domain/pools/roundSeeding';

/** Ligne du classement final lue par les exports (sous-ensemble de FinalResult) */
export interface ExportFinalResult {
  rank: number;
  fencer: Fencer;
}

/**
 * Page HTML des résultats (Centre d'export) : classement final complet reçu tel quel (tableau,
 * puis non-qualifiés, exclu au bas sans rang « - » ; docs/adr/0043 F4d), puis classement des
 * poules. Textes échappés (`escapeHtml`).
 */
export function exportResultsHTML(
  competition: Competition,
  poolRanking: PoolRanking[],
  finalResults: ExportFinalResult[]
): string {
  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(competition.title)} - Résultats</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      max-width: 1200px;
      margin: 0 auto;
      padding: 2rem;
      background: #f5f5f5;
    }
    .header {
      background: linear-gradient(135deg, #3B82F6 0%, #2563EB 100%);
      color: white;
      padding: 2rem;
      border-radius: 12px;
      margin-bottom: 2rem;
      box-shadow: 0 4px 6px rgba(0,0,0,0.1);
    }
    .header h1 {
      margin: 0 0 0.5rem 0;
      font-size: 2rem;
    }
    .header .meta {
      opacity: 0.9;
      font-size: 0.9rem;
    }
    .section {
      background: white;
      border-radius: 12px;
      padding: 1.5rem;
      margin-bottom: 1.5rem;
      box-shadow: 0 2px 4px rgba(0,0,0,0.1);
    }
    .section h2 {
      margin-top: 0;
      color: #1F2937;
      border-bottom: 2px solid #E5E7EB;
      padding-bottom: 0.5rem;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 1rem;
    }
    th, td {
      text-align: left;
      padding: 0.75rem;
      border-bottom: 1px solid #E5E7EB;
    }
    th {
      background: #F9FAFB;
      font-weight: 600;
      color: #4B5563;
    }
    tr:hover {
      background: #F9FAFB;
    }
    .rank-1 { background: #FEF3C7 !important; }
    .rank-2 { background: #F3F4F6 !important; }
    .rank-3 { background: #FDE68A !important; }
    .footer {
      text-align: center;
      color: #6B7280;
      margin-top: 2rem;
      font-size: 0.875rem;
    }
    @media print {
      body { background: white; }
      .section { box-shadow: none; border: 1px solid #E5E7EB; }
    }
  </style>
</head>
<body>
  <div class="header">
    <h1>🏆 ${escapeHtml(competition.title)}</h1>
    <div class="meta">
      📅 ${formatDay(competition.date)} | 
      📍 ${escapeHtml(competition.location || 'Lieu non défini')} |
      ⚔️ ${escapeHtml(competition.weapon)}
    </div>
  </div>

  <div class="section">
    <h2>🥇 Classement Final</h2>
    <table>
      <thead>
        <tr>
          <th>Rang</th>
          <th>Nom</th>
          <th>Club</th>
          <th>Nationalité</th>
        </tr>
      </thead>
      <tbody>
        ${finalResults
          .map(
            (result, index) => `
          <tr class="rank-${result.rank ?? 'none'}">
            <td>${result.rank ?? '-'}</td>
            <td><strong>${escapeHtml(result.fencer.lastName)} ${escapeHtml(result.fencer.firstName)}</strong></td>
            <td>${escapeHtml(result.fencer.club || '-')}</td>
            <td>${escapeHtml(result.fencer.nationality || '-')}</td>
          </tr>
        `
          )
          .join('')}
      </tbody>
    </table>
  </div>

  <div class="section">
    <h2>📊 Classement des Poules</h2>
    <table>
      <thead>
        <tr>
          <th>Rang</th>
          <th>Nom</th>
          <th>Club</th>
          <th>V</th>
          <th>D</th>
          <th>TD</th>
          <th>TR</th>
          <th>Indice</th>
        </tr>
      </thead>
      <tbody>
        ${poolRanking
          .map(
            (r, i) => `
          <tr>
            <td>${i + 1}</td>
            <td><strong>${escapeHtml(r.fencer.lastName)} ${escapeHtml(r.fencer.firstName)}</strong></td>
            <td>${escapeHtml(r.fencer.club || '-')}</td>
            <td>${r.victories || 0}</td>
            <td>${r.defeats || 0}</td>
            <td>${r.touchesScored || 0}</td>
            <td>${r.touchesReceived || 0}</td>
            <td>${r.index || 0}</td>
          </tr>
        `
          )
          .join('')}
      </tbody>
    </table>
  </div>

  <div class="footer">
    <p>Généré par BPM - Escrime le ${new Date().toLocaleString(getActiveLocale())}</p>
  </div>
</body>
</html>`;

  return html;
}

/**
 * Export ranking as Excel-compatible CSV with formulas
 */
export function exportRankingCSV(
  poolRanking: PoolRanking[],
  includeFormulas: boolean = false
): string {
  const headers = [
    'Rang',
    'Nom',
    'Prénom',
    'Club',
    'Nationalité',
    'V',
    'D',
    'TD',
    'TR',
    'Statut',
    'Indice',
  ];

  const getStatusLabel = (status: FencerStatus) => {
    switch (status) {
      case FencerStatus.ABANDONED:
        return 'MED';
      case FencerStatus.FORFAIT:
        return 'F';
      case FencerStatus.EXCLUDED:
        return 'X';
      default:
        return '';
    }
  };

  let csv = headers.join(';') + '\n';

  poolRanking.forEach((ranking, index) => {
    const row = [
      index + 1,
      `"${ranking.fencer.lastName}"`,
      `"${ranking.fencer.firstName}"`,
      `"${ranking.fencer.club || ''}"`,
      `"${ranking.fencer.nationality || ''}"`,
      ranking.victories || 0,
      ranking.defeats || 0,
      ranking.touchesScored || 0,
      ranking.touchesReceived || 0,
      getStatusLabel(ranking.fencer.status),
      includeFormulas ? `=H${index + 2}-I${index + 2}` : ranking.index || 0,
    ];
    csv += row.join(';') + '\n';
  });

  return csv;
}

/** Sous-ensemble de TableauMatch nécessaire à l'export XML (évite l'import croisé). */
export interface TableauMatchForXML {
  round: number; // Taille du tableau : 32, 16, 8, 4, 2 (3 = petite finale)
  fencerA: { ref: number; id?: string } | null;
  fencerB: { ref: number; id?: string } | null;
  scoreA: number | null;
  scoreB: number | null;
  isBye: boolean;
  /**
   * Match perdu sur abandon / forfait / exclusion (#1012, #1957) : tireur concerné. Il reçoit le
   * statut `A` / `F` / `E` (comme les poules), son adversaire `V`. Sans `id` sur les tireurs,
   * le statut retombe sur la règle du score.
   */
  specialStatus?: { fencerId: string; status: 'abandon' | 'forfait' | 'exclusion' } | null;
  /** Piste du match (#1328) */
  arena?: number | null;
  /** Arbitre principal + arbitres multiples (#1328 : publiés sur GREG) */
  referee?: { id: string } | null;
  referees?: Array<{ id: string }>;
  /** Score cible du tour (#1957) : 10, 15… ; 15 si absent */
  maxScore?: number;
  /** Heure de début prévue du match (#1957) → attributs Date / Heure */
  startTime?: Date | string;
}

/**
 * Statut d'un tireur dans `<Tireurs>` et le tour de poules, codes FIE 3.3 / BellePoule lus par GREG
 * (#2719) : Q qualifié ou en lice, N non qualifié, A abandon, E exclusion, F forfait. Non pointé :
 * pas de statut. Codes du match de tableau : `SPECIAL_STATUS_CODE`.
 */
const FENCER_XML_STATUS: Record<FencerStatus, string | null> = {
  [FencerStatus.QUALIFIED]: 'Q',
  [FencerStatus.CHECKED_IN]: 'Q',
  [FencerStatus.NOT_CHECKED_IN]: null,
  [FencerStatus.ELIMINATED]: 'N',
  [FencerStatus.ABANDONED]: 'A',
  [FencerStatus.EXCLUDED]: 'E',
  [FencerStatus.FORFAIT]: 'F',
};

/** Attributs `Presence` (pointé : 1) et `Statut` d'un tireur (#2719) */
export function fencerXmlStatusAttributes(
  fencer: Pick<Fencer, 'status' | 'exclusionReason'>
): string {
  const absent = fencer.status === FencerStatus.NOT_CHECKED_IN || isDns(fencer);
  const statut = FENCER_XML_STATUS[fencer.status];
  return ` Presence="${absent ? '0' : '1'}"` + (statut ? ` Statut="${statut}"` : '');
}

/** Statut FIE du tireur qui perd sur abandon (A), forfait (F) ou exclusion (E) — comme les poules */
const SPECIAL_STATUS_CODE = { abandon: 'A', forfait: 'F', exclusion: 'E' } as const;

/** Motif d'un match perdu sans être fini */
type ExitKind = keyof typeof SPECIAL_STATUS_CODE;

/**
 * Statuts `V` / `D` (ou `A` / `F` / `E` pour le perdant d'un abandon, forfait ou exclusion) des
 * deux tireurs d'un match de tableau (#1957). Hors statut spécial : le score décide. `code` :
 * code du perdant (profil `fie` : DNS, DNF, MED, EXC, docs/adr/0076).
 */
export function tableauMatchStatuses(
  m: TableauMatchForXML,
  code: (kind: ExitKind, fencerId: string) => string = kind => SPECIAL_STATUS_CODE[kind]
): [string, string] {
  const special = m.specialStatus;
  if (special) {
    const loserIsA = m.fencerA?.id === special.fencerId;
    const loserIsB = m.fencerB?.id === special.fencerId;
    if (loserIsA !== loserIsB) {
      const c = code(special.status, special.fencerId);
      return loserIsA ? [c, 'V'] : ['V', c];
    }
  }
  const stA = (m.scoreA ?? 0) > (m.scoreB ?? 0) ? 'V' : 'D';
  return [stA, stA === 'V' ? 'D' : 'V'];
}

/** Applique le score cible du tableau aux matchs qui n'en portent pas (#1957) */
export function withTableauMaxScore<T extends TableauMatchForXML>(
  matches: T[] | undefined,
  maxScore: number | undefined
): T[] | undefined {
  if (!matches || !maxScore || maxScore <= 0) return matches;
  return matches.map(m => (m.maxScore != null ? m : { ...m, maxScore }));
}

/**
 * Profil de l'export XML des résultats (docs/adr/0076) : `ffe`, forme acceptée par l'extranet
 * fédéral (Engarde, BellePoule, ADR-0046) ; `fie`, fichier valide contre le schéma FIE 3.3
 * (`docs/fie/competitionSchema-v20.xsd`). Mêmes calculs, seule l'écriture change, sauf deux
 * lectures propres à `fie` : exemptés du tour de poules listés, statut de `<Tireurs>` lu sur la
 * liste courante.
 */
export type XmlProfile = 'ffe' | 'fie';

export interface XmlExportOptions {
  /** Absent : `ffe` */
  profile?: XmlProfile;
  /**
   * Tours de poules clos avant le tour courant (`pools`), le plus ancien en premier (#1957) :
   * un `TourDePoules` chacun, avant celui du tour courant. Absent : le tour courant seul
   */
  previousPoolRounds?: Pool[][];
  /**
   * Tireurs entrés dans un tableau arrêté clos entre deux tours (ADR-0037) : qualifiés du tour qui
   * le précède (`tableauStageEntrantIds`, #1957). Le tableau arrêté lui-même n'est écrit que
   * s'il est passé en `tableauMatches` (écran, `xmlTableauMatches`)
   */
  stageEntrantIds?: readonly string[];
}

/** Tour de poules écrit dans `<Phases>` (#1957) : poules, rang de clôture et statut d'un tireur */
interface XmlPoolRound {
  pools: Pool[];
  /** Rang de clôture du tour ; undefined : inconnu */
  rankOf: (fencerId: string) => number | null | undefined;
  /** Tour suivant : identifiants de ses tireurs (qualifiés de ce tour) ; null : dernier tour */
  nextIds: Set<string> | null;
}

/**
 * Tours de poules de l'épreuve (#1957) : tours clos (`previous`), puis le tour courant. Rang d'un
 * tour clos : son classement de clôture (tour seul ou cumul, `closingRanking`, ADR-0036) ; tour
 * courant : le classement des poules transmis, comme avant les tours multiples.
 */
function xmlPoolRounds(
  competition: Competition,
  current: Pool[] | undefined,
  options: XmlExportOptions | undefined,
  poolRanking: PoolRanking[]
): XmlPoolRound[] {
  // Poule relue d'un état ancien ou incomplet : listes vides plutôt qu'absentes
  const complete = (p: Pool): Pool =>
    p.fencers && p.matches && p.ranking
      ? p
      : { ...p, fencers: p.fencers ?? [], matches: p.matches ?? [], ranking: p.ranking ?? [] };
  // Tour clos écrit s'il a été joué (au moins un tireur) ; tour courant dès qu'il a des poules
  const rounds = [
    ...(options?.previousPoolRounds ?? [])
      .map(r => r.map(complete))
      .filter(r => r.some(p => p.fencers.length > 0)),
    ...(current && current.length > 0 ? [current.map(complete)] : []),
  ];
  const stage = options?.stageEntrantIds ?? [];
  const idsOf = (pools: Pool[]) =>
    new Set([...pools.flatMap(p => p.fencers.map(f => f.id)), ...stage]);
  // Premier rang d'un tireur, comme la recherche dans le classement d'avant les tours multiples
  const overall = new Map<string, number>();
  for (const r of poolRanking) if (!overall.has(r.fencer.id)) overall.set(r.fencer.id, r.rank);
  return rounds.map((pools, round) => {
    const last = round === rounds.length - 1;
    const closing = last
      ? null
      : new Map(
          closingRanking({
            formula: competition.settings?.formula,
            round,
            pools,
            before: rounds.slice(0, round),
            isLaserSabre: competition.weapon === Weapon.LASER,
          }).map(r => [r.fencer.id, r.rank])
        );
    return {
      pools,
      rankOf: id => (closing ?? overall).get(id),
      nextIds: last ? null : idsOf(rounds[round + 1]),
    };
  });
}

/**
 * Code FIE d'une sortie (spécification §7.2.10), d'après le motif déjà enregistré (ADR-0016) :
 * motif `dns` → DNS ; sinon abandon → MED, forfait → DNF ; exclusion → EXC
 */
function fieExitCode(
  kind: ExitKind,
  fencer: Pick<Fencer, 'status' | 'exclusionReason'> | undefined
): string {
  if (kind === 'exclusion') return 'EXC';
  if (fencer && isDns(fencer)) return 'DNS';
  return kind === 'abandon' ? 'MED' : 'DNF';
}

/** Statut FIE d'un tireur sorti de l'épreuve (DNS, DNF, MED, EXC) ; null : classé normalement */
function fieFencerExit(fencer: Pick<Fencer, 'status' | 'exclusionReason'>): string | null {
  switch (fencer.status) {
    case FencerStatus.ABANDONED:
      return fieExitCode('abandon', fencer);
    case FencerStatus.FORFAIT:
      return fieExitCode('forfait', fencer);
    case FencerStatus.EXCLUDED:
      return 'EXC';
    default:
      return null;
  }
}

/**
 * Statut d'un tireur dans la liste d'une phase (profil `fie`) : `Q` et `N` du profil `ffe` gardés,
 * un tireur sorti n'est pas qualifié (`N`) ; l'exempté de la phase (`X`) est écrit à part
 */
function fiePhaseStatus(fencer: Pick<Fencer, 'status'>): string {
  const code = FENCER_XML_STATUS[fencer.status];
  return code === null ? '' : ` Statut="${code === 'Q' ? 'Q' : 'N'}"`;
}

/** Attribut entier du schéma FIE : omis quand la valeur est inconnue, jamais écrit vide */
function intAttr(name: string, value: number | string | null | undefined): string {
  return value === '' || value === null || value === undefined ? '' : ` ${name}="${value}"`;
}

/** Attribut texte facultatif : omis quand vide */
function optAttr(name: string, value: string | null | undefined): string {
  return value ? ` ${name}="${escapeXml(value)}"` : '';
}

const FIE_WEAPONS = new Set(['E', 'F', 'S', 'M', 'X']);
const FIE_DOMAINS = new Set(['I', 'N', 'R', 'L', 'C', 'Z']);

/**
 * En-tête de la racine, profil `fie` (docs/adr/0076) : attributs de `attributsCompetition`
 * seulement ; `Domaine` de l'en-tête fédéral, sinon `C` (entre clubs) ; arme hors FIE (Sabre
 * Laser, autre) : `X` ; sexe `H` / `D` de la fédération ramené à `M` / `F`
 */
function fieHeaderAttributes(competition: Competition): string {
  const fed = competition.settings?.federal;
  const weapon = String(fed?.weapon ?? competition.weapon);
  const sex = String(fed?.gender ?? competition.gender);
  const fieSex = sex === 'H' ? 'M' : sex === 'D' ? 'F' : ['M', 'F', 'X'].includes(sex) ? sex : 'X';
  return (
    ` Version="3.3"` +
    ` ID="${escapeXml(fed?.id ?? '')}"` +
    ` Annee="${escapeXml(fed?.season ?? sportSeason(competition.date))}"` +
    ` Arme="${FIE_WEAPONS.has(weapon) ? weapon : 'X'}"` +
    ` Sexe="${fieSex}"` +
    ` Categorie="${escapeXml(
      fed?.category ?? (CATEGORY_LABELS[competition.category] || competition.category || '')
    )}"` +
    ` Domaine="${fed?.domain && FIE_DOMAINS.has(fed.domain) ? fed.domain : 'C'}"` +
    optAttr('Championnat', fed?.championship ?? competition.championship) +
    optAttr('Federation', fed?.federation) +
    optAttr('Date', fed?.date ?? formatDayFR(competition.date)) +
    optAttr('Organisateur', competition.organizer) +
    optAttr('TitreLong', competition.title) +
    optAttr('TitreCourt', competition.shortTitle) +
    optAttr('Lieu', competition.location) +
    optAttr('URLorganisateur', competition.organizerUrl)
  );
}

/** Tireur d'une liste `<Tireurs>` ou d'une `<Equipe>`, profil `fie` (sans balise de fin) */
function fieFencerAttributes(f: Fencer): string {
  return (
    ` ID="${f.ref}"` +
    ` Nom="${escapeXml(f.lastName)}"` +
    ` Prenom="${escapeXml(f.firstName)}"` +
    optAttr('DateNaissance', formatDayFR(f.birthDate)) +
    optAttr('Sexe', f.gender) +
    optAttr('Nation', f.nationality) +
    optAttr('Ligue', f.region) +
    optAttr('Club', f.club) +
    optAttr('Licence', f.license) +
    optAttr('LicenceNat', f.license)
  );
}

/** Arbitre de la liste `<Arbitres>`, profil `fie` : `Sexe` limité à F / M par le schéma */
function fieRefereeXml(a: Referee): string {
  const sex = String(a.gender ?? '');
  return (
    `  <Arbitre` +
    ` ID="${a.ref}"` +
    ` Nom="${escapeXml(a.lastName)}"` +
    ` Prenom="${escapeXml(a.firstName)}"` +
    optAttr('DateNaissance', formatDayFR(a.birthDate)) +
    (sex === 'M' || sex === 'F' ? ` Sexe="${sex}"` : '') +
    optAttr('Nation', a.nationality) +
    optAttr('Ligue', a.region) +
    optAttr('Club', a.club) +
    optAttr('Licence', a.license) +
    optAttr('Categorie', a.category ? CATEGORY_LABELS[a.category] || a.category : '') +
    `/>`
  );
}

const CATEGORY_LABELS: Record<string, string> = {
  U9: 'M9',
  U11: 'M11',
  U13: 'M13',
  U15: 'M15',
  U17: 'M17',
  U20: 'M20',
  U23: 'M23',
  SEN: 'Seniors',
  SENIOR: 'Seniors',
  V35: '+35',
  V1: 'Vétérans 1',
  V2: 'Vétérans 2',
  V3: 'Vétérans 3',
  V4: 'Vétérans 4',
};

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function formatDateFR(date?: Date | string): string {
  const d = date instanceof Date ? date : date ? new Date(date) : undefined;
  if (!d || isNaN(d.getTime())) return '';
  return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}`;
}

/**
 * Jour calendaire jj.mm.aaaa (naissance, date de l'épreuve) : jour enregistré (isoDay), jamais
 * celui de l'heure locale (base : minuit UTC, la veille à l'ouest de Greenwich)
 */
function formatDayFR(date?: Date | string): string {
  const day = isoDay(date);
  return day ? `${day.slice(8, 10)}.${day.slice(5, 7)}.${day.slice(0, 4)}` : '';
}

function formatTimeFR(date?: Date | string): string {
  const d = date instanceof Date ? date : date ? new Date(date) : undefined;
  if (!d || isNaN(d.getTime())) return '';
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** Saison sportive (septembre → août) au format fédéral : « 2026 - 2027 » */
export function sportSeason(date?: Date | string): string {
  // Jour de l'épreuve, pas l'heure locale (minuit UTC : la veille à l'ouest de Greenwich)
  const day = isoDay(date);
  if (!day) return '';
  const [year, month] = [Number(day.slice(0, 4)), Number(day.slice(5, 7))];
  const start = month >= 9 ? year : year - 1;
  return `${start} - ${start + 1}`;
}

/**
 * Attributs d'identification de l'épreuve (#1949). Les valeurs lues dans les fichiers de la
 * fédération (`settings.federal`, #1938) sont restituées telles quelles : l'extranet rejette
 * un résultat dont l'ID, la saison, l'arme, le sexe ou la date ne correspondent pas.
 * Sans données fédérales, `ID` reste vide (jamais l'identifiant interne).
 */
export function federalHeaderAttributes(competition: Competition): string {
  const fed = competition.settings?.federal;
  const schedule = competition.settings?.schedule;
  const attr = (name: string, value: string | undefined) => ` ${name}="${escapeXml(value ?? '')}"`;
  return (
    attr('Championnat', fed?.championship ?? competition.championship) +
    attr('ID', fed?.id) +
    attr('Annee', fed?.season ?? sportSeason(competition.date)) +
    attr('Arme', fed?.weapon ?? competition.weapon) +
    attr('Sexe', fed?.gender ?? competition.gender) +
    (fed?.federation ? attr('Federation', fed.federation) : '') +
    (fed?.domain ? attr('Domaine', fed.domain) : '') +
    attr(
      'Categorie',
      fed?.category ?? (CATEGORY_LABELS[competition.category] || competition.category)
    ) +
    attr('Date', fed?.date ?? formatDayFR(competition.date)) +
    attr('Appel', schedule?.checkIn ?? formatTimeFR(competition.checkInTime)) +
    attr('Scratch', schedule?.scratch ?? formatTimeFR(competition.scratchTime)) +
    attr('Debut', schedule?.start ?? formatTimeFR(competition.startTime))
  );
}

/** Licence nationale telle qu'Engarde la renvoie (zéros initiaux conservés) */
export function federalLicenceAttributes(license?: string): string {
  const lic = escapeXml(license || '');
  return lic ? ` LicenceNat="${lic}" IdOrigine="${lic}"` : '';
}

/**
 * Export results as BPM - Escrime XML format (CompetitionIndividuelle/CompetitionParEquipes spec).
 * Structure : racine → Tireurs → Equipes → Arbitres → Phases (TourDePoules, PhaseDeTableaux, ClassementGeneral).
 * Profil `fie` (docs/adr/0076) : racine → Tireurs → Arbitres → Phases (TourDePoules,
 * PhaseDeTableaux), attributs et ordre du schéma FIE 3.3.
 */
export function exportResultsXMLFFE(
  competition: Competition,
  poolRanking: PoolRanking[],
  finalResults: ExportFinalResult[],
  pools?: Pool[],
  tableauMatches?: TableauMatchForXML[],
  /** Inscrits (statut courant ; liste d'appel avant tout classement, sans les tireurs des filles) */
  fencers?: Fencer[],
  referees?: Referee[],
  /** Tableaux de classement (« toutes les places ») : une suite chacun (docs/adr/0046) */
  consolationBrackets?: XmlConsolationBracket<TableauMatchForXML>[],
  /** Profil d'écriture (docs/adr/0076) ; absent : `ffe` */
  options?: XmlExportOptions
): string {
  const fie = options?.profile === 'fie';
  // Carton noir (#1418) : rang NULL (attribut vide), les suivants remontent, ex aequo départagés
  // par le rang de poules. `fencers` (liste courante) rafraîchit statut / motif des instantanés.
  const live = new Map((fencers ?? []).map(f => [f.id, f]));
  const fresh = (f: Fencer): Fencer => {
    const l = live.get(f.id);
    return l ? { ...f, status: l.status, exclusionReason: l.exclusionReason } : f;
  };
  // Classement final : une seule règle pour l'écran, les exports et le moteur (docs/adr/0043, F4d)
  const finalRankMap = new Map<string, number | null>();
  for (const r of finalRanking({
    finalResults: finalResults.filter(r => r.fencer?.id) as TableauResult[],
    poolRanking,
    // Le XML garde le rang du classement des poules pour les éliminés des poules, égalités comprises
    poolRanks: 'pool',
    refresh: fresh,
  })) {
    finalRankMap.set(r.fencer.id, r.rank);
  }

  // Arbitres (#1328) : liste courante prioritaire sur l'instantané de la compétition
  const allReferees = new Map<string, Referee>();
  for (const a of [...(competition.referees ?? []), ...(referees ?? [])]) allReferees.set(a.id, a);
  // Rôle FIE 3.3 : P = principal, A = deuxième arbitre (le premier de la liste est P)
  const refereeRefs = (list: Array<{ id: string } | null | undefined>): string[] => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const r of list) {
      const ref = r ? allReferees.get(r.id)?.ref : undefined;
      if (r && ref != null && !seen.has(r.id)) {
        seen.add(r.id);
        const role = out.length === 0 ? 'P' : 'A';
        out.push(`<Arbitre REF="${ref}" Role="${role}"/>`);
      }
    }
    return out;
  };
  // Latéralité FIE : G = gaucher, D = droitier
  const lateralite = (f: Fencer): string => (f.handedness === 'L' ? 'G' : 'D');
  // Date / Heure du match (#1957) : jj.mm.aaaa / HH:MM
  const matchDateAttrs = (t?: Date | string): string => {
    const date = formatDateFR(t);
    if (!date) return '';
    return ` Date="${date}" Heure="${formatTimeFR(t)}"`;
  };

  const rootTag = competition.isTeamEvent ? 'CompetitionParEquipes' : 'CompetitionIndividuelle';
  // Tous les tours de poules (#1957) : tours clos, puis le tour courant
  const poolRounds = xmlPoolRounds(competition, pools, options, poolRanking);
  if (fie) {
    return fieResultsXml({
      competition,
      rootTag,
      poolRounds,
      poolRanking,
      finalRankMap,
      fresh,
      fencers,
      finalResults,
      tableauMatches,
      consolationBrackets,
      allReferees: [...allReferees.values()],
      refereeRefs,
      lateralite,
      matchDateAttrs,
    });
  }
  const settings = competition.settings;
  // Numéros des phases (#1957) : pointage 1, un par tour de poules à partir de 2, puis le tableau
  // et le classement général ; un seul tour : 2, 3 et 4 comme avant les tours multiples
  const tableauPhaseId = Math.max(poolRounds.length, 1) + 2;
  const generalPhaseId = tableauPhaseId + 1;
  const phaseEnCours =
    tableauMatches && tableauMatches.length > 0
      ? generalPhaseId
      : poolRounds.length > 0
        ? poolRounds.length + 1
        : 1;

  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push(
    `<${rootTag}` +
      ` Version="3.3"` +
      ` Couleur="${escapeXml(competition.color || '')}"` +
      federalHeaderAttributes(competition) +
      ` Organisateur="${escapeXml(competition.organizer || '')}"` +
      ` Niveau="${escapeXml(settings?.gregLevel ?? GREG_DEFAULT_LEVEL)}"` +
      ` TitreLong="${escapeXml(competition.title)}"` +
      ` URLorganisateur="${escapeXml(competition.organizerUrl || '')}"` +
      ` ScoreAleatoire="${settings?.randomScore ? '1' : '0'}"` +
      ` TailleMinimaleEquipe="${settings?.minTeamSize ?? 3}"` +
      ` ClassementDefautEquipe="${settings?.defaultRanking ?? 9999}"` +
      ` ClassementManuel="${settings?.manualRanking ? '1' : '0'}"` +
      ` Lieu="${escapeXml(competition.location || '')}"` +
      ` Label="${escapeXml(competition.shortTitle || '')}">`
  );

  // Avant tout classement (inscription, pointage, poules en cours) : liste d'appel `fencers`,
  // comme BellePoule, pour les inscrits de GREG (#2719). À l'appelant d'en retirer les tireurs
  // passés dans une branche (fencersWithoutSplit, ADR-0039). Ensuite : le classement des poules
  const entries: Array<{ fencer: Fencer; rank: number | '' }> =
    poolRanking.length === 0 && finalRankMap.size === 0
      ? (fencers ?? []).map(f => ({ fencer: fresh(f), rank: '' }))
      : poolRanking.map(r => ({ fencer: r.fencer, rank: r.rank }));

  lines.push(' <Tireurs>');
  for (const r of entries) {
    const f = r.fencer;
    const finalRank = finalRankMap.get(f.id) ?? '';
    lines.push(
      `  <Tireur` +
        ` ID="${f.ref}"` +
        ` Classement="${finalRank}"` +
        ` Nom="${escapeXml(f.lastName)}"` +
        ` Prenom="${escapeXml(f.firstName)}"` +
        ` DateNaissance="${formatDayFR(f.birthDate)}"` +
        ` Sexe="${escapeXml(f.gender)}"` +
        ` Nation="${escapeXml(f.nationality || '')}"` +
        ` Region="${escapeXml(f.region || '')}"` +
        ` Ligue="${escapeXml(f.region || '')}"` +
        ` Club="${escapeXml(f.club || '')}"` +
        ` Licence="${escapeXml(f.license || '')}"` +
        federalLicenceAttributes(f.license) +
        ` Ranking="${f.ranking ?? 0}"` +
        ` Exporte="0"` +
        fencerXmlStatusAttributes(f) +
        ` Points=""` +
        ` Lateralite="${lateralite(f)}"` +
        ` Departement=""` +
        ` RangPoules="${r.rank}"` +
        ` RangFinal="${finalRank}"/>`
    );
  }
  lines.push(' </Tireurs>');

  lines.push(' <Equipes/>');

  lines.push(' <Arbitres>');
  for (const a of allReferees.values()) {
    lines.push(
      `  <Arbitre` +
        ` ID="${a.ref}"` +
        ` Nom="${escapeXml(a.lastName)}"` +
        ` Prenom="${escapeXml(a.firstName)}"` +
        ` DateNaissance="${formatDayFR(a.birthDate)}"` +
        ` Sexe="${escapeXml(a.gender)}"` +
        ` Arme="${escapeXml(competition.weapon)}"` +
        ` Nation="${escapeXml(a.nationality || '')}"` +
        ` Region="${escapeXml(a.region || '')}"` +
        ` Ligue="${escapeXml(a.region || '')}"` +
        ` Club="${escapeXml(a.club || '')}"` +
        ` Licence="${escapeXml(a.license || '')}"` +
        ` Categorie="${escapeXml(a.category ? CATEGORY_LABELS[a.category] || a.category : '')}"` +
        ` Ranking="0"` +
        ` Exporte="0"` +
        ` Statut="F"` +
        ` Departement=""/>`
    );
  }
  lines.push(' </Arbitres>');

  lines.push(` <Phases PhaseEnCours="${phaseEnCours}">`);
  lines.push('  <Pointage/>');

  poolRounds.forEach(({ pools, rankOf, nextIds }, round) => {
    const poolScoreMax = pools[0]?.matches[0]?.maxScore ?? 5;
    lines.push(
      `  <TourDePoules PhaseID="${round + 2}" ID="Tour n° ${round + 1}" ScoreMax="${poolScoreMax}" NbDePoules="${pools.length}">`
    );
    // Statut dans un tour clos : Q s'il est au tour suivant, sinon N (ou sa sortie A, E, F)
    const roundStatus = (f: Fencer): string => {
      if (!nextIds) return fencerXmlStatusAttributes(f);
      if (nextIds.has(f.id))
        return fencerXmlStatusAttributes({ ...f, status: FencerStatus.QUALIFIED });
      return fencerXmlStatusAttributes(
        FENCER_XML_STATUS[f.status] === 'Q' ? { ...f, status: FencerStatus.ELIMINATED } : f
      );
    };
    let seed = 1;
    for (const pool of pools) {
      for (const f of pool.fencers) {
        lines.push(
          `   <Tireur REF="${f.ref}" RangInitial="${seed++}" RangFinal="${rankOf(f.id) ?? ''}"${roundStatus(f)}/>`
        );
      }
    }
    for (const pool of pools) {
      lines.push(
        `   <Poule ID="${pool.number}"${pool.strip != null ? ` Piste="${pool.strip}"` : ''}>`
      );
      pool.fencers.forEach((f, idx) => {
        const pr = pool.ranking.find(r => r.fencer.id === f.id);
        lines.push(
          `    <Tireur REF="${f.ref}" NoDansLaPoule="${idx + 1}"` +
            ` NbVictoires="${pr?.victories ?? 0}" NbMatches="${pr?.matchesPlayed ?? 0}"` +
            ` TD="${pr?.touchesScored ?? 0}" TR="${pr?.touchesReceived ?? 0}" RangPoule="${pr?.rank ?? ''}"/>`
        );
      });
      for (const a of refereeRefs(pool.referees ?? [])) lines.push(`    ${a}`);
      let matchId = 1;
      for (const match of pool.matches) {
        if (!match.fencerA || !match.fencerB || match.status !== MatchStatus.FINISHED) continue;
        const sA = match.scoreA;
        const sB = match.scoreB;
        const stA = sA?.isAbstention
          ? 'A'
          : sA?.isForfait
            ? 'F'
            : sA?.isExclusion
              ? 'E'
              : sA?.isVictory
                ? 'V'
                : 'D';
        const stB = sB?.isAbstention
          ? 'A'
          : sB?.isForfait
            ? 'F'
            : sB?.isExclusion
              ? 'E'
              : sB?.isVictory
                ? 'V'
                : 'D';
        lines.push(`    <Match ID="${matchId++}"${matchDateAttrs(match.startTime)}>`);
        lines.push(
          `     <Tireur REF="${match.fencerA.ref}" Score="${sA?.value ?? 0}" Statut="${stA}"/>`
        );
        lines.push(
          `     <Tireur REF="${match.fencerB.ref}" Score="${sB?.value ?? 0}" Statut="${stB}"/>`
        );
        for (const a of refereeRefs([match.referee])) lines.push(`     ${a}`);
        lines.push(`    </Match>`);
      }
      lines.push(`   </Poule>`);
    }
    lines.push(`  </TourDePoules>`);
  });

  if (tableauMatches && tableauMatches.length > 0) {
    const tableScoreMax = tableauMatches.find(m => m.maxScore != null)?.maxScore ?? 15;
    lines.push(`  <PhaseDeTableaux PhaseID="${tableauPhaseId}" ScoreMax="${tableScoreMax}">`);
    for (const r of poolRanking) {
      const finalRank = finalRankMap.get(r.fencer.id) ?? '';
      lines.push(
        `   <Tireur REF="${r.fencer.ref}" RangInitial="${r.rank}" RangFinal="${finalRank}"/>`
      );
    }

    // Une SuiteDeTableaux par tableau (docs/adr/0046) : principal (barrages en premier tableau,
    // de taille double), petite finale et tableaux de classement, forme de l'export réel
    const suites = layoutSuites(individualBracket(tableauMatches, consolationBrackets ?? []));
    lines.push(
      ...suitesXml(suites, '   ', (m, idx) => {
        // Exempt (#1328) : le vainqueur par exempt est placé dans sa case, qualifié sans adversaire
        // Exempt (#1957) : deux <Tireur>, celui de l'exempt reste vide (ni score ni statut)
        if (!m.fencerA || !m.fencerB) {
          const solo = m.fencerA ?? m.fencerB;
          if (!solo) return [];
          return [
            `<Match ID="${idx}"${matchDateAttrs(m.startTime)}>`,
            ` <Tireur REF="${solo.ref}" Score="0" Statut="Q"/>`,
            ` <Tireur/>`,
            `</Match>`,
          ];
        }
        const [stA, stB] = tableauMatchStatuses(m);
        const piste = m.arena != null ? ` Piste="${m.arena}"` : '';
        return [
          `<Match ID="${idx}"${piste}${matchDateAttrs(m.startTime)}>`,
          ` <Tireur REF="${m.fencerA.ref}" Score="${m.scoreA ?? 0}" Statut="${stA}"/>`,
          ` <Tireur REF="${m.fencerB.ref}" Score="${m.scoreB ?? 0}" Statut="${stB}"/>`,
          ...refereeRefs([m.referee, ...(m.referees ?? [])]).map(a => ` ${a}`),
          `</Match>`,
        ];
      })
    );
    lines.push(`  </PhaseDeTableaux>`);
  }

  lines.push(`  <ClassementGeneral PhaseID="${generalPhaseId}"/>`);
  lines.push(' </Phases>');
  lines.push(`</${rootTag}>`);
  return lines.join('\n');
}

/** Données calculées par `exportResultsXMLFFE`, écrites au profil `fie` */
interface FieIndividualInput {
  competition: Competition;
  rootTag: string;
  /** Tous les tours de poules, le tour courant en dernier (#1957) */
  poolRounds: XmlPoolRound[];
  poolRanking: PoolRanking[];
  finalRankMap: Map<string, number | null>;
  fresh: (f: Fencer) => Fencer;
  fencers?: Fencer[];
  finalResults: ExportFinalResult[];
  tableauMatches?: TableauMatchForXML[];
  consolationBrackets?: XmlConsolationBracket<TableauMatchForXML>[];
  allReferees: Referee[];
  refereeRefs: (list: Array<{ id: string } | null | undefined>) => string[];
  lateralite: (f: Fencer) => string;
  matchDateAttrs: (t?: Date | string) => string;
}

/**
 * Résultats individuels au profil `fie` (docs/adr/0076) : mêmes rangs, poules et suites que le
 * profil `ffe`, écrits selon le schéma FIE 3.3 — attributs autorisés seulement, entiers inconnus
 * omis, `Arbitre` avant `Tireur` dans `<Match>`, codes DNS / DNF / MED / EXC, `NbQualifiesParPoule`
 * et `NbQualifiesParIndice` (poolQualifierSplit), sans `ScoreMax`, `PhaseEnCours`, `Pointage`,
 * `ClassementGeneral` ni `<Equipes/>`.
 */
function fieResultsXml(input: FieIndividualInput): string {
  const { competition, poolRanking, finalRankMap, fresh, poolRounds, tableauMatches } = input;
  const { refereeRefs, matchDateAttrs } = input;
  const hasPools = poolRounds.length > 0;
  const hasTableau = !!tableauMatches && tableauMatches.length > 0;
  // Tireurs connus par identifiant, statut et motif à jour (sorties DNS / DNF / MED)
  const byId = new Map<string, Fencer>();
  for (const f of [
    ...poolRanking.map(r => r.fencer),
    ...input.finalResults.map(r => r.fencer).filter(Boolean),
    ...(input.fencers ?? []),
  ]) {
    if (f?.id) byId.set(f.id, fresh(f));
  }
  const exit = (kind: ExitKind, fencerId: string) => fieExitCode(kind, byId.get(fencerId));

  // Tireurs du tableau (consolantes comprises) ; exemptés du tour de poules : au tableau sans poule
  const inTableau = new Map<string, Fencer>();
  for (const m of [
    ...(tableauMatches ?? []),
    ...(input.consolationBrackets ?? []).flatMap(b => b.matches),
  ]) {
    for (const f of [m.fencerA, m.fencerB]) {
      if (f?.id && !inTableau.has(f.id)) inTableau.set(f.id, byId.get(f.id) ?? fresh(f as Fencer));
    }
  }
  const inPools = new Set(poolRanking.map(r => r.fencer.id));
  const roundExempts: Fencer[] =
    hasPools && hasTableau ? [...inTableau.values()].filter(f => !inPools.has(f.id)) : [];

  const lines: string[] = ['<?xml version="1.0" encoding="UTF-8"?>'];
  lines.push(`<${input.rootTag}${fieHeaderAttributes(competition)}>`);

  const entries: Fencer[] =
    poolRanking.length === 0 && finalRankMap.size === 0
      ? (input.fencers ?? []).map(fresh)
      : [...poolRanking.map(r => fresh(r.fencer)), ...roundExempts];
  lines.push(' <Tireurs>');
  for (const f of entries) {
    const statut = fieFencerExit(f);
    lines.push(
      `  <Tireur` +
        fieFencerAttributes(f) +
        ` Lateralite="${input.lateralite(f)}"` +
        intAttr('Classement', finalRankMap.get(f.id)) +
        (statut ? ` Statut="${statut}"` : '') +
        `/>`
    );
  }
  lines.push(' </Tireurs>');

  lines.push(' <Arbitres>');
  for (const a of input.allReferees) lines.push(fieRefereeXml(a));
  lines.push(' </Arbitres>');

  lines.push(' <Phases>');
  // Numéros des phases (#1957) : un par tour de poules à partir de 1, puis le tableau
  const tableauPhaseId = String(poolRounds.length + 1);
  const formula = formulaOf(competition);

  poolRounds.forEach(({ pools, rankOf, nextIds }, round) => {
    const poolPhaseId = String(round + 1);
    // Qualifiés réels du tour : tireurs présents au tour suivant, sinon au tableau (exemptés du
    // tour exclus) ; règle du tour d'après la formule, tableau tiré ou non ; formule sans suite :
    // aucune règle
    const roundIds = pools.flatMap(p => p.fencers.map(f => f.id));
    const qualified = nextIds
      ? roundIds.filter(id => nextIds.has(id)).length
      : hasTableau
        ? poolRanking.filter(r => inTableau.has(r.fencer.id)).length
        : 0;
    const rule = nextIds
      ? phaseSettings(formula, { kind: 'pool', round })?.qualification
      : tableauQualificationOf(formula);
    const split = poolQualifierSplit(rule, pools.length, qualified);
    const nextPhaseId = nextIds ? String(round + 2) : hasTableau ? tableauPhaseId : '';
    lines.push(
      `  <TourDePoules PhaseID="${poolPhaseId}" ID="${poolPhaseId}" NbDePoules="${pools.length}"` +
        ` NbQualifiesParPoule="${split.perPool}" NbQualifiesParIndice="${split.byIndex}"` +
        (nextPhaseId ? ` PhaseSuivanteDesQualifies="${nextPhaseId}"` : '') +
        `>`
    );
    // Statut dans un tour clos : Q s'il est au tour suivant, sinon N
    const roundStatus = (f: Fencer): string =>
      nextIds ? ` Statut="${nextIds.has(f.id) ? 'Q' : 'N'}"` : fiePhaseStatus(f);
    let seed = 1;
    for (const pool of pools) {
      for (const f of pool.fencers) {
        lines.push(
          `   <Tireur REF="${f.ref}" RangInitial="${seed++}"` +
            intAttr('RangFinal', rankOf(f.id)) +
            roundStatus(f) +
            `/>`
        );
      }
    }
    // Exemptés du tour de poules : listés au dernier tour, celui qui précède le tableau
    for (const f of nextIds ? [] : roundExempts) {
      lines.push(`   <Tireur REF="${f.ref}" RangInitial="${seed++}" Statut="X"/>`);
    }
    for (const pool of pools) {
      lines.push(`   <Poule ID="${pool.number}"${optAttr('Piste', pool.strip?.toString())}>`);
      pool.fencers.forEach((f, idx) => {
        const pr = pool.ranking.find(r => r.fencer.id === f.id);
        lines.push(
          `    <Tireur REF="${f.ref}" NoDansLaPoule="${idx + 1}"` +
            ` NbVictoires="${pr?.victories ?? 0}" NbMatches="${pr?.matchesPlayed ?? 0}"` +
            ` TD="${pr?.touchesScored ?? 0}" TR="${pr?.touchesReceived ?? 0}"` +
            intAttr('RangPoule', pr?.rank) +
            `/>`
        );
      });
      for (const a of refereeRefs(pool.referees ?? [])) lines.push(`    ${a}`);
      let matchId = 1;
      for (const match of pool.matches) {
        if (!match.fencerA || !match.fencerB || match.status !== MatchStatus.FINISHED) continue;
        const statut = (sc: Match['scoreA'], fencerId: string) =>
          sc?.isAbstention
            ? exit('abandon', fencerId)
            : sc?.isForfait
              ? exit('forfait', fencerId)
              : sc?.isExclusion
                ? 'EXC'
                : sc?.isVictory
                  ? 'V'
                  : 'D';
        lines.push(`    <Match ID="${matchId++}"${matchDateAttrs(match.startTime)}>`);
        for (const a of refereeRefs([match.referee])) lines.push(`     ${a}`);
        lines.push(
          `     <Tireur REF="${match.fencerA.ref}" Score="${match.scoreA?.value ?? 0}" Statut="${statut(match.scoreA, match.fencerA.id)}"/>`,
          `     <Tireur REF="${match.fencerB.ref}" Score="${match.scoreB?.value ?? 0}" Statut="${statut(match.scoreB, match.fencerB.id)}"/>`
        );
        lines.push(`    </Match>`);
      }
      lines.push(`   </Poule>`);
    }
    lines.push(`  </TourDePoules>`);
  });

  if (hasTableau && tableauMatches) {
    lines.push(`  <PhaseDeTableaux PhaseID="${tableauPhaseId}" ID="1">`);
    for (const r of poolRanking) {
      lines.push(
        `   <Tireur REF="${r.fencer.ref}"` +
          intAttr('RangInitial', r.rank) +
          intAttr('RangFinal', finalRankMap.get(r.fencer.id)) +
          `/>`
      );
    }
    for (const f of roundExempts) {
      lines.push(`   <Tireur REF="${f.ref}"${intAttr('RangFinal', finalRankMap.get(f.id))}/>`);
    }
    const suites = layoutSuites(individualBracket(tableauMatches, input.consolationBrackets ?? []));
    lines.push(
      ...suitesXml(suites, '   ', (m, idx) => {
        // Exempt (#1957) : deux <Tireur>, celui de l'exempt reste vide (ni score ni statut)
        if (!m.fencerA || !m.fencerB) {
          const solo = m.fencerA ?? m.fencerB;
          if (!solo) return [];
          return [
            `<Match ID="${idx}"${matchDateAttrs(m.startTime)}>`,
            ` <Tireur REF="${solo.ref}" Score="0" Statut="Q"/>`,
            ` <Tireur/>`,
            `</Match>`,
          ];
        }
        const [stA, stB] = tableauMatchStatuses(m, exit);
        return [
          `<Match ID="${idx}"${optAttr('Piste', m.arena?.toString())}${matchDateAttrs(m.startTime)}>`,
          ...refereeRefs([m.referee, ...(m.referees ?? [])]).map(a => ` ${a}`),
          ` <Tireur REF="${m.fencerA.ref}" Score="${m.scoreA ?? 0}" Statut="${stA}"/>`,
          ` <Tireur REF="${m.fencerB.ref}" Score="${m.scoreB ?? 0}" Statut="${stB}"/>`,
          `</Match>`,
        ];
      })
    );
    lines.push(`  </PhaseDeTableaux>`);
  }

  lines.push(' </Phases>');
  lines.push(`</${input.rootTag}>`);
  return lines.join('\n');
}

/**
 * Résultats d'une épreuve par équipes en XML (#1949), structure des fichiers Engarde acceptés par
 * l'extranet : racine `CompetitionParEquipes`, équipes avec nom (celui de la fédération),
 * classement final et tireurs imbriqués (licence en `LicenceNat` / `IdOrigine`), puis arbitres.
 */
export function exportTeamResultsXMLFFE(
  competition: Competition,
  teams: TeamResultForFFF[],
  referees: Referee[] = [],
  /** Tableau d'équipes (docs/adr/0046) : `<Phases>` et une suite par tableau ; absent : sans phases */
  tableau?: TeamXmlTableauInput,
  /** Profil d'écriture (docs/adr/0076) ; absent : `ffe` */
  options?: XmlExportOptions
): string {
  const fie = options?.profile === 'fie';
  const lines: string[] = ['<?xml version="1.0" encoding="UTF-8"?>'];
  lines.push(
    fie
      ? `<CompetitionParEquipes${fieHeaderAttributes(competition)}>`
      : `<CompetitionParEquipes` +
          federalHeaderAttributes(competition) +
          ` Organisateur="${escapeXml(competition.organizer || '')}"` +
          ` TitreLong="${escapeXml(competition.title)}"` +
          ` TitreCourt="${escapeXml(competition.shortTitle || '')}"` +
          ` Lieu="${escapeXml(competition.location || '')}"` +
          ` TailleMinimaleEquipe="${competition.settings?.minTeamSize ?? 3}">`
  );
  const sorted = [...teams].sort(
    (a, b) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER)
  );
  lines.push(' <Equipes>');
  sorted.forEach((team, index) => {
    const first = team.fencers[0];
    if (fie) {
      lines.push(
        `  <Equipe ID="${index + 1}"` +
          ` Nom="${escapeXml(team.name)}"` +
          ` Nation="${escapeXml(first?.nationality || 'FRA')}"` +
          optAttr('Ligue', first?.region) +
          optAttr('Club', team.club || first?.club) +
          intAttr('Classement', team.rank) +
          `>`
      );
      for (const f of team.fencers) lines.push(`   <Tireur${fieFencerAttributes(f)}/>`);
      lines.push('  </Equipe>');
      return;
    }
    lines.push(
      `  <Equipe ID="${index + 1}"` +
        ` Nom="${escapeXml(team.name)}"` +
        ` Nation="${escapeXml(first?.nationality || 'FRA')}"` +
        ` Ligue="${escapeXml(first?.region || '')}"` +
        ` Club="${escapeXml(team.club || first?.club || '')}"` +
        ` Classement="${team.rank ?? ''}">`
    );
    for (const f of team.fencers) {
      lines.push(
        `   <Tireur` +
          ` ID="${f.ref}"` +
          ` Nom="${escapeXml(f.lastName)}"` +
          ` Prenom="${escapeXml(f.firstName)}"` +
          ` DateNaissance="${formatDayFR(f.birthDate)}"` +
          ` Sexe="${escapeXml(f.gender)}"` +
          ` Nation="${escapeXml(f.nationality || '')}"` +
          ` Ligue="${escapeXml(f.region || '')}"` +
          ` Club="${escapeXml(f.club || '')}"` +
          ` Licence="${escapeXml(f.license || '')}"` +
          federalLicenceAttributes(f.license) +
          `/>`
      );
    }
    lines.push('  </Equipe>');
  });
  lines.push(' </Equipes>');
  lines.push(' <Arbitres>');
  for (const a of referees) {
    lines.push(
      `  <Arbitre ID="${a.ref}"` +
        ` Nom="${escapeXml(a.lastName)}"` +
        ` Prenom="${escapeXml(a.firstName)}"` +
        ` Nation="${escapeXml(a.nationality || '')}"` +
        ` Ligue="${escapeXml(a.region || '')}"` +
        ` Club="${escapeXml(a.club || '')}"` +
        ` Licence="${escapeXml(a.license || '')}"/>`
    );
  }
  lines.push(' </Arbitres>');
  if (tableau) lines.push(...teamPhasesXml(competition, sorted, tableau, fie));
  lines.push('</CompetitionParEquipes>');
  return lines.join('\n');
}

/** Rencontre d'équipes écrite dans le XML : relais terminés (score de chaque relais) */
export interface TeamXmlMatch extends TeamBracketMatchState {
  id: string;
  scoreBoutsA: number;
  scoreBoutsB: number;
  arena?: number | null;
  bouts: Array<{
    boutOrder: number;
    fencerAId: string;
    fencerBId: string;
    scoreA: number;
    scoreB: number;
    status: string;
  }>;
}

/** Tableau d'équipes de l'état (getCompetitionState.teams, docs/adr/0046) */
export interface TeamXmlTableauInput {
  /** Équipes du tableau tiré par emplacement, sans les exempts (`tableauPlacement`) */
  placement: string[];
  /** Équipes dans l'ordre d'entrée (`tableauSeeds`) : RangInitial */
  seeds: string[];
  /** Rencontres du tableau principal, petite finale (case t1-1) comprise */
  matches: TeamXmlMatch[];
  /** Tableaux de classement (« toutes les places ») et leurs rencontres */
  classificationTables?: Array<TeamBracketTable & { matches: TeamXmlMatch[] }>;
}

/**
 * `<Phases>` d'une épreuve par équipes (docs/adr/0046) : une PhaseDeTableaux, équipes
 * `<Equipe REF RangInitial RangFinal>`, une SuiteDeTableaux par tableau ; rencontre : deux
 * `<Equipe REF Score Statut Place Cote>` (score cumulé) et un `<Assaut>` par relais
 * (`<Tireur REF Score Cote>`, cumul après le relais) ; exempt : `<Equipe REF Statut="V"
 * Place="…"/>` face à une `<Equipe/>` vide. Le tour de poules n'est pas exporté (#2366).
 */
function teamPhasesXml(
  competition: Competition,
  sorted: TeamResultForFFF[],
  tableau: TeamXmlTableauInput,
  /** Profil `fie` (docs/adr/0076) : ni `Place` ni `Cote` sur `<Equipe>`, entiers inconnus omis */
  fie = false
): string[] {
  const refOf = new Map<string, number>();
  sorted.forEach((t, i) => {
    if (t.id) refOf.set(t.id, i + 1);
  });
  const rankOf = new Map(sorted.map(t => [t.id, t.rank]));
  const fencerRef = new Map(sorted.flatMap(t => t.fencers.map(f => [f.id, f.ref])));
  let size = 2;
  while (size < tableau.placement.length) size *= 2;
  const placement: (string | null)[] = new Array(size).fill(null);
  generateSeedingChart(size).forEach((seed, pos) => {
    placement[pos] = tableau.placement[seed - 1] ?? null;
  });
  const main = mainBracketTable(competition.id, {
    size,
    slots: Array.from({ length: size / 2 }, (_, p) => ({
      round: size / 2,
      position: p,
      teamAId: placement[p * 2],
      teamBId: placement[p * 2 + 1],
      isBye: !(placement[p * 2] && placement[p * 2 + 1]),
    })),
  });
  const tables = tableau.classificationTables ?? [];
  const matches = new Map<string, TeamXmlMatch[]>([
    [competition.id, tableau.matches],
    ...tables.map((t): [string, TeamXmlMatch[]] => [t.id, t.matches]),
  ]);
  const suites = layoutSuites(teamBracket(main, tables, matches));
  const out = ['  <Phases>', '   <PhaseDeTableaux PhaseID="PhaseTableaux1" ID="1">'];
  tableau.seeds.forEach((id, i) => {
    const ref = refOf.get(id);
    if (ref !== undefined)
      out.push(
        fie
          ? `    <Equipe REF="${ref}" RangInitial="${i + 1}"${intAttr('RangFinal', rankOf.get(id))}/>`
          : `    <Equipe REF="${ref}" RangInitial="${i + 1}" RangFinal="${rankOf.get(id) ?? ''}"/>`
      );
  });
  out.push(
    ...suitesXml(suites, '    ', (e, idx) => {
      if (e.kind === 'bye') {
        const ref = refOf.get(e.teamId);
        if (ref === undefined) return [];
        return [
          `<Match ID="${idx}">`,
          fie
            ? ` <Equipe REF="${ref}" Statut="V"/>`
            : ` <Equipe REF="${ref}" Statut="V" Place="${e.place}"/>`,
          ' <Equipe/>',
          '</Match>',
        ];
      }
      const m = e.match;
      const piste = m.arena != null ? ` Piste="${m.arena}"` : '';
      const statut = (id: string) => (m.winnerId === id ? 'V' : 'D');
      const lines = fie
        ? [
            `<Match ID="${idx}"${piste}>`,
            ` <Equipe REF="${refOf.get(m.teamAId) ?? ''}" Score="${m.scoreBoutsA}" Statut="${statut(m.teamAId)}"/>`,
            ` <Equipe REF="${refOf.get(m.teamBId) ?? ''}" Score="${m.scoreBoutsB}" Statut="${statut(m.teamBId)}"/>`,
          ]
        : [
            `<Match ID="${idx}"${piste}>`,
            ` <Equipe REF="${refOf.get(m.teamAId) ?? ''}" Score="${m.scoreBoutsA}" Statut="${statut(m.teamAId)}" Place="${e.placeA}" Cote="D"/>`,
            ` <Equipe REF="${refOf.get(m.teamBId) ?? ''}" Score="${m.scoreBoutsB}" Statut="${statut(m.teamBId)}" Place="${e.placeB}" Cote="G"/>`,
          ];
      let cumA = 0;
      let cumB = 0;
      for (const b of [...m.bouts].sort((x, y) => x.boutOrder - y.boutOrder)) {
        if (b.status !== 'finished') continue;
        cumA += b.scoreA;
        cumB += b.scoreB;
        lines.push(
          ` <Assaut ID="${b.boutOrder}">`,
          `  <Tireur REF="${fencerRef.get(b.fencerAId) ?? ''}" Score="${cumA}" Cote="D"/>`,
          `  <Tireur REF="${fencerRef.get(b.fencerBId) ?? ''}" Score="${cumB}" Cote="G"/>`,
          ' </Assaut>'
        );
      }
      lines.push('</Match>');
      return lines;
    })
  );
  out.push('   </PhaseDeTableaux>', '  </Phases>');
  return out;
}

/**
 * Export detailed statistics as CSV
 */
export function exportDetailedStatsCSV(
  competition: Competition,
  pools: Pool[],
  poolRanking: PoolRanking[]
): string {
  const headers = [
    'Rang',
    'Nom',
    'Prénom',
    'Club',
    'V',
    'D',
    'TD',
    'TR',
    'Indice',
    'VMoy',
    'DMoy',
    'TDMoy',
    'TRMoy',
  ];

  let csv = `Compétition: ${competition.title}\n`;
  csv += `Date: ${formatDay(competition.date)}\n\n`;
  csv += headers.join(';') + '\n';

  poolRanking.forEach((ranking, index) => {
    const totalMatches = ranking.victories + ranking.defeats;

    const row = [
      index + 1,
      `"${ranking.fencer.lastName}"`,
      `"${ranking.fencer.firstName}"`,
      `"${ranking.fencer.club || ''}"`,
      ranking.victories || 0,
      ranking.defeats || 0,
      ranking.touchesScored || 0,
      ranking.touchesReceived || 0,
      ranking.index || 0,
      totalMatches > 0 ? ((ranking.victories / totalMatches) * 100).toFixed(1) : 0,
      totalMatches > 0 ? ((ranking.defeats / totalMatches) * 100).toFixed(1) : 0,
      totalMatches > 0 ? (ranking.touchesScored / totalMatches).toFixed(1) : 0,
      totalMatches > 0 ? (ranking.touchesReceived / totalMatches).toFixed(1) : 0,
    ];
    csv += row.join(';') + '\n';
  });

  return csv;
}

/**
 * Escape XML special characters
 */
function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function describeMatchEvent(entry: MatchEventEntry): string {
  switch (entry.eventType) {
    case 'touch':
      return `Zone ${entry.zone ?? '?'} — ${entry.points ?? 0} pt(s)`;
    case 'card': {
      const exclusion = entry.resultingExclusion ? ' (exclusion)' : '';
      return `Carton ${entry.cardType ?? ''} — ${entry.cardReason ?? ''}${exclusion}`;
    }
    case 'arena_exit':
      return `${entry.exitType === 'arena_exit_voluntary' ? 'Sortie volontaire' : "Sortie d'arène"} — +${entry.points ?? 0} pts adv.`;
    case 'score_change': {
      const pA = entry.previousScoreA?.value ?? '?';
      const pB = entry.previousScoreB?.value ?? '?';
      const nA = entry.newScoreA?.value ?? '?';
      const nB = entry.newScoreB?.value ?? '?';
      const by = entry.refereeName ?? entry.changedBy ?? '?';
      return `${pA}/${pB} → ${nA}/${nB} (${by})`;
    }
    default:
      return '';
  }
}

export function exportMatchTimelineJSON(
  entries: MatchEventEntry[],
  title: string,
  competitionName?: string
): string {
  return JSON.stringify(
    {
      title,
      competitionName: competitionName ?? null,
      exportedAt: new Date().toISOString(),
      eventCount: entries.length,
      events: entries,
    },
    null,
    2
  );
}
