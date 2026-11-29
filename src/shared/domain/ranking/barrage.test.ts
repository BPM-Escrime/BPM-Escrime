/**
 * Barrage des ex aequo (docs/adr/0049) : matchs dans l'ordre FIE (deux ex aequo : un match),
 * classement V/M, TD-TR, TD sans le classement initial, égalité absolue tirée au sort (hasard
 * injecté), coupe à la barre selon l'ordre du barrage, borne d'une entrée directe, grammaire.
 */
import { describe, expect, it } from 'vitest';
import { FencerStatus, MatchStatus, Weapon, type Fencer } from '../../types';
import { buildMatchScores, applyScoreToPool } from '../../utils/poolOrchestration';
import {
  barrageBouts,
  barragePool,
  barrageComplete,
  rankBarrage,
  BARRAGE_MAX_SCORE,
} from './barrage';
import { cutAtBar, tiesIssue } from './advancement';
import { entryShapeIssue } from '../formula/directEntriesIssues';
import { teamFormulaIssues } from '../teams/teamMatchRule';
import { formulaV2, poolRound, tableau } from '../formula/presets/presetBuilders';

const fencer = (id: string, ranking: number): Fencer =>
  ({ id, lastName: id, firstName: '', ranking, status: FencerStatus.CHECKED_IN }) as Fencer;
const now = new Date('2026-12-06T10:00:00Z');

function played(ids: string[], winner: (a: string, b: string) => string) {
  const bouts = barrageBouts(ids).map(([a, b], i) => ({
    matchId: `m${i}`,
    fencerAId: a,
    fencerBId: b,
  }));
  let pool = barragePool({
    barrageId: 'b1',
    fencers: ids.map((id, i) => fencer(id, i + 1)),
    matches: bouts,
    now,
  });
  pool.matches.forEach((m, i) => {
    const aWins = winner(m.fencerA!.id, m.fencerB!.id) === m.fencerA!.id;
    pool = applyScoreToPool(pool, i, buildMatchScores(aWins ? 5 : 2, aWins ? 2 : 5), false);
  });
  return pool;
}

describe('poule de barrage (docs/adr/0049)', () => {
  it('deux ex aequo : un match ; trois : tous contre tous ; 5 touches ; rang d’entrée retiré', () => {
    expect(barrageBouts(['a', 'b'])).toHaveLength(1);
    expect(barrageBouts(['a', 'b', 'c'])).toHaveLength(3);
    const pool = barragePool({
      barrageId: 'b1',
      fencers: [fencer('a', 1), fencer('b', 2)],
      matches: [{ matchId: 'm', fencerAId: 'a', fencerBId: 'b' }],
      now,
    });
    expect(pool.matches[0]).toMatchObject({
      maxScore: BARRAGE_MAX_SCORE,
      status: MatchStatus.NOT_STARTED,
    });
    expect(pool.fencers.every(f => f.ranking === undefined)).toBe(true);
    expect(barrageComplete(pool)).toBe(false);
  });

  it('classement V/M puis TD-TR ; égalité absolue tirée au sort par le hasard injecté', () => {
    const order = rankBarrage(
      played(['a', 'b', 'c'], (x, y) => (x === 'c' || y === 'c' ? 'c' : 'b')),
      () => 0
    );
    expect(order).toEqual({ order: ['c', 'b', 'a'], drawn: false });
    // Cercle a > b > c > a, mêmes scores : égalité absolue
    const circle: Record<string, string> = { a: 'b', b: 'c', c: 'a' };
    const pool = played(['a', 'b', 'c'], (x, y) => (circle[x] === y ? x : y));
    const first = rankBarrage(pool, () => 0);
    const second = rankBarrage(pool, () => 0.99);
    expect(first.drawn).toBe(true);
    expect([...first.order].sort()).toEqual(['a', 'b', 'c']);
    expect(first.order).not.toEqual(second.order);
  });

  it('coupe à la barre en « barrage » : ordre du barrage clos, sinon tous les ex aequo restent', () => {
    const rows = ['a', 'b', 'c', 'd'].map((id, i) => ({
      rank: i < 1 ? 1 : 2,
      fencer: { id, ranking: i + 1 },
    }));
    const open = cutAtBar(rows, 2, 'barrage');
    expect(open.qualified.map(r => r.fencer.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(open.tiedAtBar).toMatchObject({ rank: 2, places: 1 });
    const closed = cutAtBar(rows, 2, 'barrage', undefined, undefined, ['d', 'c', 'b']);
    expect(closed.qualified.map(r => r.fencer.id)).toEqual(['a', 'd']);
    expect(tiesIssue('barrage')).toBeNull();
  });

  it('entrée directe : « ties » d’une phase bornée seulement ; « all » et « draw » refusés', () => {
    expect(
      entryShapeIssue({ from: 'poules', ranks: { from: 1, to: 16 }, ties: 'barrage' })
    ).toBeNull();
    expect(
      entryShapeIssue({ from: 'poules', ranks: { from: 1, to: 16 }, ties: 'initial_ranking' })
    ).toBeNull();
    for (const ties of ['all', 'draw'])
      expect(entryShapeIssue({ from: 'poules', ranks: { from: 1, to: 16 }, ties })).toMatch(
        /initial_ranking ou barrage/
      );
    expect(
      entryShapeIssue({ from: 'initial', ranks: { from: 1, to: 16 }, ties: 'barrage' })
    ).toMatch(/phase avec « ranks.to »/);
    expect(entryShapeIssue({ from: 'poules', ranks: { from: 1 }, ties: 'barrage' })).toMatch(
      /phase avec « ranks.to »/
    );
  });

  it('épreuve par équipes : barrage refusé (team_brick_unsupported)', () => {
    const f = formulaV2([
      poolRound({
        sizeMin: 3,
        sizeMax: 6,
        maxScore: 5,
        qualification: { mode: 'fixed_count', count: 4, ties: 'barrage' },
      }),
      tableau({ maxScore: 45 }),
    ]);
    const codes = teamFormulaIssues(f, { weapon: Weapon.EPEE, isTeamEvent: true }).map(r => r.code);
    expect(codes).toContain('team_brick_unsupported');
  });
});
