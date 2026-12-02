/**
 * Export XML à une `SuiteDeTableaux` par tableau (docs/adr/0046) : équipes comparées à la
 * structure de l'export réel de Tarbes (suites, tailles, destinations, exempts), forme des
 * rencontres et des assauts ; individuel : petite finale en suite « Match pour la 3e place »,
 * tableaux de classement et barrages en premier tableau de la suite principale.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Category, Gender, Weapon, type Competition, type Fencer } from '../types';
import type { PoolRanking } from '../types';
import type { TeamRow } from '../domain/teams/team.types';
import { planTeamTableau } from '../domain/teams/teamTableau';
import {
  planTeamBracketMatches,
  teamClassificationTables,
} from '../domain/teams/teamClassification';
import { autoFillAllPositions, planTableau } from '../domain/tableau/tableauCalculations';
import {
  exportResultsXMLFFE,
  exportTeamResultsXMLFFE,
  type TeamXmlMatch,
} from './multiFormatExport';
import { layoutSuites, individualBracket, teamBracket } from './xmlTableauSuites';
import { mainBracketTable } from '../domain/teams/teamClassification';
import { teamMatchCoder } from '../domain/teams/teamMatchCode';

const competition = {
  id: 'E',
  title: 'Épreuve',
  date: new Date('2026-03-15'),
  weapon: Weapon.SABRE,
  gender: Gender.MALE,
  category: Category.U17,
  isTeamEvent: true,
  settings: {},
} as unknown as Competition;

/** Structure d'un XML : suites, tableaux (destinations) et nature des cases */
function structure(xml: string): string[] {
  const out: string[] = [];
  const re =
    /<SuiteDeTableaux ID="([^"]+)" Titre="([^"]+)" NbDeTableaux="(\d+)"|<Tableau ID="([^"]+)" Titre="([^"]+)" Taille="(\d+)"(?: DestinationDesElimines="([^"]+)")?|<Match[^>]*\/>|<Match[ >][\s\S]*?<\/Match>/g;
  for (const m of xml.matchAll(re)) {
    if (m[1]) out.push(`suite ${m[1]} ${m[2]} ${m[3]}`);
    else if (m[4]) out.push(`tableau ${m[4]} ${m[5]} ${m[6]} → ${m[7] ?? '-'}`);
    else out.push(/Exempt="1"|<Equipe\/>|<Tireur\/>/.test(m[0]) ? 'exempt' : 'match');
  }
  return out;
}

// ─── Équipes : 26 équipes, places tirées jusqu'à 16, comme à Tarbes ─────────

const team = (i: number): TeamRow => ({
  id: `T${i}`,
  name: `Equipe ${i}`,
  club: 'Club',
  fencers: [1, 2, 3].map(k => ({
    fencerId: `T${i}-${k}`,
    fencerLastName: 'N',
    fencerFirstName: 'P',
    teamOrder: k,
    isReserve: false,
  })),
});

