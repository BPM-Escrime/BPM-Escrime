/**
 * Export XML des résultats : profils `ffe` et `fie` (docs/adr/0076, #1957).
 * Cas de référence de #1957 : poules seules, poules et tableau avec exempts, exemptés du tour
 * de poules, tableau avec 3e place et places 5 à 8, carton noir et abandon, tableau direct,
 * équipes. Le profil `ffe` est figé octet pour octet (instantanés pris sur l'écrivain d'avant
 * les profils) ; le profil `fie` est validé contre le schéma FIE 3.3
 * (`docs/fie/competitionSchema-v20.xsd`, xmllint-wasm).
 */
import { describe, expect, it } from 'vitest';
import { fieXsdErrors as xsdErrors } from './__tests__/fieXsd';
import {
  Category,
  FencerStatus,
  Gender,
  MatchStatus,
  Weapon,
  type AdvancementRule,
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
  type XmlProfile,
} from './multiFormatExport';
import type { XmlConsolationBracket } from './xmlTableauSuites';
import { formulaOf, tableauQualificationOf } from '../domain/formula/formulaV2';
import { closingRanking, roundRanking } from '../domain/pools/roundSeeding';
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
  /** Tours de poules clos avant `pools` (#1957) */
  previousPoolRounds?: Pool[][];
}

const individualXml = (c: IndividualCase, profile?: XmlProfile) =>
  exportResultsXMLFFE(
    c.competition,
    c.poolRanking,
    c.finalResults,
    c.pools,
    c.tableauMatches,
    c.fencers,
    c.referees,
    c.brackets,
    profile || c.previousPoolRounds
      ? {
          ...(profile ? { profile } : {}),
          ...(c.previousPoolRounds ? { previousPoolRounds: c.previousPoolRounds } : {}),
        }
      : undefined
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

/** Même épreuve, règle de qualification du tour de poules enregistrée dans la formule */
function withQualification(c: IndividualCase, rule: AdvancementRule): IndividualCase {
  const f = formulaOf(c.competition);
  const formula = {
    ...f,
    phases: f.phases.map(p => (p.kind === 'pool' ? { ...p, qualification: rule } : p)),
  };
  const competition = {
    ...c.competition,
    settings: { ...c.competition.settings, formula },
  } as Competition;
  // `all` : aucune coupe, lu comme « pas de règle » (formulaV2, tableauQualificationOf)
  expect(tableauQualificationOf(formulaOf(competition))).toEqual(
    rule.mode === 'all' ? undefined : rule
  );
  return { ...c, competition };
}

/**
 * Deux tours de poules puis tableau (#1957) : tour 1, deux poules de 4, 6 qualifiés au classement
 * général (règle de la formule) ; tour 2, deux poules de 3 ; tableau de 8 des 6 survivants
 */
function twoPoolRounds(): IndividualCase {
  const fencers = Array.from({ length: 8 }, (_, i) => mkFencer(i + 1));
  const refs = [mkReferee(1), mkReferee(2)];
  const round1 = [
    playedPool(1, fencers.slice(0, 4), refs[0]),
    playedPool(2, fencers.slice(4), refs[1]),
  ];
  const ranking1 = overallRanking(round1);
  const qualified = ranking1.slice(0, 6).map(r => r.fencer);
  const round2 = [
    playedPool(1, [qualified[0], qualified[3], qualified[4]], refs[1]),
    playedPool(2, [qualified[1], qualified[2], qualified[5]], refs[0]),
  ];
  const ranking2 = overallRanking(round2);
  // Classement général : tour 2, puis éliminés du tour 1 derrière
  const poolRanking = [
    ...ranking2,
    ...ranking1.slice(6).map((r, i) => ({ ...r, rank: ranking2.length + i + 1 })),
  ];
  const { matches } = playedTableau(ranking2, { referee: refs[0] });
  const base = baseCompetition();
  const f = formulaOf(base);
  const pool = f.phases.find(p => p.kind === 'pool')!;
  const formula = {
    ...f,
    phases: [
      { ...pool, id: 'tour-1', qualification: { mode: 'fixed_count', count: 6 } },
      { ...pool, id: 'tour-2' },
      ...f.phases.filter(p => p.kind !== 'pool'),
    ],
  };
  return {
    competition: { ...base, settings: { ...base.settings, formula } } as Competition,
    poolRanking,
    finalResults: finalFrom(poolRanking),
    pools: round2,
    previousPoolRounds: [round1],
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
  ['deux tours de poules et tableau', twoPoolRounds],
];

/** Épreuve par équipes : 6 équipes, toutes les places, relais joués */
function teamXml(profile?: XmlProfile): string {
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
    },
    profile ? { profile } : undefined
  );
}

