/**
 * Tableaux de classement d'équipes (docs/adr/0046, « Toutes les places en équipes ») : 4, 8, 16
 * et 27 équipes (exempts), identifiants `-c<première place>`, placement au rang d'entrée,
 * places tirées bornées par placesUpTo, création au fil des résultats, classement final,
 * rencontres dépendantes d'une réouverture.
 */
import { describe, expect, it } from 'vitest';
import { Weapon } from '../../types';
import type { TeamMatchRow, TeamRow } from './team.types';
import { planTeamTableau, type TeamTableauPlan } from './teamTableau';
import {
  classificationMatchId,
  classificationTableId,
  dependentTeamMatches,
  planTeamBracketMatches,
  tableOfMatch,
  teamClassificationTables,
  type TeamBracketMatchState,
} from './teamClassification';
import { teamFinalRanking } from './teamFinalRanking';

const team = (id: string): TeamRow => ({
  id,
  name: id,
  club: id,
  fencers: [1, 2, 3].map(i => ({
    fencerId: `${id}-${i}`,
    fencerLastName: 'N',
    fencerFirstName: 'P',
    teamOrder: i,
    isReserve: false,
  })),
});
const teamsOf = (n: number) => Array.from({ length: n }, (_, i) => team(`T${i + 1}`));
const seedOf = (id: string) => Number(id.slice(1));

type Row = TeamBracketMatchState & { id: string; table: string };

/**
 * Joue le tableau comme le moteur : rencontres créées dès que leurs équipes sont connues, puis
 * jouées ; `upset` : la moins bien classée gagne
 */
function play(
  n: number,
  opts: { allPlaces?: boolean; placesUpTo?: number; upset?: (m: Row) => boolean } = {}
) {
  const teams = teamsOf(n);
  const tableau: TeamTableauPlan = planTeamTableau(teams);
  const seeds = teams.map(t => t.id);
  const rows: Row[] = [];
  const created: string[][] = [];
  const byTable = () => {
    const map = new Map<string, Row[]>();
    for (const r of rows) map.set(r.table, [...(map.get(r.table) ?? []), r]);
    return map;
  };
  for (let guard = 0; guard < 500; guard++) {
    const plans = planTeamBracketMatches('c', tableau, seeds, byTable(), teams, 3, Weapon.EPEE, {
      allPlaces: opts.allPlaces ?? true,
      placesUpTo: opts.placesUpTo,
    });
    created.push(plans.map(p => p.matchId));
    for (const p of plans) {
      rows.push({
        id: p.matchId,
        table: p.table ?? 'c',
        round: p.round,
        position: p.position,
        teamAId: p.teamAId,
        teamBId: p.teamBId,
        status: 'not_started',
        winnerId: null,
      });
    }
    const todo = rows.filter(r => r.status !== 'finished');
    if (todo.length === 0) break;
    for (const r of todo) {
      const [best, worst] =
        seedOf(r.teamAId) < seedOf(r.teamBId) ? [r.teamAId, r.teamBId] : [r.teamBId, r.teamAId];
      r.status = 'finished';
      r.winnerId = opts.upset?.(r) ? worst : best;
    }
  }
  const matches = byTable();
  // Sans « toutes les places », pas de tableau de classement (le moteur ne les lit pas)
  const tables =
    (opts.allPlaces ?? true)
      ? teamClassificationTables('c', tableau, seeds, matches, opts.placesUpTo)
      : [];
  const ranking = teamFinalRanking(
    teams,
    (matches.get('c') ?? []).map(r => ({
      ...r,
      scoreBoutsA: 0,
      scoreBoutsB: 0,
      currentBoutIndex: 0,
      bouts: [],
    })),
    [],
    {
      classification: { tables, matches },
      ...((opts.allPlaces ?? true) && opts.placesUpTo ? { placesUpTo: opts.placesUpTo } : {}),
    }
  );
  return { teams, tableau, rows, tables, ranking, created };
}

const places = (r: ReturnType<typeof play>['ranking']) => r.rows.map(x => x.rank);

describe('identifiants des tableaux de classement (ADR-0046)', () => {
  it('table_id `<épreuve>-c<première place>`, rencontre `-c<place>-t<tour>-<position>`', () => {
    expect(classificationTableId('E', 5)).toBe('E-c5');
    expect(classificationMatchId('E', 9, 4, 2)).toBe('E-c9-t4-2');
    expect(tableOfMatch({ matchId: 'E-c9-t4-2', round: 4, position: 2 })).toBe('E-c9');
    expect(tableOfMatch({ matchId: 'E-t2-0', round: 2, position: 0 })).toBe('E');
    expect(tableOfMatch({ matchId: 'x', table: 'E-c5', round: 1, position: 0 })).toBe('E-c5');
  });
});

