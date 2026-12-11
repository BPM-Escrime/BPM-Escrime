/**
 * Rang d'entrée (#2673) : un classement absent, nul, négatif ou non fini veut dire « non
 * classé », partout où l'on trie ou départage par rang d'entrée (serpentin des poules,
 * départage des classements de poule, tirage du tableau, coupe à la barre, tableau des
 * équipes, KPI). BellePoule et l'extranet FFE écrivent 0 pour « non classé ».
 */
import { describe, expect, it } from 'vitest';
import { compareEntryRank, entryRankKey, entryRankOf, entryRankValue } from './entryRank';
import { distributeFencersToPoolsSerpentine } from '../pools/poolDistribution';
import { calculatePoolRanking, calculateQuestRoundRanking } from '../pools/poolRanking';
import { drawByEntryRank, sortByEntryRank, tableauDrawNotes } from '../tableau/tableauDraw';
import { cutAtBar } from '../ranking/advancement';
import { placeTeamsInTable } from '../teams/teamBracketService';
import { teamEntryKey } from '../teams/teamEntryRanking';
import { initialRankOf } from '../analytics/competitionKpis';
import type { Team } from '../teams/team.types';
import { FencerStatus, Gender, type Fencer, type Pool } from '../../types';

const fencer = (id: string, ranking: number | undefined): Fencer => ({
  id,
  ref: 0,
  lastName: id.toUpperCase(),
  firstName: 'Test',
  gender: Gender.MALE,
  ...(ranking === undefined ? {} : { ranking }),
  nationality: 'FRA',
  status: FencerStatus.CHECKED_IN,
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

const pool = (fencers: Fencer[]): Pool => ({
  id: 'p1',
  number: 1,
  phaseId: 'ph1',
  fencers,
  matches: [],
  referees: [],
  isComplete: false,
  hasError: false,
  ranking: [],
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

const team = (id: string, ranking: number): Team => ({
  id,
  name: id,
  club: id,
  fencers: [],
  totalPoints: 0,
  ranking,
});

describe('entryRankValue / entryRankOf : une seule lecture du rang d’entrée', () => {
  it.each([
    [1, 1],
    [1001, 1001],
    [0, null],
    [-1, null],
    [Number.NaN, null],
    [Number.POSITIVE_INFINITY, null],
    [undefined, null],
    [null, null],
    ['3', null],
  ])('classement %s → %s', (value, expected) => {
    expect(entryRankValue(value)).toBe(expected);
    expect(entryRankOf({ ranking: value as number })).toBe(expected);
  });

  it('entrant absent : non classé', () => {
    expect(entryRankOf(undefined)).toBeNull();
    expect(entryRankOf(null)).toBeNull();
    expect(entryRankKey({ ranking: 0 })).toBe(Number.POSITIVE_INFINITY);
    expect(entryRankKey({ ranking: 7 })).toBe(7);
  });

  it('comparateur : classés croissants, non classés après, ordre de l’appelant gardé entre eux', () => {
    const list = [
      { id: 'zero', ranking: 0 },
      { id: 'r3', ranking: 3 },
      { id: 'none' },
      { id: 'neg', ranking: -2 },
      { id: 'r1', ranking: 1 },
      { id: 'nan', ranking: Number.NaN },
    ];
    expect([...list].sort(compareEntryRank).map(x => x.id)).toEqual([
      'r1',
      'r3',
      'zero',
      'none',
      'neg',
      'nan',
    ]);
  });
});

describe('serpentin des poules : classé 0 placé comme un non classé', () => {
  const poolsOf = (fs: Fencer[]) => {
    const pools = distributeFencersToPoolsSerpentine(fs, 2, [], [], () => 0);
    return new Map(pools.flatMap((p, i) => p.map(f => [f.id, i] as const)));
  };

  it('le classé 0 n’est pas tête de poule', () => {
    // Ordre d'entrée attendu : b (1), c (2), puis les non classés a (0) et d (sans classement)
    const at = poolsOf([fencer('a', 0), fencer('b', 1), fencer('c', 2), fencer('d', undefined)]);
    // Serpentin sur 2 poules : rangs 1 et 4 ensemble, rangs 2 et 3 ensemble
    expect(at.get('b')).toBe(at.get('d'));
    expect(at.get('c')).toBe(at.get('a'));
    expect(at.get('a')).not.toBe(at.get('b'));
  });

  it('même répartition qu’un tireur sans classement', () => {
    const withZero = poolsOf([fencer('a', 0), fencer('b', 1), fencer('c', 2), fencer('d', 3)]);
    const without = poolsOf([
      fencer('a', undefined),
      fencer('b', 1),
      fencer('c', 2),
      fencer('d', 3),
    ]);
    expect(withZero).toEqual(without);
  });
});

describe('départage d’une poule à égalité parfaite : le classé 0 ne passe pas devant', () => {
  it('classement de poule : classé 3 devant classé 0', () => {
    const r = calculatePoolRanking(pool([fencer('zero', 0), fencer('trois', 3)]));
    expect(r.map(x => x.fencer.id)).toEqual(['trois', 'zero']);
  });

  it('classement de poule Sabre Laser : classé 3 devant classé 0', () => {
    const r = calculateQuestRoundRanking(pool([fencer('zero', 0), fencer('trois', 3)]));
    expect(r.map(x => x.fencer.id)).toEqual(['trois', 'zero']);
  });
});

describe('coupe à la barre « rang d’entrée » (ADR-0040) : 0 vaut rang absent', () => {
  it('le classé 3 passe, le classé 0 reste sous la barre', () => {
    const rows = [
      { rank: 1, fencer: { id: 'zero', ranking: 0, lastName: 'A' } },
      { rank: 1, fencer: { id: 'trois', ranking: 3, lastName: 'B' } },
    ];
    const cut = cutAtBar(rows, 1, 'initial_ranking');
    expect(cut.qualified.map(r => r.fencer.id)).toEqual(['trois']);
  });
});

describe('tirage du tableau et ordre d’entrée (ADR-0045, ADR-0048) : cohérents', () => {
  const fs = [fencer('zero', 0), fencer('deux', 2), fencer('un', 1), fencer('neg', -1)];

  it('tri au rang d’entrée : classés d’abord, 0 et négatif parmi les non classés', () => {
    expect(sortByEntryRank(fs).map(f => f.id)).toEqual(['un', 'deux', 'neg', 'zero']);
  });

  it('ordre d’entrée tiré : 0 tiré au sort avec les non classés', () => {
    const order = drawByEntryRank(fs, () => 0).map(f => f.id);
    expect(order.slice(0, 2)).toEqual(['un', 'deux']);
    expect(new Set(order.slice(2))).toEqual(new Set(['zero', 'neg']));
    expect(
      tableauDrawNotes(
        [
          { id: 'zero', entryRank: 0 },
          { id: 'un', entryRank: 1 },
        ],
        true
      )
    ).toEqual({ zero: 'unranked' });
  });
});

describe('tableau des équipes et rang d’entrée d’équipe : 0 vaut non classée', () => {
  it('placement : l’équipe classée 0 vient après les classées', () => {
    const withZero = placeTeamsInTable([team('zero', 0), team('deux', 2), team('un', 1)], 4);
    const ordered = placeTeamsInTable([team('un', 1), team('deux', 2), team('zero', 0)], 4);
    expect(withZero.map(t => t?.id ?? null)).toEqual(ordered.map(t => t?.id ?? null));
    // Tête 1 en haut de la grille ; l'équipe classée 0 suit les classées, comme au tirage
    expect(withZero[0]?.id).toBe('un');
  });

  it('rang saisi 0 : pas de rang d’entrée', () => {
    expect(teamEntryKey({ ranking: 0, fencers: [] }, 3, () => null)).toBeNull();
  });
});

describe('KPI : classement initial', () => {
  it('le classé 0 est rangé après le classé 3', () => {
    const fs = [fencer('zero', 0), fencer('trois', 3)];
    expect(initialRankOf(fs, 'trois')).toBe(1);
    expect(initialRankOf(fs, 'zero')).toBe(2);
  });
});
