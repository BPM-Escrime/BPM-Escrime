/**
 * Export XML des résultats : profils `ffe` et `fie` (docs/adr/0076, #1957).
 * Première étape : instantanés de l'écrivain d'avant les profils.
 * Cas de référence de #1957 : poules seules, poules et tableau avec exempts, exemptés du tour
 * de poules, tableau avec 3e place et places 5 à 8, carton noir et abandon, tableau direct,
 * équipes. Le profil `ffe` est figé octet pour octet (instantanés pris sur l'écrivain d'avant
 * les profils) ; le profil `fie` est validé contre le schéma FIE 3.3
 * (`docs/fie/competitionSchema-v20.xsd`, xmllint-wasm).
 */
import { describe, expect, it } from 'vitest';
import {
  Category,
  FencerStatus,
  Gender,
  MatchStatus,
  Weapon,
  type Competition,
  type Fencer,
  type Match,
  type Pool,
  type PoolRanking,
  type Referee,
  type Score,
} from '../types';
import {
  exportResultsXMLFFE,
  exportTeamResultsXMLFFE,
  type ExportFinalResult,
  type TableauMatchForXML,
  type TeamXmlMatch,
} from './multiFormatExport';
import type { XmlConsolationBracket } from './xmlTableauSuites';
import { autoFillAllPositions, planTableau } from '../domain/tableau/tableauCalculations';
import type { TeamRow } from '../domain/teams/team.types';
import { planTeamTableau } from '../domain/teams/teamTableau';
import {
  planTeamBracketMatches,
  teamClassificationTables,
} from '../domain/teams/teamClassification';

// ─── Données fictives ───────────────────────────────────────────────────────

const DAY = new Date('2026-03-15T00:00:00Z');

const baseCompetition = (overrides: Partial<Competition> = {}): Competition =>
  ({
    id: 'comp-ref',
    title: 'Épreuve de référence',
    shortTitle: 'Réf',
    date: DAY,
    weapon: Weapon.EPEE,
    gender: Gender.MALE,
    category: Category.SENIOR,
    color: '#3B82F6',
    organizer: 'Cercle d’escrime',
    location: 'Nantes',
    fencers: [],
    referees: [],
    phases: [],
    currentPhaseIndex: 0,
    isTeamEvent: false,
    status: 'in_progress',
    settings: { defaultPoolMaxScore: 5, defaultTableMaxScore: 15 },
    createdAt: DAY,
    updatedAt: DAY,
    ...overrides,
  }) as Competition;

const mkFencer = (i: number, overrides: Partial<Fencer> = {}): Fencer => ({
  id: `f${i}`,
  ref: i,
  lastName: `NOM${i}`,
  firstName: `Prénom${i}`,
  gender: Gender.MALE,
  nationality: 'FRA',
  region: 'PAYS DE LA LOIRE',
  club: `Club ${(i % 3) + 1}`,
  license: `0${100000 + i}`,
  birthDate: new Date('2000-05-1' + (i % 9) + 'T00:00:00Z'),
  handedness: i % 4 === 0 ? 'L' : 'R',
  status: FencerStatus.CHECKED_IN,
  createdAt: DAY,
  updatedAt: DAY,
  ...overrides,
});

const mkReferee = (i: number): Referee => ({
  id: `r${i}`,
  ref: i,
  lastName: `ARBITRE${i}`,
  firstName: `A${i}`,
  gender: Gender.FEMALE,
  nationality: 'FRA',
  region: 'BRETAGNE',
  club: 'Club arbitres',
  license: `R${i}`,
  category: 'Régional',
  status: 'available',
  createdAt: DAY,
  updatedAt: DAY,
});

const score = (value: number, flags: Partial<Score> = {}): Score => ({
  value,
  isVictory: false,
  isAbstention: false,
  isExclusion: false,
  isForfait: false,
  ...flags,
});

