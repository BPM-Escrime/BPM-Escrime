/**
 * Poules de niveau par rang (docs/adr/0081, #2798) : répartition pure, tirage, contrôles de la
 * formule (premier tour, relais, binômes), mode expert, aller-retour des opérations.
 */
import { describe, expect, it } from 'vitest';
import { FencerStatus, Gender, Weapon, type Fencer } from '../../types';
import { distributeFencersByRank } from './poolDistribution';
import {
  DEFAULT_POOL_SEPARATION,
  drawPools,
  planPoolMatches,
  separationOfDistribution,
} from './poolDraw';
import { buildPools } from './poolOrchestration';
import type { FormulaV2, PoolRoundPhase, TableauPhase } from '../formula/formulaV2';
import { phaseSettings } from '../formula/formulaV2';
import { formulaV2Issues, applyOperationsV2 } from '../formula/formulaV2Operations';
import { operationsBetweenV2 } from '../formula/formulaV2Diff';
import { formulaNeedsExpert } from '../formula/formulaExpert';
import { teamFormulaIssues } from '../teams/teamMatchRule';

const fencer = (i: number, club = `C${i % 2}`): Fencer =>
  ({
    id: `f${i}`,
    firstName: `P${i}`,
    lastName: `NOM${i}`,
    gender: Gender.MALE,
    club,
    ranking: i,
    status: FencerStatus.CHECKED_IN,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  }) as Fencer;
const fencers = (n: number) => Array.from({ length: n }, (_, i) => fencer(i + 1));
const ids = (pools: Fencer[][]) => pools.map(p => p.map(f => f.id));
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `f${from + i}`);

describe('distributeFencersByRank (docs/adr/0081)', () => {
  it('blocs de rangs consécutifs, la poule 1 reçoit les meilleurs', () => {
    expect(ids(distributeFencersByRank(fencers(12), 3))).toEqual([
      range(1, 4),
      range(5, 8),
      range(9, 12),
    ]);
  });

  it('poules inégales : les plus grandes en tête (20 en 3 : 7, 7, 6)', () => {
    const pools = distributeFencersByRank(fencers(20), 3);
    expect(pools.map(p => p.length)).toEqual([7, 7, 6]);
    expect(ids(pools)).toEqual([range(1, 7), range(8, 14), range(15, 20)]);
  });

  it('une poule : tout le monde, dans l’ordre', () => {
    expect(ids(distributeFencersByRank(fencers(5), 1))).toEqual([range(1, 5)]);
  });

  it('nombre de poules invalide : aucune poule', () => {
    expect(distributeFencersByRank(fencers(5), 0)).toEqual([]);
    expect(distributeFencersByRank(fencers(5), 1.5)).toEqual([]);
  });

  it('ex aequo : ordre reçu gardé, même à la frontière de deux poules', () => {
    // f4 et f3 ex aequo (rang 3), f4 reçu en premier : f4 reste en poule 1, f3 passe en poule 2
    const tied = [1, 2, 4, 3, 5, 6].map(i => ({ ...fencer(i), ranking: i === 4 ? 3 : i }));
    expect(ids(distributeFencersByRank(tied, 2))).toEqual([
      ['f1', 'f2', 'f4'],
      ['f3', 'f5', 'f6'],
    ]);
  });

  it('ordre reçu respecté (pas de tri par rang d’entrée)', () => {
    const order = [fencer(9), fencer(2), fencer(7), fencer(1), fencer(5), fencer(3)];
    expect(ids(distributeFencersByRank(order, 2))).toEqual([
      ['f9', 'f2', 'f7'],
      ['f1', 'f5', 'f3'],
    ]);
  });
});