// ─── Profil ffe : sortie figée ──────────────────────────────────────────────

describe('XML, profil ffe : sortie inchangée (ADR-0076)', () => {
  for (const [name, build] of INDIVIDUAL_CASES) {
    it(`${name} : instantané`, () => {
      const c = build();
      const xml = individualXml(c);
      expect(xml).toMatchSnapshot();
      expect(individualXml(c, 'ffe')).toBe(xml);
    });
  }

  it('équipes : instantané', () => {
    const xml = teamXml();
    expect(xml).toMatchSnapshot();
    expect(teamXml('ffe')).toBe(xml);
  });
});

// ─── Profil fie : valide contre le schéma FIE 3.3 ───────────────────────────

describe('XML, profil fie : valide contre le XSD FIE 3.3 (ADR-0076)', () => {
  for (const [name, build] of INDIVIDUAL_CASES) {
    it(`${name} : aucune erreur de schéma`, async () => {
      expect(await xsdErrors(individualXml(build(), 'fie'))).toEqual([]);
    });
  }

  it('équipes : aucune erreur de schéma', async () => {
    expect(await xsdErrors(teamXml('fie'))).toEqual([]);
  });

  it('le validateur rejette l’export ffe (preuve que le test valide vraiment)', async () => {
    const errors = await xsdErrors(individualXml(poolsAndTableauWithByes()));
    expect(errors.length).toBeGreaterThan(0);
  });
});