describe('4 équipes : petite finale du principal seule (ADR-0046)', () => {
  it('places 1 à 4, petite finale en case t1-1, aucun tableau de classement', () => {
    const { rows, tables, ranking } = play(4);
    expect(tables).toEqual([]);
    expect(rows.map(r => r.id).sort()).toEqual(['c-t1-0', 'c-t1-1', 'c-t2-0', 'c-t2-1']);
    expect(places(ranking)).toEqual([1, 2, 3, 4]);
    expect(ranking.rows.map(r => r.team.id)).toEqual(['T1', 'T2', 'T3', 'T4']);
    expect(ranking.provisional).toBe(false);
  });
});

describe('8 équipes : tableau 5-8 et match pour la 7e place (ADR-0046)', () => {
  it('perdants des quarts : tableau c5 de taille 4 au rang d’entrée, puis c7 de taille 2', () => {
    const { tables, rows, ranking } = play(8);
    expect(tables.map(t => [t.id, t.firstPlace, t.size, t.source])).toEqual([
      ['c-c5', 5, 4, { tableId: 'c', round: 4 }],
      ['c-c7', 7, 2, { tableId: 'c-c5', round: 2 }],
    ]);
    // Rang d'entrée : 5 contre 8, 7 contre 6 (tête de série 1 contre la dernière)
    expect(tables[0].placement).toEqual(['T5', 'T8', 'T7', 'T6']);
    expect(rows.filter(r => r.table === 'c-c5').map(r => r.id)).toEqual([
      'c-c5-t2-0',
      'c-c5-t2-1',
      'c-c5-t1-0',
    ]);
    expect(rows.filter(r => r.table === 'c-c7').map(r => r.id)).toEqual(['c-c7-t1-0']);
    expect(places(ranking)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(ranking.rows.map(r => r.team.id)).toEqual([
      'T1',
      'T2',
      'T3',
      'T4',
      'T5',
      'T6',
      'T7',
      'T8',
    ]);
  });

  it('création au fil des résultats : le tableau 5-8 attend la fin des quarts', () => {
    const { created } = play(8);
    // 1er passage : quarts ; 2e : demi-finales et tableau 5-8 ; 3e : finale, petite finale, c5, c7
    expect(created[0]).toEqual(['c-t4-0', 'c-t4-1', 'c-t4-2', 'c-t4-3']);
    expect(created[1]).toEqual(['c-t2-0', 'c-t2-1', 'c-c5-t2-0', 'c-c5-t2-1']);
    expect([...created[2]].sort()).toEqual(['c-c5-t1-0', 'c-c7-t1-0', 'c-t1-0', 'c-t1-1']);
  });

  it('surprises : places lues dans les tableaux de classement', () => {
    const { ranking } = play(8, { upset: r => r.table === 'c-c5' && r.round === 1 });
    const at = (p: number) => ranking.rows.find(r => r.rank === p)!.team.id;
    expect(at(5)).toBe('T6');
    expect(at(6)).toBe('T5');
  });
});

describe('16 équipes : toutes les places, et bornées (ADR-0046)', () => {
  it('tableaux c9, c13, c15, c11, c5, c7 dans l’ordre de la règle ; places 1 à 16', () => {
    const { tables, ranking } = play(16);
    expect(tables.map(t => t.id)).toEqual(['c-c9', 'c-c13', 'c-c15', 'c-c11', 'c-c5', 'c-c7']);
    expect(places(ranking)).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
    expect(ranking.provisional).toBe(false);
  });

  it('placesUpTo 8 : pas de tableau 9-16 ; perdants du tour de 8 rencontres 9e à 16e, rangs distincts par rang d’entrée (FIE o.98.3)', () => {
    const { tables, ranking, rows } = play(16, { placesUpTo: 8 });
    expect(tables.map(t => t.id)).toEqual(['c-c5', 'c-c7']);
    expect(rows.some(r => r.table.startsWith('c-c9'))).toBe(false);
    expect(places(ranking)).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
    expect(ranking.rows.slice(8).map(r => r.team.id)).toEqual([
      'T9',
      'T10',
      'T11',
      'T12',
      'T13',
      'T14',
      'T15',
      'T16',
    ]);
  });

  it('placesUpTo 4 : petite finale seule', () => {
    const { tables, ranking } = play(16, { placesUpTo: 4 });
    expect(tables).toEqual([]);
    expect(places(ranking).slice(0, 5)).toEqual([1, 2, 3, 4, 5]);
  });

  it('sans « toutes les places » : ni tableau de classement ni petite finale (rejeu à l’identique)', () => {
    const { rows, ranking } = play(16, { allPlaces: false });
    expect(rows.every(r => r.table === 'c')).toBe(true);
    expect(rows.some(r => r.id === 'c-t1-1')).toBe(false);
    expect(places(ranking)).toEqual([1, 2, 3, 3, 5, 5, 5, 5, 9, 9, 9, 9, 9, 9, 9, 9]);
  });
});

describe('27 équipes (tableau de 32, 5 exempts) : exempts des tableaux de classement (ADR-0046)', () => {
  it('perdants du premier tour (11) : tableau c17 de taille 16, têtes de série exemptes ; places 1 à 27', () => {
    const { tables, ranking } = play(27);
    const c17 = tables.find(t => t.id === 'c-c17')!;
    expect(c17.size).toBe(16);
    expect(c17.placement.filter(Boolean)).toHaveLength(11);
    expect(c17.source).toEqual({ tableId: 'c', round: 16 });
    expect(places(ranking)).toEqual(Array.from({ length: 27 }, (_, i) => i + 1));
    expect(ranking.provisional).toBe(false);
    // Tableau d'une seule équipe : exempte, à sa première place, sans rencontre
    const lone = tables.find(t => t.placement.filter(Boolean).length === 1);
    expect(lone).toBeDefined();
  });

  it('placesUpTo 16 : places 17 à 27 par tour atteint, rangs distincts (FIE o.98.3)', () => {
    const { tables, ranking } = play(27, { placesUpTo: 16 });
    expect(tables.some(t => t.firstPlace > 16)).toBe(false);
    expect(places(ranking).slice(16)).toEqual(Array.from({ length: 11 }, (_, i) => i + 17));
    // Par place d'entrée dans le tour : têtes de série d'abord
    const beyond = ranking.rows.slice(16).map(r => Number(r.team.id.slice(1)));
    expect(beyond).toEqual([...beyond].sort((a, b) => a - b));
  });

  it('placesUpTo 4 sur 16 : par tour (quarts 5e à 8e, puis 9e à 16e), puis place d’entrée', () => {
    const { ranking } = play(16, { placesUpTo: 4, upset: m => m.round === 4 && m.position === 0 });
    expect(places(ranking)).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
    // Une équipe éliminée en quart reste devant toutes celles du tour de 8 rencontres
    const quarter = new Set(ranking.rows.slice(4, 8).map(r => r.team.id));
    expect(quarter.size).toBe(4);
    expect(ranking.rows.slice(8).some(r => quarter.has(r.team.id))).toBe(false);
  });
});

describe('placement tiré (docs/adr/0045) : lu tel quel par le classement final', () => {
  it('placement donné : la perdante est lue sur la rencontre réelle', () => {
    const teams = teamsOf(4);
    const placement = ['T1', 'T3', 'T4', 'T2'];
    const m = (id: string, round: number, position: number, a: string, b: string, w: string) =>
      ({
        id,
        round,
        position,
        teamAId: a,
        teamBId: b,
        status: 'finished',
        winnerId: w,
        scoreBoutsA: 0,
        scoreBoutsB: 0,
        currentBoutIndex: 0,
        bouts: [],
      }) as TeamMatchRow;
    const matches = [
      m('c-t2-0', 2, 0, 'T1', 'T3', 'T1'),
      m('c-t2-1', 2, 1, 'T4', 'T2', 'T2'),
      m('c-t1-0', 1, 0, 'T1', 'T2', 'T1'),
    ];
    const r = teamFinalRanking(teams, matches, [], { placement });
    expect(r.rows.map(x => [x.team.id, x.rank])).toEqual([
      ['T1', 1],
      ['T2', 2],
      ['T3', 3],
      ['T4', 3],
    ]);
  });
});

describe('réouverture : rencontres formées par un résultat (ADR-0046)', () => {
  const all = [
    { id: 'c-t2-0', round: 2, position: 0, table: null },
    { id: 'c-t1-0', round: 1, position: 0, table: null },
    { id: 'c-t1-1', round: 1, position: 1, table: null },
    { id: 'c-c5-t2-0', round: 2, position: 0, table: 'c-c5' },
    { id: 'c-c5-t2-1', round: 2, position: 1, table: 'c-c5' },
    { id: 'c-c5-t1-0', round: 1, position: 0, table: 'c-c5' },
    { id: 'c-c7-t1-0', round: 1, position: 0, table: 'c-c7' },
  ];
  const tableOf = (m: (typeof all)[number]) => tableOfMatch({ ...m, matchId: m.id });
  const deps = (round: number, position: number, table: string) =>
    dependentTeamMatches('c', { round, position, table }, all, tableOf).map(m => m.id);

  it('quart du principal : demi-finale suivante et tout le tableau 5-8', () => {
    expect(deps(4, 1, 'c')).toEqual(['c-t2-0', 'c-c5-t2-0', 'c-c5-t2-1', 'c-c5-t1-0']);
  });
  it('demi-finale du principal : finale et petite finale', () => {
    expect(deps(2, 0, 'c')).toEqual(['c-t1-0', 'c-t1-1']);
  });
  it('demi-finale du tableau 5-8 : sa finale et le match pour la 7e place', () => {
    expect(deps(2, 1, 'c-c5')).toEqual(['c-c5-t1-0', 'c-c7-t1-0']);
  });
  it('finale ou petite finale : aucune', () => {
    expect(deps(1, 0, 'c')).toEqual([]);
    expect(deps(1, 1, 'c')).toEqual([]);
  });
});