describe('tirage « byRank » (docs/adr/0081)', () => {
  const draw = (distribution?: 'byRank', separation = DEFAULT_POOL_SEPARATION) =>
    drawPools(fencers(12), {
      poolCount: 3,
      poolMaxScore: 5,
      separation,
      distribution,
      newId: (() => {
        let n = 0;
        return () => `id-${++n}`;
      })(),
      now: () => new Date(0),
      random: () => 0.5,
    }).map(p => p.fencers.map(f => f.id).sort());

  it('drawPools : blocs, sans séparation par club (deux clubs alternés)', () => {
    expect(draw('byRank')).toEqual([range(1, 4).sort(), range(5, 8).sort(), range(9, 12).sort()]);
    // Serpentin : mêlé
    expect(draw()).not.toEqual(draw('byRank'));
  });

  it('séparation demandée ignorée', () => {
    const club = [
      { key: 'byClub' as const, enabled: true },
      { key: 'byRanking' as const, enabled: true },
    ];
    expect(draw('byRank', club)).toEqual(draw('byRank'));
  });

  it('positions dans la poule et ordre des matchs : ceux du tirage habituel (planPoolMatches)', () => {
    const separation = separationOfDistribution('byRank');
    let n = 0;
    const pools = drawPools(fencers(12), {
      poolCount: 3,
      poolMaxScore: 5,
      separation,
      distribution: 'byRank',
      boutOrder: 'fie',
      newId: () => `m-${++n}`,
      now: () => new Date(0),
      random: () => 0.5,
    });
    const blocks = distributeFencersByRank(fencers(12), 3);
    pools.forEach((p, i) => {
      const plan = planPoolMatches(blocks[i], { separation, boutOrder: 'fie' });
      expect(p.fencers.map(f => f.id)).toEqual(plan.positions.map(f => f.id));
      expect(p.matches.map(m => [m.fencerA!.id, m.fencerB!.id])).toEqual(
        plan.bouts.map(([a, b]) => [plan.positions[a - 1].id, plan.positions[b - 1].id])
      );
      expect(p.matches).toHaveLength((blocks[i].length * (blocks[i].length - 1)) / 2);
    });
  });

  it('separationOfDistribution : classement seul actif, en tête', () => {
    expect(separationOfDistribution('byRank')).toEqual([
      { key: 'byRanking', enabled: true },
      { key: 'byClub', enabled: false },
      { key: 'byRegion', enabled: false },
      { key: 'byNation', enabled: false },
    ]);
    // Critères reçus dans un autre ordre, niveau compris : niveau retiré, classement en tête
    expect(
      separationOfDistribution('byRank', [
        { key: 'byNation', enabled: true },
        { key: 'byRanking', enabled: true },
        { key: 'byLevel', enabled: true },
      ])
    ).toEqual([
      { key: 'byRanking', enabled: true },
      { key: 'byNation', enabled: false },
      { key: 'byClub', enabled: false },
      { key: 'byRegion', enabled: false },
    ]);
  });

  it('buildPools (moteur) : répartition de la formule transmise', () => {
    const pools = buildPools(fencers(10), {
      poolMaxScore: 5,
      round: 2,
      minPerPool: 3,
      maxPerPool: 4,
      distribution: 'byRank',
      separation: DEFAULT_POOL_SEPARATION,
      newId: (() => {
        let n = 0;
        return () => `b-${++n}`;
      })(),
      now: () => new Date(),
      random: Math.random,
    });
    expect(pools.map(p => p.fencers.map(f => f.id).sort())).toEqual([
      range(1, 4).sort(),
      range(5, 7).sort(),
      range(8, 10).sort(),
    ]);
    expect(pools.every(p => p.phaseId === 'phase-pools-r2')).toBe(true);
  });
});

const pool = (id: string, patch: Partial<PoolRoundPhase> = {}): PoolRoundPhase => ({
  kind: 'pool',
  id,
  sizeMin: 5,
  sizeMax: 7,
  maxScore: 5,
  timerSeconds: 180,
  qualification: { mode: 'all' },
  seeding: 'previous_round',
  boutOrder: 'fie',
  ...patch,
});
const tableau = (id: string, patch: Partial<TableauPhase> = {}): TableauPhase => ({
  kind: 'tableau',
  id,
  maxScore: 15,
  timerSeconds: 540,
  thirdPlace: false,
  allPlaces: false,
  ...patch,
});
const formula = (...phases: FormulaV2['phases']): FormulaV2 => ({
  version: 2,
  phases,
  general: {},
});
const remarks = (
  f: FormulaV2,
  scope: Parameters<typeof formulaV2Issues>[1] = { weapon: Weapon.EPEE }
) => formulaV2Issues(f, scope).filter(r => r.code === 'invalid_distribution');