/** Poule jouée : le plus petit numéro gagne 5-2 ; `special` : matchs du tireur perdus par motif */
function playedPool(
  number: number,
  fencers: Fencer[],
  referee: Referee,
  special?: { fencerId: string; flag: 'isForfait' | 'isAbstention' | 'isExclusion' }
): Pool {
  const matches: Match[] = [];
  let n = 1;
  for (let a = 0; a < fencers.length; a++) {
    for (let b = a + 1; b < fencers.length; b++) {
      const A = fencers[a];
      const B = fencers[b];
      const loserIsB = special?.fencerId !== A.id;
      const spec = special && (special.fencerId === A.id || special.fencerId === B.id);
      const loserScore = score(spec ? 0 : 2, spec ? { [special.flag]: true } : {});
      const winnerScore = score(5, { isVictory: true });
      matches.push({
        id: `p${number}-m${n}`,
        number: n++,
        fencerA: A,
        fencerB: B,
        scoreA: loserIsB ? winnerScore : loserScore,
        scoreB: loserIsB ? loserScore : winnerScore,
        maxScore: 5,
        status: MatchStatus.FINISHED,
        referee,
        startTime: new Date(`2026-03-15T09:${10 + n}:00`),
        createdAt: DAY,
        updatedAt: DAY,
      } as Match);
    }
  }
  const ranking: PoolRanking[] = fencers.map((f, i) => ({
    fencer: f,
    rank: i + 1,
    victories: fencers.length - 1 - i,
    defeats: i,
    matchesPlayed: fencers.length - 1,
    touchesScored: 10 - i,
    touchesReceived: 4 + i,
    index: 6 - 2 * i,
    ratio: 0.5,
  }));
  return {
    id: `pool-${number}`,
    number,
    phaseId: 'ph-pools',
    fencers,
    matches,
    referees: [referee],
    isComplete: true,
    hasError: false,
    ranking,
    strip: number,
    createdAt: DAY,
    updatedAt: DAY,
  } as Pool;
}

/** Classement général des poules : premiers de poule, puis deuxièmes… */
function overallRanking(pools: Pool[]): PoolRanking[] {
  const rows = pools.flatMap(p => p.ranking);
  const sorted = [...rows].sort((x, y) => x.rank - y.rank || y.index - x.index);
  return sorted.map((r, i) => ({ ...r, rank: i + 1 }));
}

/** Tableau joué (le mieux classé gagne), heures, pistes et arbitres sur les matchs */
function playedTableau(
  ranking: PoolRanking[],
  opts: { allPlaces?: boolean; thirdPlace?: boolean; referee: Referee }
): { matches: TableauMatchForXML[]; brackets: XmlConsolationBracket<TableauMatchForXML>[] } {
  const { size, matches } = planTableau(ranking, {
    playAllPositions: opts.allPlaces ?? false,
    thirdPlaceMatch: opts.thirdPlace ?? false,
  });
  let seed = 11;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const { updatedMatches, updatedBrackets } = autoFillAllPositions(
    matches,
    [],
    15,
    size,
    ranking,
    { random },
    opts.allPlaces ? undefined : 0
  );
  let k = 0;
  const decorate = <M extends TableauMatchForXML>(m: M): M => {
    k++;
    return {
      ...m,
      arena: (k % 4) + 1,
      referee: opts.referee,
      maxScore: 15,
      startTime: `2026-03-15T${String(13 + (k % 5)).padStart(2, '0')}:${String((k * 7) % 60).padStart(2, '0')}:00`,
    };
  };
  return {
    matches: (updatedMatches as TableauMatchForXML[]).map(decorate),
    brackets: opts.allPlaces
      ? (updatedBrackets as unknown as XmlConsolationBracket<TableauMatchForXML>[]).map(b => ({
          ...b,
          matches: b.matches.map(decorate),
        }))
      : [],
  };
}

const finalFrom = (ranking: PoolRanking[]): ExportFinalResult[] =>
  ranking.map(r => ({ rank: r.rank, fencer: r.fencer }));

// ─── Cas de référence ───────────────────────────────────────────────────────

interface IndividualCase {
  competition: Competition;
  poolRanking: PoolRanking[];
  finalResults: ExportFinalResult[];
  pools?: Pool[];
  tableauMatches?: TableauMatchForXML[];
  fencers?: Fencer[];
  referees?: Referee[];
  brackets?: XmlConsolationBracket<TableauMatchForXML>[];
}

const individualXml = (c: IndividualCase) =>
  exportResultsXMLFFE(
    c.competition,
    c.poolRanking,
    c.finalResults,
    c.pools,
    c.tableauMatches,
    c.fencers,
    c.referees,
    c.brackets
  );

/** Poules seules : deux poules de 4, forfait déclaré à l'appel (DNS) dans la seconde */
function poolsOnly(): IndividualCase {
  const fencers = Array.from({ length: 8 }, (_, i) =>
    mkFencer(i + 1, i === 7 ? { status: FencerStatus.FORFAIT, exclusionReason: 'dns' } : {})
  );
  const refs = [mkReferee(1), mkReferee(2)];
  const pools = [
    playedPool(1, fencers.slice(0, 4), refs[0]),
    playedPool(2, fencers.slice(4), refs[1], { fencerId: 'f8', flag: 'isForfait' }),
  ];
  const poolRanking = overallRanking(pools);
  return {
    competition: baseCompetition({
      settings: {
        defaultPoolMaxScore: 5,
        federal: { id: '94131', season: '2025 - 2026', domain: 'R' },
      } as Competition['settings'],
    }),
    poolRanking,
    finalResults: [],
    pools,
    fencers,
    referees: refs,
  };
}

