import { describe, it, expect } from 'vitest';
import {
  exportRankingCSV,
  exportResultsXMLFFE,
  withTableauMaxScore,
  type TableauMatchForXML,
  exportDetailedStatsCSV,
  describeMatchEvent,
  exportMatchTimelineJSON,
  exportResultsHTML,
  exportTeamResultsXMLFFE,
  sportSeason,
} from './multiFormatExport';
import {
  buildFederalImport,
  resolveFederalFencers,
  resolveFederalTeams,
} from './fileParser/federalImport';
import {
  Competition,
  Fencer,
  FencerStatus,
  Gender,
  Match,
  MatchEventEntry,
  MatchStatus,
  Pool,
  PoolRanking,
  Weapon,
  Category,
} from '../types';

// ============================================================================
// Helpers
// ============================================================================

const makeFencer = (id: string, ref: number, overrides: Partial<Fencer> = {}): Fencer => ({
  id,
  ref,
  lastName: 'Dupont',
  firstName: 'Jean',
  gender: Gender.MALE,
  nationality: 'FRA',
  club: 'Club Paris',
  status: FencerStatus.CHECKED_IN,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

const makeRanking = (fencer: Fencer, overrides: Partial<PoolRanking> = {}): PoolRanking => ({
  fencer,
  rank: 1,
  victories: 3,
  defeats: 1,
  matchesPlayed: 4,
  touchesScored: 20,
  touchesReceived: 12,
  index: 8,
  ratio: 0.75,
  ...overrides,
});

const makeCompetition = (overrides: Partial<Competition> = {}): Competition => ({
  id: 'comp-1',
  title: 'Championnat Test',
  date: new Date('2026-03-15'),
  weapon: Weapon.EPEE,
  gender: Gender.MALE,
  category: Category.SENIOR,
  color: '#3B82F6',
  fencers: [],
  referees: [],
  phases: [],
  currentPhaseIndex: 0,
  isTeamEvent: false,
  status: 'in_progress',
  settings: {
    defaultPoolMaxScore: 5,
    defaultTableMaxScore: 15,
    defaultPoolTimerSeconds: 180,
    defaultTableTimerSeconds: 180,
    poolRounds: 1,
    hasDirectElimination: true,
    thirdPlaceMatch: false,
    manualRanking: false,
    defaultRanking: 9999,
    randomScore: false,
    minTeamSize: 3,
  },
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

// ============================================================================
// exportRankingCSV
// ============================================================================

describe('exportRankingCSV', () => {
  it('includes header row', () => {
    const csv = exportRankingCSV([]);
    expect(csv).toContain('Rang');
    expect(csv).toContain('Nom');
    expect(csv).toContain('V');
    expect(csv).toContain('TD');
  });

  it('uses semicolon as separator', () => {
    const f = makeFencer('f1', 1);
    const csv = exportRankingCSV([makeRanking(f)]);
    expect(csv).toContain(';');
  });

  it('assigns sequential rank numbers', () => {
    const rankings = [
      makeRanking(makeFencer('f1', 1)),
      makeRanking(makeFencer('f2', 2)),
      makeRanking(makeFencer('f3', 3)),
    ];
    const csv = exportRankingCSV(rankings);
    const lines = csv.trim().split('\n');
    // header + 3 data rows
    expect(lines).toHaveLength(4);
    expect(lines[1]).toMatch(/^1;/);
    expect(lines[2]).toMatch(/^2;/);
    expect(lines[3]).toMatch(/^3;/);
  });

  it('marks FORFAIT fencer with F', () => {
    const f = makeFencer('f1', 1, { status: FencerStatus.FORFAIT });
    const csv = exportRankingCSV([makeRanking(f)]);
    expect(csv).toContain(';F;');
  });

  it('marks EXCLUDED fencer with X', () => {
    const f = makeFencer('f1', 1, { status: FencerStatus.EXCLUDED });
    const csv = exportRankingCSV([makeRanking(f)]);
    expect(csv).toContain(';X;');
  });

  it('marks ABANDONED fencer with MED (médical, #1256)', () => {
    const f = makeFencer('f1', 1, { status: FencerStatus.ABANDONED });
    const csv = exportRankingCSV([makeRanking(f)]);
    expect(csv).toContain(';MED;');
  });

  it('normal fencer has empty status cell', () => {
    const f = makeFencer('f1', 1, { status: FencerStatus.QUALIFIED });
    const csv = exportRankingCSV([makeRanking(f)]);
    // Status column should be empty (;;)
    expect(csv).toContain(';;');
  });

  it('outputs Excel formula when includeFormulas=true', () => {
    const f = makeFencer('f1', 1);
    const csv = exportRankingCSV([makeRanking(f)], true);
    expect(csv).toContain('=H');
  });

  it('outputs numeric index when includeFormulas=false', () => {
    const f = makeFencer('f1', 1);
    const csv = exportRankingCSV([makeRanking(f, { index: 8 })], false);
    expect(csv).toContain(';8');
  });

  it('handles empty ranking list', () => {
    const csv = exportRankingCSV([]);
    const lines = csv.trim().split('\n');
    expect(lines).toHaveLength(1); // header only
  });
});

// ============================================================================
// exportResultsXMLFFE
// ============================================================================

describe('exportResultsXMLFFE', () => {
  it('produces valid XML declaration', () => {
    const comp = makeCompetition();
    const xml = exportResultsXMLFFE(comp, [], []);
    expect(xml).toMatch(/^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  });

  it('includes competition title', () => {
    const comp = makeCompetition({ title: 'Grand Prix' });
    const xml = exportResultsXMLFFE(comp, [], []);
    expect(xml).toContain('TitreLong="Grand Prix"');
  });

  it('includes fencer data', () => {
    const f = makeFencer('f1', 1, { ref: 42, lastName: 'Martin', firstName: 'Pierre' });
    const xml = exportResultsXMLFFE(makeCompetition(), [makeRanking(f)], []);
    expect(xml).toContain('Nom="Martin"');
    expect(xml).toContain('Prenom="Pierre"');
  });

  it('avant les poules : tous les inscrits dans <Tireurs>, comme BellePoule (#2719)', () => {
    const a = makeFencer('f1', 1, { ref: 1, lastName: 'Martin' });
    const b = makeFencer('f2', 2, {
      ref: 2,
      lastName: 'Durand',
      status: FencerStatus.NOT_CHECKED_IN,
    });
    const xml = exportResultsXMLFFE(makeCompetition(), [], [], [], [], [a, b]);
    const tireurs = xml.slice(xml.indexOf('<Tireurs>'), xml.indexOf('</Tireurs>'));
    expect(tireurs).toContain('ID="1"');
    expect(tireurs).toContain('Nom="Martin"');
    expect(tireurs).toContain('ID="2"');
    // Non pointé : absent, sans statut ; pointé : Q (#2719)
    expect(tireurs).toMatch(/ID="2"[^>]*Presence="0" Points=/);
    expect(tireurs).toMatch(/ID="1"[^>]*Presence="1" Statut="Q"/);
    expect(tireurs).toContain('RangPoules=""');
    expect(tireurs).toContain('Classement=""');
  });

  it('sans liste d’appel fournie : <Tireurs> vide, jamais les inscrits bruts (ADR-0039)', () => {
    const a = makeFencer('f1', 1, { ref: 7, lastName: 'Martin' });
    const xml = exportResultsXMLFFE(makeCompetition({ fencers: [a] }), [], []);
    expect(xml).toMatch(/<Tireurs>\s*<\/Tireurs>/);
  });

  it('après les poules : seul le classement des poules, non classés exclus (ADR-0039)', () => {
    const classe = makeFencer('f1', 1, { ref: 1 });
    const fille = makeFencer('f2', 2, { ref: 2, lastName: 'PasséDansUneFille' });
    const xml = exportResultsXMLFFE(
      makeCompetition(),
      [makeRanking(classe, { rank: 1 })],
      [],
      [],
      [],
      [classe, fille]
    );
    const tireurs = xml.slice(xml.indexOf('<Tireurs>'), xml.indexOf('</Tireurs>'));
    expect(tireurs).toContain('RangPoules="1"');
    expect(tireurs).not.toContain('PasséDansUneFille');
  });

  it('date de naissance : jour enregistré, quel que soit le fuseau', () => {
    // Base : minuit UTC ; saisie ou import : minuit local
    const base = makeFencer('f1', 1, { birthDate: new Date('2001-04-05T00:00:00.000Z') });
    const saisi = makeFencer('f2', 2, { birthDate: new Date(2001, 0, 1) });
    const xml = exportResultsXMLFFE(makeCompetition(), [makeRanking(base), makeRanking(saisi)], []);
    expect(xml).toContain('DateNaissance="05.04.2001"');
    expect(xml).toContain('DateNaissance="01.01.2001"');
  });

  it('escapes XML special chars in title', () => {
    const comp = makeCompetition({ title: 'Test & "Comp" <2026>' });
    const xml = exportResultsXMLFFE(comp, [], []);
    expect(xml).toContain('&amp;');
    expect(xml).toContain('&lt;');
    expect(xml).toContain('&quot;');
  });

  it('uses final rank from finalResults when available', () => {
    const f = makeFencer('f1', 1);
    const poolRanking = [makeRanking(f, { rank: 3 })];
    const finalResults = [{ rank: 1, fencer: f }];
    const xml = exportResultsXMLFFE(makeCompetition(), poolRanking, finalResults);
    expect(xml).toContain('RangFinal="1"');
  });

  it('uses CompetitionIndividuelle root tag', () => {
    const xml = exportResultsXMLFFE(makeCompetition(), [], []);
    expect(xml).toContain('<CompetitionIndividuelle');
    expect(xml).toContain('</CompetitionIndividuelle>');
  });

  it('uses CompetitionParEquipes root tag for team events (#1949)', () => {
    const comp = makeCompetition({ isTeamEvent: true });
    const xml = exportResultsXMLFFE(comp, [], []);
    expect(xml).toContain('<CompetitionParEquipes ');
    expect(xml).toContain('</CompetitionParEquipes>');
  });

  it('includes pool phase when pools provided', () => {
    const comp = makeCompetition();
    const f1 = makeFencer('f1', 1, { ref: 1 });
    const f2 = makeFencer('f2', 2, { ref: 2 });
    const match: Match = {
      id: 'm1',
      number: 1,
      fencerA: f1,
      fencerB: f2,
      scoreA: {
        value: 5,
        isVictory: true,
        isAbstention: false,
        isExclusion: false,
        isForfait: false,
      },
      scoreB: {
        value: 3,
        isVictory: false,
        isAbstention: false,
        isExclusion: false,
        isForfait: false,
      },
      maxScore: 5,
      status: MatchStatus.FINISHED,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const pool: Pool = {
      id: 'p1',
      number: 1,
      phaseId: 'ph1',
      fencers: [f1, f2],
      matches: [match],
      referees: [],
      isComplete: true,
      hasError: false,
      ranking: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const xml = exportResultsXMLFFE(comp, [makeRanking(f1), makeRanking(f2)], [], [pool]);
    expect(xml).toContain('<TourDePoules');
    expect(xml).toContain('<Match');
  });

  it('inclut les exempts du 1er tour dans leurs cases (#1328)', () => {
    const f1 = { ref: 1 };
    const f2 = { ref: 2 };
    const f3 = { ref: 3 };
    const tableauMatches = [
      { round: 4, fencerA: f1, fencerB: null, scoreA: null, scoreB: null, isBye: true },
      { round: 4, fencerA: f2, fencerB: f3, scoreA: 15, scoreB: 10, isBye: false },
    ];
    const xml = exportResultsXMLFFE(makeCompetition(), [], [], undefined, tableauMatches);
    expect(xml).toContain('<Match ID="1">\n      <Tireur REF="1" Score="0" Statut="Q"/>');
    expect(xml).toContain('<Match ID="2">');
  });

  it('includes elimination bracket when tableauMatches provided', () => {
    const f1 = makeFencer('f1', 1, { ref: 1 });
    const f2 = makeFencer('f2', 2, { ref: 2 });
    const poolRanking = [makeRanking(f1, { rank: 1 }), makeRanking(f2, { rank: 2 })];
    const tableauMatches = [
      { round: 2, fencerA: f1, fencerB: f2, scoreA: 15, scoreB: 10, isBye: false },
    ];
    const xml = exportResultsXMLFFE(makeCompetition(), poolRanking, [], undefined, tableauMatches);
    expect(xml).toContain('<PhaseDeTableaux');
    expect(xml).toContain('<Tableau ID="A2"');
    expect(xml).toContain('REF="1" Score="15" Statut="V"');
    expect(xml).toContain('REF="2" Score="10" Statut="D"');
  });

  it('publie les arbitres des poules et du tableau (#1328)', () => {
    const referee = (id: string, ref: number) =>
      ({ id, ref, lastName: `A${ref}`, firstName: 'X', gender: 'M', nationality: 'FRA' }) as never;
    const f1 = makeFencer('f1', 1, { ref: 1 });
    const f2 = makeFencer('f2', 2, { ref: 2 });
    const pool = {
      id: 'p1',
      number: 1,
      strip: 3,
      fencers: [f1, f2],
      matches: [],
      referees: [{ id: 'r1' }],
      ranking: [],
    } as unknown as Pool;
    const tableauMatches = [
      {
        round: 2,
        fencerA: { ref: 1 },
        fencerB: { ref: 2 },
        scoreA: 15,
        scoreB: 10,
        isBye: false,
        arena: 2,
        referee: { id: 'r2' },
        referees: [{ id: 'r2' }, { id: 'r1' }],
        // Rôles enregistrés (docs/adr/0084 §8), jamais déduits de la position
        refereeRoles: [
          { referee: { id: 'r1' }, role: 'A' as const },
          { referee: { id: 'r2' }, role: 'P' as const },
        ],
      },
    ];
    const xml = exportResultsXMLFFE(
      makeCompetition(),
      [],
      [],
      [pool],
      tableauMatches,
      [],
      [referee('r1', 7), referee('r2', 8)]
    );
    expect(xml).toContain('<Arbitre ID="7"');
    expect(xml).toContain('<Poule ID="1" Piste="3">');
    expect(xml).toContain('    <Arbitre REF="7" Role="P"/>');
    expect(xml).toContain('<Match ID="1" Piste="2">');
    expect(xml.split('<Arbitre REF="8"')).toHaveLength(2); // r2 dédoublonné (Role="P")
    expect(xml).toContain('      <Arbitre REF="8" Role="P"/>');
    expect(xml).toContain('      <Arbitre REF="7" Role="A"/>\n     </Match>');
  });

  // Codes FIE 3.3 / BellePoule lus par GREG (#2719)
  it.each([
    [FencerStatus.QUALIFIED, 'Q'],
    [FencerStatus.CHECKED_IN, 'Q'],
    [FencerStatus.ELIMINATED, 'N'],
    [FencerStatus.ABANDONED, 'A'],
    [FencerStatus.EXCLUDED, 'E'],
    [FencerStatus.FORFAIT, 'F'],
  ])('statut %s écrit %s', (status, code) => {
    const f = makeFencer('f1', 1, { status });
    const xml = exportResultsXMLFFE(makeCompetition(), [makeRanking(f)], []);
    expect(xml).toContain(` Presence="1" Statut="${code}"`);
  });

  it('forfait à l’appel (dns) : absent (#2719)', () => {
    const f = makeFencer('f1', 1, { status: FencerStatus.FORFAIT, exclusionReason: 'dns' });
    const xml = exportResultsXMLFFE(makeCompetition(), [makeRanking(f)], []);
    expect(xml).toContain(' Presence="0" Statut="F"');
  });

  describe('carton noir (#1418)', () => {
    const f1 = makeFencer('f1', 1, { lastName: 'Un' });
    const f2 = makeFencer('f2', 2, { lastName: 'Deux' });
    const f3 = makeFencer('f3', 3, { lastName: 'Trois' });
    const ranking = [
      makeRanking(f1, { rank: 1 }),
      makeRanking(f2, { rank: 2 }),
      makeRanking(f3, { rank: 3 }),
    ];
    const finals = [
      { rank: 1, fencer: f1 },
      { rank: 2, fencer: f2 },
      { rank: 3, fencer: f3 },
    ];
    const rankOf = (xml: string, lastName: string) =>
      new RegExp(`Classement="([^"]*)"[^>]*Nom="${lastName}"`).exec(xml)?.[1];

    it('rang vide (NULL) pour le carton noir, les suivants remontent', () => {
      const carded = {
        ...f2,
        status: FencerStatus.EXCLUDED,
        exclusionReason: 'black_card' as const,
      };
      const xml = exportResultsXMLFFE(makeCompetition(), ranking, finals, undefined, undefined, [
        f1,
        carded,
        f3,
      ]);
      expect(rankOf(xml, 'Un')).toBe('1');
      expect(rankOf(xml, 'Trois')).toBe('2');
      expect(rankOf(xml, 'Deux')).toBe('');
    });

    it('poules seules : les ex aequo du classement des poules sont gardés (ADR-0043, F4d)', () => {
      const g = ['Un', 'Deux', 'Trois', 'Quatre'].map((n, i) =>
        makeFencer(`g${i}`, i + 1, { lastName: n })
      );
      const tied = [
        makeRanking(g[0], { rank: 1 }),
        makeRanking(g[1], { rank: 2 }),
        makeRanking(g[2], { rank: 2 }),
        makeRanking(g[3], { rank: 4 }),
      ];
      const xml = exportResultsXMLFFE(makeCompetition(), tied, []);
      expect(['Un', 'Deux', 'Trois', 'Quatre'].map(n => rankOf(xml, n))).toEqual([
        '1',
        '2',
        '2',
        '4',
      ]);
      // Tableau joué, éliminés des poules à égalité : rang du classement des poules gardé
      const withTableau = exportResultsXMLFFE(makeCompetition(), tied, [{ rank: 1, fencer: g[0] }]);
      expect(['Un', 'Deux', 'Trois', 'Quatre'].map(n => rankOf(withTableau, n))).toEqual([
        '1',
        '2',
        '2',
        '4',
      ]);
      // Un exclu : sans rang, les suivants remontent ; les ex aequo derrière un exclu sont
      // départagés par le rang de poules, règle du carton noir (#1418) étendue à tout exclu
      const out = { ...g[0], status: FencerStatus.EXCLUDED };
      const excluded = exportResultsXMLFFE(makeCompetition(), tied, [], undefined, undefined, [
        out,
      ]);
      expect(rankOf(excluded, 'Un')).toBe('');
      expect(['Deux', 'Trois', 'Quatre'].map(n => rankOf(excluded, n))).toEqual(['1', '2', '3']);
    });

    it('exclusion simple : sans rang, les suivants remontent (FIE o.74, ADR-0043 amendée, F4d)', () => {
      const out = { ...f2, status: FencerStatus.EXCLUDED };
      const xml = exportResultsXMLFFE(makeCompetition(), ranking, finals, undefined, undefined, [
        f1,
        out,
        f3,
      ]);
      expect(rankOf(xml, 'Deux')).toBe('');
      expect(rankOf(xml, 'Trois')).toBe('2');
    });
  });
});

// ============================================================================
// exportDetailedStatsCSV
// ============================================================================

describe('exportDetailedStatsCSV', () => {
  it('includes competition title in header', () => {
    const comp = makeCompetition({ title: 'Test Cup' });
    const csv = exportDetailedStatsCSV(comp, [], []);
    expect(csv).toContain('Test Cup');
  });

  it('includes VMoy and DMoy columns', () => {
    const csv = exportDetailedStatsCSV(makeCompetition(), [], []);
    expect(csv).toContain('VMoy');
    expect(csv).toContain('DMoy');
  });

  it('calculates average correctly (3V 1D → 75%)', () => {
    const f = makeFencer('f1', 1);
    const ranking = makeRanking(f, { victories: 3, defeats: 1 });
    const csv = exportDetailedStatsCSV(makeCompetition(), [], [ranking]);
    expect(csv).toContain('75.0');
  });

  it('handles zero matches without division error', () => {
    const f = makeFencer('f1', 1);
    const ranking = makeRanking(f, { victories: 0, defeats: 0, matchesPlayed: 0 });
    expect(() => exportDetailedStatsCSV(makeCompetition(), [], [ranking])).not.toThrow();
  });
});

// ============================================================================
// describeMatchEvent
// ============================================================================

describe('describeMatchEvent', () => {
  const base: Omit<MatchEventEntry, 'eventType'> = {
    id: 'e1',
    matchId: 'm1',
    timestamp: '2026-01-01T10:00:00Z',
    fencerId: null,
    fencerLastName: null,
    fencerFirstName: null,
    fencerSide: null,
    previousScoreA: null,
    previousScoreB: null,
    newScoreA: null,
    newScoreB: null,
    changedBy: null,
    refereeName: null,
    ipAddress: null,
    changeReason: null,
    zone: null,
    points: null,
    cardType: null,
    cardReason: null,
    cardGroup: null,
    resultingExclusion: null,
    exitType: null,
  };

  it('describes touch event with zone and points', () => {
    const entry: MatchEventEntry = { ...base, eventType: 'touch', zone: 'C', points: 5 };
    expect(describeMatchEvent(entry)).toContain('Zone C');
    expect(describeMatchEvent(entry)).toContain('5');
  });

  it('describes card event without exclusion', () => {
    const entry: MatchEventEntry = {
      ...base,
      eventType: 'card',
      cardType: 'yellow',
      cardReason: 'time_wasting',
      resultingExclusion: false,
    };
    const desc = describeMatchEvent(entry);
    expect(desc).toContain('yellow');
    expect(desc).not.toContain('exclusion');
  });

  it('describes card event with exclusion', () => {
    const entry: MatchEventEntry = {
      ...base,
      eventType: 'card',
      cardType: 'black',
      cardReason: 'brutality',
      resultingExclusion: true,
    };
    expect(describeMatchEvent(entry)).toContain('exclusion');
  });

  it('describes voluntary arena exit', () => {
    const entry: MatchEventEntry = {
      ...base,
      eventType: 'arena_exit',
      exitType: 'arena_exit_voluntary',
      points: 1,
    };
    expect(describeMatchEvent(entry)).toContain('Sortie volontaire');
  });

  it('describes non-voluntary arena exit', () => {
    const entry: MatchEventEntry = {
      ...base,
      eventType: 'arena_exit',
      exitType: 'arena_exit',
      points: 1,
    };
    expect(describeMatchEvent(entry)).toContain("Sortie d'arène");
  });

  it('describes score_change with scores and referee', () => {
    const entry: MatchEventEntry = {
      ...base,
      eventType: 'score_change',
      previousScoreA: { value: 3 },
      previousScoreB: { value: 2 },
      newScoreA: { value: 4 },
      newScoreB: { value: 2 },
      refereeName: 'Ref Dupont',
    };
    const desc = describeMatchEvent(entry);
    expect(desc).toContain('3/2');
    expect(desc).toContain('4/2');
    expect(desc).toContain('Ref Dupont');
  });

  it('returns empty string for unknown event type', () => {
    const entry: MatchEventEntry = { ...base, eventType: 'unknown' as any };
    expect(describeMatchEvent(entry)).toBe('');
  });
});

// ============================================================================
// exportMatchTimelineJSON
// ============================================================================

describe('exportMatchTimelineJSON', () => {
  it('produces valid JSON', () => {
    const json = exportMatchTimelineJSON([], 'Match 1');
    expect(() => JSON.parse(json)).not.toThrow();
  });

  it('includes title and event count', () => {
    const json = exportMatchTimelineJSON([], 'Match 1');
    const parsed = JSON.parse(json);
    expect(parsed.title).toBe('Match 1');
    expect(parsed.eventCount).toBe(0);
  });

  it('includes competition name when provided', () => {
    const json = exportMatchTimelineJSON([], 'Match 1', 'Grand Prix 2026');
    const parsed = JSON.parse(json);
    expect(parsed.competitionName).toBe('Grand Prix 2026');
  });

  it('sets competitionName to null when omitted', () => {
    const json = exportMatchTimelineJSON([], 'Match 1');
    const parsed = JSON.parse(json);
    expect(parsed.competitionName).toBeNull();
  });

  it('includes exportedAt ISO timestamp', () => {
    const json = exportMatchTimelineJSON([], 'Match 1');
    const parsed = JSON.parse(json);
    expect(parsed.exportedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});

// ============================================================================
// exportResultsHTML
// ============================================================================

describe('exportResultsHTML', () => {
  it('returns valid HTML structure', () => {
    const html = exportResultsHTML(makeCompetition(), [], []);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('</html>');
  });

  it('includes competition title', () => {
    const comp = makeCompetition({ title: 'Coupe de France' });
    const html = exportResultsHTML(comp, [], []);
    expect(html).toContain('Coupe de France');
  });

  it('includes ranking table headers', () => {
    const html = exportResultsHTML(makeCompetition(), [], []);
    expect(html).toContain('Classement des Poules');
    expect(html).toContain('Classement Final');
  });

  it('renders fencer row in final results', () => {
    const f = makeFencer('f1', 1, { lastName: 'Renard', firstName: 'Alice' });
    const html = exportResultsHTML(makeCompetition(), [], [{ rank: 1, fencer: f }]);
    expect(html).toContain('Renard');
    expect(html).toContain('Alice');
  });

  it('renders pool ranking row', () => {
    const f = makeFencer('f1', 1, { lastName: 'Bernard' });
    const html = exportResultsHTML(makeCompetition(), [makeRanking(f)], []);
    expect(html).toContain('Bernard');
  });

  it('classement final complet : non-qualifié listé, exclu sans rang « - » (docs/adr/0043 F4d, #2823)', () => {
    const a = makeFencer('a', 1, { lastName: 'Alpha' });
    const b = makeFencer('b', 2, { lastName: 'Bravo' });
    const x = makeFencer('x', 3, { lastName: 'Xray' });
    const html = exportResultsHTML(
      makeCompetition(),
      [],
      [
        { rank: 1, fencer: a },
        { rank: 2, fencer: b },
        { rank: null as unknown as number, fencer: x },
      ]
    );
    const final = html.slice(
      html.indexOf('Classement Final'),
      html.indexOf('Classement des Poules')
    );
    expect(final.indexOf('Alpha')).toBeLessThan(final.indexOf('Bravo'));
    expect(final.indexOf('Bravo')).toBeLessThan(final.indexOf('Xray'));
    expect(final).toMatch(/<td>-<\/td>\s*<td><strong>Xray/);
    expect(final).not.toContain('null');
  });

  it('textes échappés : balise dans un nom ou un titre écrite comme du texte', () => {
    const f = makeFencer('f1', 1, { lastName: '<img src=x onerror=alert(1)>', club: 'A&B' });
    const html = exportResultsHTML(
      makeCompetition({ title: '<script>x</script>' }),
      [makeRanking(f)],
      [{ rank: 1, fencer: f }]
    );
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('<script>x</script>');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('A&amp;B');
  });
});

// ============================================================================
// Résultats pour la fédération (#1949) — données fictives
// ============================================================================

const FEDERAL_XML =
  '<?xml version="1.0" encoding="ISO-8859-1"?>\n<!DOCTYPE BaseCompetitionIndividuelle>\n' +
  '<BaseCompetitionIndividuelle Type="I" DateFichierXML="01.06.2027 10:00" DateFin="20.06.2027"' +
  ' DateDebut="20.06.2027" Date="20.06.2027" Annee="2026 - 2027" TitreLong="Nationale exemple"' +
  ' Categorie="SENIOR" Federation="FFE" Domaine="*" Sexe="M" Arme="F" ID="654321" Championnat="FFE"' +
  ' Appel="8:30">' +
  '<Tireurs>' +
  '<Tireur Sexe="M" Classement="1055" Club="CLUB EXEMPLE" ID="012345" Licence="012345" Nation="FRA"' +
  ' DateNaissance="01.01.2000" Prenom="Hugo" Nom="DURAND" Ligue="EXEMPLE" Equipe="CLUB EXEMPLE 1"/>' +
  '<Tireur Sexe="M" Classement="1084" Club="CLUB EXEMPLE" ID="900102" Licence="900102" Nation="FRA"' +
  ' DateNaissance="02.02.2001" Prenom="Noé" Nom="LEROY" Ligue="EXEMPLE" Equipe="CLUB EXEMPLE 1"/>' +
  '</Tireurs></BaseCompetitionIndividuelle>';

const federalCompetition = (overrides: Partial<Competition> = {}) => {
  const imp = buildFederalImport([{ name: 'EngardeFHSENIOR.xml', content: FEDERAL_XML }]);
  const header = imp.header!;
  const fencers = resolveFederalFencers(imp, 'xml').map((f, i) =>
    makeFencer(`f${i + 1}`, i + 1, f as Partial<Fencer>)
  );
  const competition = makeCompetition({
    title: 'CDF Fleuret Homme N2',
    date: new Date('2027-06-20'),
    weapon: Weapon.FOIL,
    category: Category.SENIOR,
    settings: {
      federal: header.federal,
      schedule: { checkIn: header.fields.checkInTime },
    } as Competition['settings'],
    ...overrides,
  });
  return { imp, competition, fencers };
};

describe('export pour la fédération (#1949)', () => {
  it('calcule la saison sportive septembre → août', () => {
    expect(sportSeason(new Date('2026-09-01'))).toBe('2026 - 2027');
    expect(sportSeason(new Date('2027-06-20'))).toBe('2026 - 2027');
    expect(sportSeason(undefined)).toBe('');
  });

  it('saison et date de l’épreuve : jour enregistré, quel que soit le fuseau', () => {
    // Base : minuit UTC (la veille en heure locale à l'ouest de Greenwich)
    expect(sportSeason(new Date('2026-09-01T00:00:00.000Z'))).toBe('2026 - 2027');
    expect(sportSeason('2026-08-31')).toBe('2025 - 2026');
    // Saisie : minuit local
    expect(sportSeason(new Date(2026, 8, 1))).toBe('2026 - 2027');
    expect(sportSeason(new Date(2026, 7, 31))).toBe('2025 - 2026');
    const xml = exportResultsXMLFFE(
      makeCompetition({ date: new Date('2026-09-01T00:00:00.000Z') }),
      [],
      []
    );
    expect(xml).toContain(' Date="01.09.2026"');
    expect(xml).toContain('Annee="2026 - 2027"');
  });

  it('sans données fédérales : ID vide (jamais l’identifiant interne), saison calculée', () => {
    const xml = exportResultsXMLFFE(makeCompetition({ id: 'interne-uuid' }), [], []);
    expect(xml).toContain(' ID=""');
    expect(xml).not.toContain('interne-uuid');
    expect(xml).toContain('Annee="2025 - 2026"');
    expect(xml).not.toContain('Domaine=');
  });

  it('aller-retour import → export : ID, saison, domaine et valeurs brutes restitués', () => {
    const { competition, fencers } = federalCompetition();
    const ranking = fencers.map((f, i) => makeRanking(f, { rank: i + 1 }));
    const xml = exportResultsXMLFFE(
      competition,
      ranking,
      fencers.map((fencer, i) => ({ rank: i + 1, fencer }))
    );
    expect(xml).toContain('ID="654321"');
    expect(xml).toContain('Annee="2026 - 2027"');
    expect(xml).toContain('Championnat="FFE"');
    expect(xml).toContain('Federation="FFE"');
    expect(xml).toContain('Domaine="*"');
    expect(xml).toContain('Categorie="SENIOR"');
    expect(xml).toContain('Date="20.06.2027"');
    expect(xml).toContain('Arme="F"');
    expect(xml).toContain('Sexe="M"');
    expect(xml).toContain('Appel="08:30"');
    expect(xml).toContain('TitreLong="CDF Fleuret Homme N2"');
    // Licence à zéros initiaux, Classement = rang final (et non le classement national)
    expect(xml).toMatch(
      /<Tireur ID="1" Classement="1" Nom="DURAND"[^>]*LicenceNat="012345" IdOrigine="012345"/
    );
    expect(xml).not.toContain('Classement="1055"');
  });

  it('équipes : racine CompetitionParEquipes, nom fédéral, tireurs imbriqués, classement', () => {
    const { imp, competition, fencers } = federalCompetition({ isTeamEvent: true });
    const teams = resolveFederalTeams(imp.teams, resolveFederalFencers(imp, 'xml'));
    expect(teams.map(t => t.name)).toEqual(['CLUB EXEMPLE 1']);
    const xml = exportTeamResultsXMLFFE(
      competition,
      [{ rank: 1, name: teams[0].name, club: 'CLUB EXEMPLE', fencers }],
      [{ id: 'r1', ref: 7, lastName: 'MARTIN', firstName: 'Paul', club: 'CLUB EXEMPLE' } as never]
    );
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<CompetitionParEquipes ')).toBe(
      true
    );
    expect(xml).toContain('ID="654321"');
    expect(xml).toContain('Annee="2026 - 2027"');
    expect(xml).toMatch(/<Equipe ID="1" Nom="CLUB EXEMPLE 1"[^>]* Classement="1">/);
    expect(xml).toMatch(
      /<Tireur ID="1" Nom="DURAND"[^>]*LicenceNat="012345" IdOrigine="012345"\/>/
    );
    expect(xml).toContain('Prenom="Noé"');
    expect(xml).toContain('<Arbitre ID="7" Nom="MARTIN"');
    expect(xml.trimEnd().endsWith('</CompetitionParEquipes>')).toBe(true);
  });
});

// ============================================================================
// exportResultsXMLFFE — conformité FIE 3.3 (#1957, partie 1)
// ============================================================================

describe('exportResultsXMLFFE — FIE 3.3 (#1957)', () => {
  it('porte Version="3.3" à la racine', () => {
    const xml = exportResultsXMLFFE(makeCompetition(), [], []);
    expect(xml).toMatch(/<CompetitionIndividuelle Version="3\.3"/);
  });

  it('exporte la latéralité G pour un gaucher, D sinon', () => {
    const gauche = makeFencer('f1', 1, { handedness: 'L' });
    const droit = makeFencer('f2', 2);
    const xml = exportResultsXMLFFE(
      makeCompetition(),
      [makeRanking(gauche), makeRanking(droit)],
      []
    );
    expect(xml).toContain('Lateralite="G"');
    expect(xml).toContain('Lateralite="D"');
    expect(xml).not.toContain('Lateralite=""');
  });

  it('exporte le score cible réel du tableau (maxScore), 15 par défaut', () => {
    const f1 = { ref: 1 };
    const f2 = { ref: 2 };
    const dix = [
      { round: 2, fencerA: f1, fencerB: f2, scoreA: 10, scoreB: 5, isBye: false, maxScore: 10 },
    ];
    expect(exportResultsXMLFFE(makeCompetition(), [], [], undefined, dix)).toContain(
      '<PhaseDeTableaux PhaseID="3" ScoreMax="10">'
    );
    const quinze = [{ round: 2, fencerA: f1, fencerB: f2, scoreA: 15, scoreB: 5, isBye: false }];
    expect(exportResultsXMLFFE(makeCompetition(), [], [], undefined, quinze)).toContain(
      '<PhaseDeTableaux PhaseID="3" ScoreMax="15">'
    );
  });

  it('un exempt produit deux <Tireur>, le second vide', () => {
    const tableauMatches = [
      { round: 4, fencerA: { ref: 1 }, fencerB: null, scoreA: null, scoreB: null, isBye: true },
    ];
    const xml = exportResultsXMLFFE(makeCompetition(), [], [], undefined, tableauMatches);
    expect(xml).toContain('<Tireur REF="1" Score="0" Statut="Q"/>\n      <Tireur/>');
  });

  it('ajoute Date et Heure au match à partir de startTime', () => {
    const f1 = { ref: 1 };
    const f2 = { ref: 2 };
    const tableauMatches = [
      {
        round: 2,
        fencerA: f1,
        fencerB: f2,
        scoreA: 15,
        scoreB: 10,
        isBye: false,
        startTime: new Date(2026, 2, 15, 9, 5),
      },
    ];
    const xml = exportResultsXMLFFE(makeCompetition(), [], [], undefined, tableauMatches);
    expect(xml).toContain('<Match ID="1" Date="15.03.2026" Heure="09:05">');
  });

  describe('statuts abandon / forfait / exclusion en tableau (#1957, lot 2)', () => {
    const match = (specialStatus: TableauMatchForXML['specialStatus'], scoreA = 3, scoreB = 5) => [
      {
        round: 2,
        fencerA: { ref: 1, id: 'a' },
        fencerB: { ref: 2, id: 'b' },
        scoreA,
        scoreB,
        isBye: false,
        specialStatus,
      },
    ];
    const xmlOf = (m: TableauMatchForXML[]) =>
      exportResultsXMLFFE(makeCompetition(), [], [], undefined, m);

    it.each([
      ['abandon', 'A'],
      ['forfait', 'F'],
      ['exclusion', 'E'],
    ] as const)('%s du tireur A : « %s », adversaire « V »', (status, code) => {
      const xml = xmlOf(match({ fencerId: 'a', status }));
      expect(xml).toContain(`<Tireur REF="1" Score="3" Statut="${code}"/>`);
      expect(xml).toContain('<Tireur REF="2" Score="5" Statut="V"/>');
    });

    it('statut du tireur B : le code va au bon côté, même si son score est le plus haut', () => {
      const xml = xmlOf(match({ fencerId: 'b', status: 'forfait' }, 5, 3));
      expect(xml).toContain('<Tireur REF="1" Score="5" Statut="V"/>');
      expect(xml).toContain('<Tireur REF="2" Score="3" Statut="F"/>');
    });

    it('sans statut spécial (ou tireur inconnu du match) : V / D selon le score', () => {
      for (const special of [null, { fencerId: 'x', status: 'abandon' as const }]) {
        const xml = xmlOf(match(special, 15, 7));
        expect(xml).toContain('<Tireur REF="1" Score="15" Statut="V"/>');
        expect(xml).toContain('<Tireur REF="2" Score="7" Statut="D"/>');
      }
    });
  });

  it('withTableauMaxScore : score cible posé sur les matchs qui n’en ont pas, ScoreMax écrit', () => {
    const base = { round: 2, fencerA: { ref: 1 }, fencerB: { ref: 2 }, scoreA: 10, scoreB: 4 };
    const matches = withTableauMaxScore<TableauMatchForXML>([{ ...base, isBye: false }], 10);
    expect(matches?.[0].maxScore).toBe(10);
    expect(withTableauMaxScore([{ ...base, isBye: false, maxScore: 5 }], 10)?.[0].maxScore).toBe(5);
    expect(
      withTableauMaxScore<TableauMatchForXML>([{ ...base, isBye: false }], 0)?.[0].maxScore
    ).toBeUndefined();
    expect(exportResultsXMLFFE(makeCompetition(), [], [], undefined, matches)).toContain(
      '<PhaseDeTableaux PhaseID="3" ScoreMax="10">'
    );
  });
});

// ============================================================================
// Entrée en équipes : pas de membres dans les exports (docs/adr/0043, F4c)
// ============================================================================

describe('tireur-binôme : exports fédéraux et CSV sans membres (docs/adr/0043, F4c)', () => {
  const binome = makeFencer('b1', 1, {
    lastName: 'Les Mousquetaires',
    firstName: 'Duo',
    members: [
      { lastName: 'Athos', firstName: 'Olivier', gender: 'M', birthDate: '1990-04-12' },
      { lastName: 'Milady', firstName: 'Constance', gender: 'F', birthDate: '1985-11-03' },
    ],
    level: 2,
    handicap: true,
  });
  const forbidden = ['Athos', 'Olivier', 'Milady', 'Constance', '1990-04-12', '1985-11-03'];
  const noMember = (out: string) => {
    for (const word of forbidden) expect(out).not.toContain(word);
  };

  it('XML FFE : le binôme est exporté sous son nom, sans ses membres', () => {
    const xml = exportResultsXMLFFE(
      makeCompetition(),
      [makeRanking(binome)],
      [{ rank: 1, fencer: binome }],
      undefined,
      undefined,
      [binome]
    );
    expect(xml).toContain('Les Mousquetaires');
    noMember(xml);
  });

  it('CSV du classement et CSV des statistiques : sans membres', () => {
    const ranking = [makeRanking(binome)];
    const csv = exportRankingCSV(ranking);
    expect(csv).toContain('Les Mousquetaires');
    noMember(csv);
    const stats = exportDetailedStatsCSV(makeCompetition(), [], ranking);
    expect(stats).toContain('Les Mousquetaires');
    noMember(stats);
  });
});