describe('XML, profil fie : règles de l’ADR-0076', () => {
  it('racine : Version, Domaine fédéral, sinon C ; ni attribut BellePoule ni <Equipes/>', () => {
    const fed = individualXml(poolsOnly(), 'fie');
    expect(fed).toMatch(/<CompetitionIndividuelle Version="3.3" ID="94131"[^>]* Domaine="R"/);
    const club = individualXml(poolsAndTableauWithByes(), 'fie');
    expect(club).toMatch(/<CompetitionIndividuelle [^>]*Domaine="C"/);
    for (const attr of ['Couleur=', 'Niveau=', 'ScoreAleatoire=', 'PhaseEnCours=', 'ScoreMax=']) {
      expect(club).not.toContain(attr);
    }
    expect(club).not.toContain('<Equipes/>');
    expect(club).not.toContain('<Pointage/>');
    expect(club).not.toContain('<ClassementGeneral');
  });

  it('arme hors FIE (Sabre Laser) : X', () => {
    const c = poolsOnly();
    const xml = individualXml(
      { ...c, competition: { ...c.competition, weapon: Weapon.LASER } },
      'fie'
    );
    expect(xml).toMatch(/<CompetitionIndividuelle [^>]*Arme="X"/);
  });

  it('issues : DNS (motif dns), DNF (forfait après un match), MED (abandon), EXC (carton noir)', () => {
    const dns = individualXml(poolsOnly(), 'fie');
    expect(dns).toMatch(/<Tireur ID="8"[^>]* Statut="DNS"\/>/);
    expect(dns).toMatch(/<Tireur REF="8" Score="0" Statut="DNS"\/>/);
    const c = blackCardAndAbandon();
    const xml = individualXml(c, 'fie');
    expect(xml).toMatch(/<Tireur ID="7"[^>]* Statut="DNF"\/>/);
    expect(xml).toMatch(/<Tireur REF="7" Score="0" Statut="DNF"\/>/);
    expect(xml).toMatch(/<Tireur ID="3"[^>]* Statut="EXC"\/>/);
    const loserRef = c.fencers!.find(f => f.status === FencerStatus.ABANDONED)!.ref;
    expect(xml).toMatch(new RegExp(`<Tireur REF="${loserRef}" Score="\\d+" Statut="MED"/>`));
    expect(xml).not.toMatch(/Statut="[AFE]"/);
  });

  it('carton noir : Classement et RangFinal omis, jamais vides', () => {
    const xml = individualXml(blackCardAndAbandon(), 'fie');
    expect(xml).not.toMatch(/(Classement|RangFinal|RangInitial|RangPoule)=""/);
    expect(xml).toMatch(/<Tireur ID="3" [^>]*\/>/);
    expect(xml).not.toMatch(/<Tireur ID="3" [^>]*Classement=/);
  });

  it('<Match> : Arbitre avant Tireur', () => {
    const xml = individualXml(poolsAndTableauWithByes(), 'fie');
    const match = xml.match(/<Match ID="1"[^>]*>\s*<Arbitre REF="\d+" Role="P"\/>\s*<Tireur /);
    expect(match).not.toBeNull();
    // Dans aucun match, un arbitre ne suit un tireur
    for (const m of xml.match(/<Match [\s\S]*?<\/Match>/g) ?? []) {
      expect(m).not.toMatch(/<Tireur [^>]*\/>\s*<Arbitre /);
    }
  });

  it('NbQualifiesParPoule / NbQualifiesParIndice : formule sans suite 0 et 0 ; sans règle, tous à l’indice', () => {
    // Formule sans tableau après le tour de poules : dernier tour
    const c = poolsOnly();
    const f = formulaOf(c.competition);
    const last = {
      ...c,
      competition: {
        ...c.competition,
        settings: {
          ...c.competition.settings,
          formula: { ...f, phases: f.phases.filter(p => p.kind === 'pool') },
        },
      } as Competition,
    };
    expect(tableauQualificationOf(formulaOf(last.competition))).toBeUndefined();
    expect(individualXml(last, 'fie')).toContain(
      'NbDePoules="2" NbQualifiesParPoule="0" NbQualifiesParIndice="0">'
    );
    expect(individualXml(poolsAndTableauWithByes(), 'fie')).toContain(
      'NbDePoules="2" NbQualifiesParPoule="0" NbQualifiesParIndice="6" PhaseSuivanteDesQualifies="2">'
    );
  });

  it('NbQualifiesParPoule / NbQualifiesParIndice : tableau pas encore tiré, par poule d’après la règle', () => {
    const tour = (c: IndividualCase) =>
      individualXml(c, 'fie').match(/NbQualifiesParPoule="(\d+)" NbQualifiesParIndice="(\d+)"/)!;
    const winner = tour(withQualification(poolsOnly(), { mode: 'pool_winner' }));
    expect([winner[1], winner[2]]).toEqual(['1', '0']);
    const heads = tour(withQualification(poolsOnly(), { mode: 'pool_heads', count: 4 }));
    expect([heads[1], heads[2]]).toEqual(['2', '0']);
  });

  it('NbQualifiesParPoule / NbQualifiesParIndice : d’après la règle de la formule', () => {
    const tour = (c: IndividualCase) =>
      individualXml(c, 'fie').match(/NbQualifiesParPoule="(\d+)" NbQualifiesParIndice="(\d+)"/)!;
    // Deux poules de 3, 6 qualifiés réels
    const heads = tour(
      withQualification(poolsAndTableauWithByes(), { mode: 'pool_heads', count: 4 })
    );
    expect([heads[1], heads[2]]).toEqual(['2', '2']);
    const winner = tour(withQualification(poolsAndTableauWithByes(), { mode: 'pool_winner' }));
    expect([winner[1], winner[2]]).toEqual(['1', '0']);
    const pct = tour(
      withQualification(poolsAndTableauWithByes(), { mode: 'percentage', percentage: 100 })
    );
    expect([pct[1], pct[2]]).toEqual(['0', '6']);
    const all = tour(withQualification(poolsAndTableauWithByes(), { mode: 'all' }));
    expect([all[1], all[2]]).toEqual(['0', '6']);
  });

  it('exemptés du tour : hors des qualifiés, X dans la liste du tour, listés au tableau', async () => {
    const c = withQualification(roundExempts(), { mode: 'pool_heads', count: 4 });
    const xml = individualXml(c, 'fie');
    expect(await xsdErrors(xml)).toEqual([]);
    // 6 qualifiés des poules, les 2 exemptés non comptés
    expect(xml).toContain('NbQualifiesParPoule="2" NbQualifiesParIndice="2"');
    const tour = xml.slice(xml.indexOf('<TourDePoules'), xml.indexOf('<Poule '));
    expect(tour).toMatch(/<Tireur REF="7" RangInitial="7" Statut="X"\/>/);
    expect(tour).toMatch(/<Tireur REF="8" RangInitial="8" Statut="X"\/>/);
    expect(xml).toMatch(/<Tireurs>[\s\S]*<Tireur ID="7" [\s\S]*<\/Tireurs>/);
    const tableau = xml.slice(xml.indexOf('<PhaseDeTableaux'), xml.indexOf('<SuiteDeTableaux'));
    expect(tableau).toMatch(/<Tireur REF="7" RangFinal="1"\/>/);
  });

  it('listes des phases : Q, N et X seulement', () => {
    for (const [, build] of INDIVIDUAL_CASES) {
      const xml = individualXml(build(), 'fie');
      const start = xml.indexOf('<TourDePoules');
      if (start < 0) continue;
      const tour = xml.slice(start, xml.indexOf('<Poule ', start));
      for (const [, code] of tour.matchAll(/Statut="([^"]*)"/g)) {
        expect(['Q', 'N', 'X']).toContain(code);
      }
    }
    // Sortis (exclu, forfait, abandon) : non qualifiés
    const xml = individualXml(blackCardAndAbandon(), 'fie');
    const tour = xml.slice(xml.indexOf('<TourDePoules'), xml.indexOf('<Poule '));
    expect(tour).toMatch(/<Tireur REF="3" [^>]*Statut="N"\/>/);
    expect(tour).toMatch(/<Tireur REF="7" [^>]*Statut="N"\/>/);
  });

  it('listes des phases : Q et N du profil ffe gardés, sortis en N', () => {
    const statuts = (xml: string) => {
      const start = xml.indexOf('<TourDePoules');
      const tour = xml.slice(start, xml.indexOf('<Poule ', start));
      return [
        ...tour.matchAll(/<Tireur REF="(\d+)" RangInitial="\d+"[^>]*?(?: Statut="(\w+)")?\/>/g),
      ]
        .filter(m => m[2] !== 'X')
        .map(m => `${m[1]}:${m[2] ?? ''}`);
    };
    let compared = 0;
    for (const [, build] of INDIVIDUAL_CASES) {
      const c = build();
      if (!c.pools?.length) continue;
      const ffe = statuts(individualXml(c)).map(v =>
        v.endsWith(':') || v.endsWith(':Q') ? v : v.replace(/:\w+$/, ':N')
      );
      expect(statuts(individualXml(c, 'fie'))).toEqual(ffe);
      compared += ffe.length;
    }
    expect(compared).toBeGreaterThan(0);
    // Qualifié au tableau puis sorti (abandon au tableau) : Q dans la liste du tour, comme en ffe
    const c = blackCardAndAbandon();
    const loserRef = c.fencers!.find(f => f.status === FencerStatus.ABANDONED)!.ref;
    expect(statuts(individualXml(c, 'fie'))).toContain(`${loserRef}:Q`);
  });

  it('abandon au tableau, <Tireurs> : MED en fie (liste courante), Q en ffe (instantané)', () => {
    const c = blackCardAndAbandon();
    const loserRef = c.fencers!.find(f => f.status === FencerStatus.ABANDONED)!.ref;
    expect(individualXml(c, 'fie')).toMatch(
      new RegExp(`<Tireur ID="${loserRef}"[^>]* Statut="MED"/>`)
    );
    // Profil ffe : instantané du classement des poules, inchangé (ADR-0076, ajout du 2026-12-14)
    expect(individualXml(c)).toMatch(new RegExp(`<Tireur ID="${loserRef}"[^>]* Statut="Q"`));
  });

  it('tireur classé normalement : pas de statut dans <Tireurs>', () => {
    for (const [, build] of [...INDIVIDUAL_CASES]) {
      const c = build();
      const xml = individualXml(c, 'fie');
      const list = xml.slice(xml.indexOf('<Tireurs>'), xml.indexOf('</Tireurs>'));
      for (const line of list.split('\n').filter(l => l.includes('<Tireur '))) {
        const ref = Number(/ID="(\d+)"/.exec(line)![1]);
        const fencer = (c.fencers ?? []).find(f => f.ref === ref);
        const out =
          fencer &&
          [FencerStatus.ABANDONED, FencerStatus.FORFAIT, FencerStatus.EXCLUDED].includes(
            fencer.status
          );
        if (!out) expect(line).not.toContain('Statut=');
      }
    }
  });

  it('exclusion, issue d’un match : EXC en poule et au tableau', async () => {
    const pools = poolsOnly();
    const fencers = (pools.fencers ?? []).map(f =>
      f.id === 'f8'
        ? { ...f, status: FencerStatus.EXCLUDED, exclusionReason: 'black_card' as const }
        : f
    );
    const pool2 = playedPool(2, fencers.slice(4), mkReferee(2), {
      fencerId: 'f8',
      flag: 'isExclusion',
    });
    const inPool = individualXml({ ...pools, fencers, pools: [pools.pools![0], pool2] }, 'fie');
    expect(inPool).toMatch(/<Tireur REF="8" Score="0" Statut="EXC"\/>/);

    const c = poolsAndTableauWithByes();
    const played = c.tableauMatches!.find(m => m.fencerA?.id && m.fencerB?.id)!;
    const loser = (played.scoreA ?? 0) < (played.scoreB ?? 0) ? played.fencerA! : played.fencerB!;
    played.specialStatus = { fencerId: loser.id!, status: 'exclusion' };
    const live = (c.fencers ?? []).map(f =>
      f.id === loser.id ? { ...f, status: FencerStatus.EXCLUDED } : f
    );
    const xml = individualXml({ ...c, fencers: live }, 'fie');
    expect(xml).toMatch(new RegExp(`<Tireur REF="${loser.ref}" Score="\\d+" Statut="EXC"/>`));
    expect(await xsdErrors(xml)).toEqual([]);
  });

  it('abandon avec motif dns (avant tout match commencé) : DNS', () => {
    const c = poolsOnly();
    const fencers = (c.fencers ?? []).map(f =>
      f.id === 'f8' ? { ...f, status: FencerStatus.ABANDONED, exclusionReason: 'dns' as const } : f
    );
    const xml = individualXml({ ...c, fencers }, 'fie');
    expect(xml).toMatch(/<Tireur ID="8"[^>]* Statut="DNS"\/>/);
  });

  it('mêmes calculs que le profil ffe, équipes : suites, rencontres, horaires', () => {
    const tags = (xml: string) => [
      ...xml.matchAll(/<(?:SuiteDeTableaux|Tableau) [^>]*>|<Match ID="[^"]*"[^>]*>/g),
    ];
    const ffe = tags(teamXml()).map(m => m[0]);
    expect(ffe.length).toBeGreaterThan(0);
    expect(tags(teamXml('fie')).map(m => m[0])).toEqual(ffe);
  });

  it('mêmes calculs que le profil ffe : classements, poules, scores, horaires, rôles, suites', () => {
    const pairs = (xml: string, re: RegExp) =>
      [...xml.matchAll(re)].map(m => m.slice(1).join('|')).filter(v => !v.endsWith('|'));
    const seen = [0, 0, 0, 0, 0, 0];
    for (const [, build] of INDIVIDUAL_CASES) {
      const c = build();
      const ffe = individualXml(c);
      const fie = individualXml(c, 'fie');
      [
        /<Tireur ID="(\d+)"[^>]* Classement="(\d*)"/g,
        /<Tireur REF="(\d+)" NoDansLaPoule="\d+"[^>]* TD="(\d+)" TR="(\d+)" RangPoule="(\d*)"/g,
        /<Tireur REF="(\d+)" Score="(\d+)"/g,
        // Horaires des matchs
        /<Match ID="(\d+)"[^>]*? Date="([^"]*)" Heure="([^"]*)"/g,
        // Rôles des arbitres
        /<Arbitre REF="(\d+)" Role="([^"]*)"/g,
        // Suites de tableaux : identifiants, titres, tailles, destinations des éliminés
        /(<(?:SuiteDeTableaux|Tableau) [^>]*>)/g,
      ].forEach((re, k) => {
        seen[k] += pairs(ffe, re).length;
        // Exemptés du tour de poules : listés par le seul profil fie (ADR-0076, amendée le 2026-12-14)
        const known = new Set(pairs(ffe, re).map(v => v.split('|')[0]));
        expect(pairs(fie, re).filter(v => known.has(v.split('|')[0]))).toEqual(pairs(ffe, re));
      });
    }
    // Chaque motif a bien comparé des valeurs
    for (const n of seen) expect(n).toBeGreaterThan(0);
  });

  it('exempt de tableau : deux <Tireur>, celui de l’exempt vide', () => {
    const xml = individualXml(poolsAndTableauWithByes(), 'fie');
    expect(xml).toMatch(/<Tireur REF="\d+" Score="0" Statut="Q"\/>\s*<Tireur\/>/);
  });

  it('équipes : ni Place ni Cote sur <Equipe>, ni TailleMinimaleEquipe', () => {
    const xml = teamXml('fie');
    expect(xml).not.toMatch(/<Equipe [^>]*(Place|Cote)=/);
    expect(xml).not.toContain('TailleMinimaleEquipe');
    expect(xml).toMatch(/<CompetitionParEquipes Version="3.3"/);
  });
});