/** Poules puis tableau de 8 avec deux exempts (6 qualifiés) */
function poolsAndTableauWithByes(): IndividualCase {
  const fencers = Array.from({ length: 6 }, (_, i) => mkFencer(i + 1));
  const refs = [mkReferee(1), mkReferee(2)];
  const pools = [
    playedPool(1, fencers.slice(0, 3), refs[0]),
    playedPool(2, fencers.slice(3), refs[1]),
  ];
  const poolRanking = overallRanking(pools);
  const { matches } = playedTableau(poolRanking, { referee: refs[1] });
  return {
    competition: baseCompetition({ weapon: Weapon.FOIL, gender: Gender.FEMALE }),
    poolRanking,
    finalResults: finalFrom(poolRanking),
    pools,
    tableauMatches: matches,
    fencers,
    referees: refs,
  };
}

/** Tableau de 8, petite finale et places 5 à 8 (toutes les places) */
function tableauAllPlaces(): IndividualCase {
  const fencers = Array.from({ length: 8 }, (_, i) => mkFencer(i + 1));
  const refs = [mkReferee(1)];
  const pools = [
    playedPool(1, fencers.slice(0, 4), refs[0]),
    playedPool(2, fencers.slice(4), refs[0]),
  ];
  const poolRanking = overallRanking(pools);
  const { matches, brackets } = playedTableau(poolRanking, {
    allPlaces: true,
    thirdPlace: true,
    referee: refs[0],
  });
  return {
    competition: baseCompetition({ weapon: Weapon.SABRE }),
    poolRanking,
    finalResults: finalFrom(poolRanking),
    pools,
    tableauMatches: matches,
    fencers,
    referees: refs,
    brackets,
  };
}

/**
 * Carton noir (rang vide, #1418), abandon en tableau (MED), forfait en poule après un match
 * commencé (DNF)
 */
function blackCardAndAbandon(): IndividualCase {
  const fencers = Array.from({ length: 8 }, (_, i) =>
    mkFencer(
      i + 1,
      i === 2
        ? { status: FencerStatus.EXCLUDED, exclusionReason: 'black_card' }
        : i === 6
          ? { status: FencerStatus.FORFAIT }
          : {}
    )
  );
  const refs = [mkReferee(1), mkReferee(2)];
  const pools = [
    playedPool(1, fencers.slice(0, 4), refs[0]),
    playedPool(2, fencers.slice(4), refs[1], { fencerId: 'f7', flag: 'isForfait' }),
  ];
  const poolRanking = overallRanking(pools);
  const qualified = poolRanking.filter(r => r.fencer.id !== 'f3' && r.fencer.id !== 'f7');
  const { matches } = playedTableau(
    qualified.map((r, i) => ({ ...r, rank: i + 1 })),
    { referee: refs[1] }
  );
  // Abandon du perdant du premier match de tableau joué (pas un exempt)
  const abandon = matches.find(m => m.fencerA?.id && m.fencerB?.id);
  if (!abandon?.fencerA?.id || !abandon.fencerB?.id) throw new Error('aucun match de tableau joué');
  const loserId =
    (abandon.scoreA ?? 0) < (abandon.scoreB ?? 0) ? abandon.fencerA.id : abandon.fencerB.id;
  abandon.specialStatus = { fencerId: loserId, status: 'abandon' };
  const live = fencers.map(f => (f.id === loserId ? { ...f, status: FencerStatus.ABANDONED } : f));
  return {
    competition: baseCompetition(),
    poolRanking,
    finalResults: finalFrom(poolRanking),
    pools,
    tableauMatches: matches,
    fencers: live,
    referees: refs,
  };
}

/** Formule sans poules : tableau direct de 5 tireurs */
function directTableau(): IndividualCase {
  const fencers = Array.from({ length: 5 }, (_, i) => mkFencer(i + 1));
  const ranking: PoolRanking[] = fencers.map((f, i) => ({
    fencer: f,
    rank: i + 1,
    victories: 0,
    defeats: 0,
    matchesPlayed: 0,
    touchesScored: 0,
    touchesReceived: 0,
    index: 0,
    ratio: 0,
  }));
  const referee = mkReferee(1);
  const { matches } = playedTableau(ranking, { referee });
  return {
    competition: baseCompetition({ weapon: Weapon.SABRE, gender: Gender.MIXED }),
    poolRanking: ranking,
    finalResults: finalFrom(ranking),
    tableauMatches: matches,
    fencers,
    referees: [referee],
  };
}