describe('contrôles de formule (docs/adr/0081)', () => {
  it('refusé au premier tour de la formule (ordre d’entrée)', () => {
    const out = remarks(formula(pool('a', { distribution: 'byRank' }), tableau('t')));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ phase: 'pool-0' });
    expect(out[0].message).toMatch(/premier tour/);
  });

  it('admis au 2ᵉ tour et après un tableau arrêté', () => {
    expect(
      remarks(formula(pool('a'), pool('b', { distribution: 'byRank' }), tableau('t')))
    ).toEqual([]);
    expect(
      remarks(
        formula(pool('a'), tableau('arr', { stopAt: 8 }), pool('b', { distribution: 'byRank' }))
      )
    ).toEqual([]);
  });

  it('scission : admis au premier tour d’une branche et de l’épreuve fille (rang hérité)', () => {
    const branchFirst = pool('b1', { distribution: 'byRank' });
    const mother = formula(pool('a'), {
      kind: 'split',
      id: 's',
      criterion: 'rank',
      branches: [
        {
          label: 'A',
          phases: [branchFirst, tableau('ta')],
          take: { mode: 'fixed_count', count: 8 },
        },
        { label: 'B', phases: [tableau('tb')] },
      ],
    });
    expect(remarks(mother)).toEqual([]);
    // Fille : sa formule est celle de la branche, jugée avec `fromSplit`
    const daughter = formula(branchFirst, tableau('ta'));
    expect(remarks(daughter, { weapon: Weapon.EPEE, fromSplit: true })).toEqual([]);
    // Hors scission, la même formule reste refusée ; valeur inconnue refusée même en fille
    expect(remarks(daughter)).toHaveLength(1);
    const bogus = formula(pool('b1', { distribution: 'bogus' as never }), tableau('ta'));
    expect(remarks(bogus, { weapon: Weapon.EPEE, fromSplit: true })).toHaveLength(1);
  });

  it('valeur inconnue : refusée', () => {
    const f = formula(pool('a'), pool('b', { distribution: 'bogus' as never }), tableau('t'));
    expect(remarks(f).map(r => r.message)).toEqual(['tour 2 : répartition inconnue']);
  });

  it('équipes en relais : refusé (team_brick_unsupported)', () => {
    const f = formula(pool('a'), pool('b', { distribution: 'byRank' }), tableau('t'));
    const issues = teamFormulaIssues(f, { weapon: Weapon.EPEE, isTeamEvent: true });
    expect(
      issues.some(r => r.code === 'team_brick_unsupported' && /par rang/.test(r.message))
    ).toBe(true);
  });

  it('entrée en binômes : admis', () => {
    const f: FormulaV2 = {
      ...formula(pool('a'), pool('b', { distribution: 'byRank' }), tableau('t')),
      general: { entry: { kind: 'team', size: 2, levels: ['Débutant', 'Expert'] } },
    };
    expect(formulaV2Issues(f, { weapon: Weapon.CUSTOM })).toEqual([]);
    expect(teamFormulaIssues(f, { weapon: Weapon.CUSTOM })).toEqual([]);
  });

  it('réglage expert', () => {
    expect(formulaNeedsExpert(formula(pool('a'), pool('b'), tableau('t')))).toBe(false);
    expect(
      formulaNeedsExpert(formula(pool('a'), pool('b', { distribution: 'byRank' }), tableau('t')))
    ).toBe(true);
  });

  it('opérations : setPhase byRank, null le retire, aller-retour', () => {
    let n = 0;
    const newId = () => `x-${++n}`;
    const scope = {
      weapon: Weapon.EPEE,
      settings: { formula: formula(pool('a'), pool('b'), tableau('t')) },
    } as never;
    const there = applyOperationsV2(
      scope,
      [{ op: 'setPhase', phase: 'pool-1', settings: { distribution: 'byRank' } }],
      newId
    );
    expect(phaseSettings(there, { kind: 'pool', round: 1 }).distribution).toBe('byRank');
    const base = formula(pool('a'), pool('b'), tableau('t'));
    expect(operationsBetweenV2(base, there)).toEqual([
      { op: 'setPhase', phase: 'pool-1', settings: { distribution: 'byRank' } },
    ]);
    const back = applyOperationsV2(
      { weapon: Weapon.EPEE, settings: { formula: there } } as never,
      [{ op: 'setPhase', phase: 'pool-1', settings: { distribution: null } }],
      newId
    );
    expect(back.phases[1]).not.toHaveProperty('distribution');
  });
});