// ─── Tous les tours de poules (#1957) ───────────────────────────────────────

describe('XML : un TourDePoules par tour de poules (#1957)', () => {
  const tours = (xml: string) => xml.split('<TourDePoules').slice(1);
  /** Statut d'un tireur dans la liste du tour (avant la première poule) */
  const statusIn = (tour: string, ref: number) =>
    tour.split('<Poule ')[0].match(new RegExp(`<Tireur REF="${ref}"[^>]*Statut="(\\w+)"`))?.[1];

  it('profil ffe : tours numérotés, tableau et classement général à la suite', () => {
    const xml = individualXml(twoPoolRounds());
    const [t1, t2] = tours(xml);
    expect(tours(xml)).toHaveLength(2);
    expect(t1).toMatch(/^ PhaseID="2" ID="Tour n° 1" ScoreMax="5" NbDePoules="2">/);
    expect(t2).toMatch(/^ PhaseID="3" ID="Tour n° 2" ScoreMax="5" NbDePoules="2">/);
    expect(xml).toContain('<Phases PhaseEnCours="5">');
    expect(xml).toContain('<PhaseDeTableaux PhaseID="4"');
    expect(xml).toContain('<ClassementGeneral PhaseID="5"/>');
  });

  it('tour clos : qualifiés au tour suivant en Q, les autres en N ; rang de clôture du tour', () => {
    const c = twoPoolRounds();
    const ranking1 = overallRanking(c.previousPoolRounds![0]);
    for (const profile of ['ffe', 'fie'] as const) {
      const [t1] = tours(individualXml(c, profile));
      for (const r of ranking1.slice(0, 6)) expect(statusIn(t1, r.fencer.ref!)).toBe('Q');
      for (const r of ranking1.slice(6)) expect(statusIn(t1, r.fencer.ref!)).toBe('N');
      const first = ranking1[0].fencer.ref;
      expect(t1).toMatch(new RegExp(`<Tireur REF="${first}" RangInitial="\\d+" RangFinal="1"`));
    }
  });

  it('profil fie : phases 1, 2 puis tableau 3 ; qualifiés du tour 1 d’après sa règle', () => {
    const xml = individualXml(twoPoolRounds(), 'fie');
    const [t1, t2] = tours(xml);
    expect(t1).toMatch(
      /^ PhaseID="1" ID="1" NbDePoules="2" NbQualifiesParPoule="0" NbQualifiesParIndice="6" PhaseSuivanteDesQualifies="2">/
    );
    expect(t2).toMatch(/^ PhaseID="2" ID="2" NbDePoules="2"[^>]* PhaseSuivanteDesQualifies="3">/);
    expect(xml).toContain('<PhaseDeTableaux PhaseID="3" ID="1">');
  });

  it('tableau arrêté entre deux tours : ses entrants sont qualifiés du tour qui le précède', () => {
    const c = twoPoolRounds();
    const ranking1 = overallRanking(c.previousPoolRounds![0]);
    // 7e du tour 1 : entré dans le tableau arrêté, éliminé avant le tour 2
    const entrant = ranking1[6].fencer;
    const options = { previousPoolRounds: c.previousPoolRounds, stageEntrantIds: [entrant.id] };
    for (const profile of ['ffe', 'fie'] as const) {
      const xml = exportResultsXMLFFE(
        c.competition,
        c.poolRanking,
        c.finalResults,
        c.pools,
        c.tableauMatches,
        c.fencers,
        c.referees,
        undefined,
        { ...options, profile }
      );
      const [t1] = tours(xml);
      expect(statusIn(t1, entrant.ref!)).toBe('Q');
      expect(statusIn(t1, ranking1[7].fencer.ref!)).toBe('N');
      if (profile === 'fie') expect(t1).toContain('NbQualifiesParIndice="7"');
    }
  });

  it('profil ffe, tours sans tableau : PhaseEnCours au dernier tour', () => {
    const c = twoPoolRounds();
    const xml = individualXml({ ...c, tableauMatches: undefined, finalResults: [] });
    expect(xml).toContain('<Phases PhaseEnCours="3">');
    expect(xml).not.toContain('<PhaseDeTableaux');
    expect(xml).toContain('<ClassementGeneral PhaseID="5"/>');
  });

  it('tour clos classé par cumul (ADR-0036) : RangFinal du cumul, pas du tour seul', () => {
    const c = twoPoolRounds();
    const [round1] = c.previousPoolRounds!;
    // Tour 2 joué à l'envers du tour 1 : le dernier de chaque poule gagne tout
    const round2 = c.pools!.map(p =>
      playedPool(p.number, [...p.fencers].reverse(), p.referees![0])
    );
    // Trois tours : le tour 2, clos, est classé par cumul des tours 1 et 2
    const f = c.competition.settings!.formula!;
    let k = 0;
    const formula = {
      ...f,
      phases: [
        ...f.phases.map(p =>
          p.kind === 'pool' && k++ === 1 ? { ...p, ranking: 'cumulative' } : p
        ),
      ],
    };
    const pools = f.phases.filter(p => p.kind === 'pool');
    formula.phases.splice(2, 0, { ...pools[1], id: 'tour-3' });
    const competition = {
      ...c.competition,
      settings: { ...c.competition.settings, formula },
    } as Competition;
    const round3 = [playedPool(1, round2[0].fencers.slice(0, 2), mkReferee(1))];
    const cumul = closingRanking({
      formula: formula as never,
      round: 1,
      pools: round2,
      before: [round1],
      isLaserSabre: false,
    });
    const alone = roundRanking(round2, false);
    const rankIn = (rows: PoolRanking[], id: string) => rows.find(r => r.fencer.id === id)?.rank;
    // Le cas discrimine : au moins un tireur n'a pas le même rang
    const differs = round2
      .flatMap(p => p.fencers)
      .find(x => rankIn(cumul, x.id) !== rankIn(alone, x.id))!;
    expect(differs).toBeDefined();
    const xml = individualXml({
      ...c,
      competition,
      pools: round3,
      previousPoolRounds: [round1, round2],
      tableauMatches: undefined,
    });
    const t2 = tours(xml)[1];
    expect(t2).toMatch(
      new RegExp(
        `<Tireur REF="${differs.ref}" RangInitial="\\d+" RangFinal="${rankIn(cumul, differs.id)}"`
      )
    );
  });

  it('profil ffe, tour clos : un tireur sorti garde sa sortie (A, E, F), pas N', () => {
    const c = twoPoolRounds();
    const ranking1 = overallRanking(c.previousPoolRounds![0]);
    const out = ranking1[7].fencer;
    const round1 = c.previousPoolRounds![0].map(p => ({
      ...p,
      fencers: p.fencers.map(x => (x.id === out.id ? { ...x, status: FencerStatus.ABANDONED } : x)),
    }));
    const [t1] = tours(individualXml({ ...c, previousPoolRounds: [round1] }));
    expect(statusIn(t1, out.ref!)).toBe('A');
    expect(statusIn(t1, ranking1[6].fencer.ref!)).toBe('N');
  });

  it('profil fie, plusieurs tours : exemptés du tour listés au dernier tour seulement', () => {
    const c = twoPoolRounds();
    // Entrée directe au tableau : absente des poules
    const exempt = mkFencer(9);
    const ranking2 = overallRanking(c.pools!);
    const seeding = [{ ...ranking2[0], fencer: exempt }, ...ranking2].map((r, i) => ({
      ...r,
      rank: i + 1,
    }));
    const { matches } = playedTableau(seeding, { referee: mkReferee(1) });
    const xml = individualXml(
      {
        ...c,
        tableauMatches: matches,
        finalResults: finalFrom(seeding),
        fencers: [...c.fencers!, exempt],
      },
      'fie'
    );
    const [t1, t2] = tours(xml);
    expect(t1).not.toContain(`<Tireur REF="${exempt.ref}"`);
    expect(t2).toContain(`<Tireur REF="${exempt.ref}" RangInitial="7" Statut="X"/>`);
  });

  it('un seul tour : sortie inchangée sans tours clos ou avec une liste vide', () => {
    const c = poolsAndTableauWithByes();
    for (const profile of ['ffe', 'fie'] as const) {
      expect(individualXml({ ...c, previousPoolRounds: [] }, profile)).toBe(
        individualXml(c, profile)
      );
    }
  });
});