/** Exemptés du tour de poules (entrées directes du tableau, ADR-0036) : f7 et f8 */
function roundExempts(): IndividualCase {
  const fencers = Array.from({ length: 8 }, (_, i) => mkFencer(i + 1));
  const refs = [mkReferee(1), mkReferee(2)];
  const pools = [
    playedPool(1, fencers.slice(0, 3), refs[0]),
    playedPool(2, fencers.slice(3, 6), refs[1]),
  ];
  const poolRanking = overallRanking(pools);
  const exempts: PoolRanking[] = fencers.slice(6).map(f => ({ ...poolRanking[0], fencer: f }));
  const seeding = [...exempts, ...poolRanking].map((r, i) => ({ ...r, rank: i + 1 }));
  const { matches } = playedTableau(seeding, { referee: refs[1] });
  return {
    competition: baseCompetition(),
    poolRanking,
    finalResults: finalFrom(seeding),
    pools,
    tableauMatches: matches,
    fencers,
    referees: refs,
  };
}

const INDIVIDUAL_CASES: Array<[string, () => IndividualCase]> = [
  ['exemptés du tour de poules', roundExempts],
  ['poules seules', poolsOnly],
  ['poules et tableau avec exempts', poolsAndTableauWithByes],
  ['tableau avec 3e place et places 5 à 8', tableauAllPlaces],
  ['carton noir et abandon', blackCardAndAbandon],
  ['tableau direct', directTableau],
];

/** Épreuve par équipes : 6 équipes, toutes les places, relais joués */
function teamXml(): string {
  const teams: TeamRow[] = Array.from({ length: 6 }, (_, i) => ({
    id: `T${i + 1}`,
    name: `Equipe ${i + 1}`,
    club: `Club ${i + 1}`,
    fencers: [1, 2, 3].map(k => ({
      fencerId: `T${i + 1}-${k}`,
      fencerLastName: 'N',
      fencerFirstName: 'P',
      teamOrder: k,
      isReserve: false,
    })),
  }));
  const tableau = planTeamTableau(teams);
  const seeds = teams.map(t => t.id);
  const rows: Array<TeamXmlMatch & { table: string }> = [];
  const byTable = () => {
    const map = new Map<string, Array<TeamXmlMatch & { table: string }>>();
    for (const r of rows) map.set(r.table, [...(map.get(r.table) ?? []), r]);
    return map;
  };
  const seedOf = (id: string) => Number(id.slice(1));
  for (let guard = 0; guard < 100; guard++) {
    const plans = planTeamBracketMatches('E', tableau, seeds, byTable(), teams, 3, Weapon.SABRE, {
      allPlaces: true,
    });
    for (const p of plans) {
      const aWins = seedOf(p.teamAId) < seedOf(p.teamBId);
      rows.push({
        id: p.matchId,
        table: p.table ?? 'E',
        round: p.round,
        position: p.position,
        teamAId: p.teamAId,
        teamBId: p.teamBId,
        status: 'finished',
        winnerId: aWins ? p.teamAId : p.teamBId,
        scoreBoutsA: aWins ? 45 : 40,
        scoreBoutsB: aWins ? 40 : 45,
        arena: 1,
        bouts: (p.relays ?? []).map(r => ({
          boutOrder: r.order,
          fencerAId: r.fencerAId,
          fencerBId: r.fencerBId,
          scoreA: aWins ? 5 : 4,
          scoreB: aWins ? 4 : 5,
          status: 'finished',
        })),
      });
    }
    if (plans.length === 0) break;
  }
  const matches = byTable();
  const tables = teamClassificationTables('E', tableau, seeds, matches);
  let ref = 100;
  const results = teams.map((t, i) => ({
    id: t.id,
    rank: i + 1,
    name: t.name,
    club: t.club,
    fencers: t.fencers.map(f => mkFencer(ref++, { id: f.fencerId })),
  }));
  return exportTeamResultsXMLFFE(
    baseCompetition({ id: 'E', isTeamEvent: true, weapon: Weapon.SABRE, category: Category.U17 }),
    results,
    [mkReferee(1)],
    {
      placement: teams.map(t => t.id),
      seeds,
      matches: matches.get('E') ?? [],
      classificationTables: tables.map(t => ({ ...t, matches: matches.get(t.id) ?? [] })),
    }
  );
}

// ─── Profil ffe : sortie figée ──────────────────────────────────────────────

describe('XML, profil ffe : sortie inchangée (ADR-0076)', () => {
  for (const [name, build] of INDIVIDUAL_CASES) {
    it(`${name} : instantané`, () => {
      const c = build();
      const xml = individualXml(c);
      expect(xml).toMatchSnapshot();
    });
  }

  it('équipes : instantané', () => {
    const xml = teamXml();
    expect(xml).toMatchSnapshot();
  });
});