function playTeams(n: number, placesUpTo?: number) {
  const teams = Array.from({ length: n }, (_, i) => team(i + 1));
  const tableau = planTeamTableau(teams);
  const seeds = teams.map(t => t.id);
  const rows: Array<TeamXmlMatch & { table: string }> = [];
  const byTable = () => {
    const map = new Map<string, Array<TeamXmlMatch & { table: string }>>();
    for (const r of rows) map.set(r.table, [...(map.get(r.table) ?? []), r]);
    return map;
  };
  const seedOf = (id: string) => Number(id.slice(1));
  for (let guard = 0; guard < 200; guard++) {
    const plans = planTeamBracketMatches('E', tableau, seeds, byTable(), teams, 3, Weapon.SABRE, {
      allPlaces: true,
      placesUpTo,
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
  const tables = teamClassificationTables('E', tableau, seeds, matches, placesUpTo);
  return { teams, tableau, tables, matches };
}

function teamXml(n: number, placesUpTo?: number) {
  const { teams, tables, matches } = playTeams(n, placesUpTo);
  const fencer = (id: string, ref: number) =>
    ({ id, ref, lastName: id, firstName: 'P', gender: 'M' }) as Fencer;
  let ref = 100;
  const results = teams.map((t, i) => ({
    id: t.id,
    rank: i + 1,
    name: t.name,
    fencers: t.fencers.map(f => fencer(f.fencerId, ref++)),
  }));
  return exportTeamResultsXMLFFE(competition, results, [], {
    placement: planTeamTableau(teams).slots.length ? placementOrder(teams) : [],
    seeds: teams.map(t => t.id),
    matches: matches.get('E') ?? [],
    classificationTables: tables.map(t => ({ ...t, matches: matches.get(t.id) ?? [] })),
  });
}

/** Équipes par emplacement, sans les exempts : placement strict, ordre d'entrée */
const placementOrder = (teams: TeamRow[]) => teams.map(t => t.id);

describe('XML d’équipes : structure de l’export réel de Tarbes (ADR-0046)', () => {
  const fixture = readFileSync(
    join(__dirname, '__fixtures__', 'SH_M17-equipe-tableaux-structure.xml'),
    'utf8'
  );

  it('26 équipes, places 1 à 16 : huit suites, tailles, destinations et exempts identiques', () => {
    const xml = teamXml(26, 16);
    // Le réel garde une rencontre non jouée (15e place) : même case
    const expected = structure(fixture.replace(/<Match NonJoue="1"\/>/g, '<Match/>'));
    expect(structure(xml)).toEqual(expected);
  });

  it('<Phases>, PhaseDeTableaux et <Equipe REF RangInitial RangFinal>', () => {
    const xml = teamXml(4);
    expect(xml).toContain('<Phases>');
    expect(xml).toContain('<PhaseDeTableaux PhaseID="PhaseTableaux1" ID="1">');
    expect(xml).toMatch(/<Equipe REF="1" RangInitial="1" RangFinal="1"\/>/);
    expect(xml.indexOf('</Arbitres>')).toBeLessThan(xml.indexOf('<Phases>'));
  });

  it('rencontre : deux <Equipe REF Score Statut Place Cote>, un <Assaut> par relais, cumul des touches', () => {
    const xml = teamXml(4);
    const final = xml.slice(
      xml.indexOf('<Tableau ID="A2"'),
      xml.indexOf('</Tableau>', xml.indexOf('<Tableau ID="A2"'))
    );
    expect(final).toMatch(/<Equipe REF="\d+" Score="45" Statut="V" Place="1" Cote="D"\/>/);
    expect(final).toMatch(/<Equipe REF="\d+" Score="40" Statut="D" Place="2" Cote="G"\/>/);
    expect(final.match(/<Assaut ID=/g)).toHaveLength(9);
    expect(final).toMatch(/<Assaut ID="9">\s*<Tireur REF="\d+" Score="45" Cote="D"\/>/);
  });

  it('exempt : <Equipe REF Statut="V" Place> face à une <Equipe/> vide', () => {
    const xml = teamXml(26, 16);
    const a32 = xml.slice(xml.indexOf('<Tableau ID="A32"'), xml.indexOf('</Tableau>'));
    expect(a32).toMatch(/<Match ID="1">\s*<Equipe REF="1" Statut="V" Place="1"\/>\s*<Equipe\/>/);
  });

  it('aucun <TourDePoules> : le tour de poules d’équipes n’est pas exporté (ADR-0046, #2366), même après des poules', () => {
    // Épreuve dont la formule a un tour de poules, déjà joué : seul le tableau est écrit
    const withPools = {
      ...competition,
      settings: {
        formula: { version: 2, phases: [{ kind: 'pool', id: 'pool-1' }, { kind: 'tableau' }] },
      },
    } as unknown as Competition;
    const { teams, matches } = playTeams(4);
    const results = teams.map((t, i) => ({ id: t.id, rank: i + 1, name: t.name, fencers: [] }));
    const xml = exportTeamResultsXMLFFE(withPools, results, [], {
      placement: teams.map(t => t.id),
      seeds: teams.map(t => t.id),
      matches: matches.get('E') ?? [],
    });
    expect(xml).toContain('<PhaseDeTableaux');
    expect(xml).not.toContain('TourDePoules');
    expect(xml).not.toContain('<Poule ');
    expect(exportTeamResultsXMLFFE(withPools, results)).not.toContain('TourDePoules');
  });

  it('sans tableau : pas de <Phases> (épreuve sans tableau tiré)', () => {
    const xml = exportTeamResultsXMLFFE(competition, [{ rank: 1, name: 'A', fencers: [] }]);
    expect(xml).not.toContain('<Phases>');
  });
});

// ─── Individuel ─────────────────────────────────────────────────────────────

const mkRanking = (n: number): PoolRanking[] =>
  Array.from({ length: n }, (_, i) => ({
    fencer: {
      id: `f${i + 1}`,
      ref: i + 1,
      firstName: `F${i + 1}`,
      lastName: `L${i + 1}`,
      gender: 'M',
      status: 'Q',
    } as never,
    rank: i + 1,
    victories: 0,
    defeats: 0,
    matchesPlayed: 0,
    touchesScored: 0,
    touchesReceived: 0,
    index: 0,
    ratio: 0,
  }));

function individualXml(n: number, opts: { allPlaces: boolean; thirdPlace: boolean }) {
  const ranking = mkRanking(n);
  const { size, matches } = planTableau(ranking, {
    playAllPositions: opts.allPlaces,
    thirdPlaceMatch: opts.thirdPlace,
  });
  let seed = 7;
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
  const xml = exportResultsXMLFFE(
    { ...competition, isTeamEvent: false } as Competition,
    ranking,
    [],
    undefined,
    updatedMatches,
    undefined,
    undefined,
    opts.allPlaces ? updatedBrackets : undefined
  );
  return { xml, size };
}

const suiteHeads = (xml: string) =>
  structure(xml).filter(l => !l.startsWith('match') && l !== 'exempt');

describe('XML individuel : une suite par tableau (ADR-0046)', () => {
  it('petite finale : suite « Match pour la 3e place », plus de tableau A3', () => {
    const { xml } = individualXml(8, { allPlaces: false, thirdPlace: true });
    expect(xml).not.toContain('ID="A3"');
    expect(suiteHeads(xml)).toEqual([
      'suite SuiteTab_A Tableau principal 3',
      'tableau A8 Tableau de 8 8 → -',
      'tableau A4 Demi-finales 4 → SuiteTab_B',
      'tableau A2 Finale 2 → -',
      'suite SuiteTab_B Match pour la 3e place 1',
      'tableau B2 Troisième place 2 → -',
    ]);
  });

  it('toutes les places, 16 tireurs : tableaux de classement dans l’ordre de création, comme l’export réel', () => {
    const { xml } = individualXml(16, { allPlaces: true, thirdPlace: true });
    expect(suiteHeads(xml).filter(l => l.startsWith('suite'))).toEqual([
      'suite SuiteTab_A Tableau principal 4',
      'suite SuiteTab_B Tableau pour la 9e place 3',
      'suite SuiteTab_C Tableau pour la 13e place 2',
      'suite SuiteTab_D Match pour la 15e place 1',
      'suite SuiteTab_E Match pour la 11e place 1',
      'suite SuiteTab_F Tableau pour la 5e place 2',
      'suite SuiteTab_G Match pour la 7e place 1',
      'suite SuiteTab_H Match pour la 3e place 1',
    ]);
    expect(xml).toContain(
      '<Tableau ID="A16" Titre="Tableau de 16" Taille="16" DestinationDesElimines="SuiteTab_B">'
    );
  });

  it('barrages : premier tableau de la suite principale, de taille double, perdants tirés', () => {
    const { xml, size } = individualXml(27, { allPlaces: true, thirdPlace: true });
    expect(size).toBe(16);
    const heads = suiteHeads(xml);
    expect(heads[1]).toBe('tableau A32 Tableau de 32 32 → SuiteTab_B');
    expect(heads[2]).toMatch(/^tableau A16 Tableau de 16 16 → SuiteTab_/);
    expect(heads).toContain('suite SuiteTab_B Tableau pour la 17e place 4');
  });

  it('layoutSuites : lettres A… Z puis AA', () => {
    const deep = (fp: number, depth: number): ReturnType<typeof individualBracket> => ({
      firstPlace: fp,
      tableaux: [
        { size: 2, matches: [], ...(depth > 0 ? { losers: deep(fp + 1, depth - 1) } : {}) },
      ],
    });
    const suites = layoutSuites(deep(1, 27));
    expect(suites[25].id).toBe('SuiteTab_Z');
    expect(suites[26].id).toBe('SuiteTab_AA');
  });
});

// ─── Code court des rencontres (#2476) : lettres de suite de l'export ───────

describe('code court d’une rencontre d’équipes : lettre de suite de l’export XML (#2476)', () => {
  for (const [n, placesUpTo] of [
    [4, undefined],
    [8, undefined],
    [26, 16],
    [27, undefined],
  ] as const) {
    it(`${n} équipes${placesUpTo ? `, places jusqu’à ${placesUpTo}` : ''}`, () => {
      const { tableau, tables, matches } = playTeams(n, placesUpTo);
      const suites = layoutSuites(teamBracket(mainBracketTable('E', tableau), tables, matches));
      const coder = teamMatchCoder('E', tableau.size, n, { allPlaces: true, placesUpTo });
      const codes = new Set<string>();
      for (const s of suites)
        for (const t of s.tableaux)
          for (const e of t.matches) {
            if (e.kind !== 'match') continue;
            const m = e.match as TeamXmlMatch & { table: string };
            const code = coder({ table: m.table, round: m.round, position: m.position })!;
            const letter = code.match(/^([A-Z]*?)(F|[DQHST]\d+|\d+M\d+)$/)?.[1] || 'A';
            expect(letter, code).toBe(s.id.slice('SuiteTab_'.length));
            codes.add(code);
          }
      // Uniques
      const all = [...matches.values()].flat();
      expect(codes.size).toBe(all.length);
    });
  }

  it('principal de 8 : Q1…Q4, D1, D2, F, petite finale en suite propre', () => {
    const coder = teamMatchCoder('E', 8, 8, {});
    expect(coder({ table: null, round: 4, position: 2 })).toBe('Q3');
    expect(coder({ table: 'E', round: 2, position: 1 })).toBe('D2');
    expect(coder({ table: 'E', round: 1, position: 0 })).toBe('F');
    expect(coder({ table: 'E', round: 1, position: 1 })).toBe('BF');
    expect(coder({ table: null, round: null, position: null })).toBeUndefined();
  });
});
