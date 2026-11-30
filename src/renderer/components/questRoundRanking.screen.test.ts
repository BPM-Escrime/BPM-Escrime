/**
 * Classement du Tour Quest de l'écran (QuestPhaseView, docs/adr/0051) : la règle de l'exclu suit
 * le réglage reçu ; sans lui, les matchs de l'exclu restent annulés (épreuve d'avant la règle).
 */
import { describe, expect, it, vi } from 'vitest';
import {
  FencerStatus,
  Gender,
  MatchStatus,
  type Fencer,
  type Match,
  type Pool,
} from '../../shared/types';

vi.mock('./PoolView', () => ({ default: () => null }));

import { questRoundRanking } from './QuestPhaseView';

const fencer = (id: string, status = FencerStatus.CHECKED_IN): Fencer =>
  ({ id, lastName: id, firstName: 'T', gender: Gender.MALE, status, ranking: 1 }) as Fencer;
const score = (value: number, victory: boolean) => ({
  value,
  isVictory: victory,
  isAbstention: false,
  isExclusion: false,
  isForfait: false,
});

describe('questRoundRanking (écran du Tour Quest, docs/adr/0051)', () => {
  const a = fencer('a');
  const b = fencer('b');
  const x = fencer('x', FencerStatus.EXCLUDED);
  const matches = [
    { id: 'm1', fencerA: a, fencerB: x, scoreA: score(15, true), scoreB: score(3, false) },
    { id: 'm2', fencerA: a, fencerB: b, scoreA: score(14, false), scoreB: score(15, true) },
  ].map(m => ({ ...m, status: MatchStatus.FINISHED, maxScore: 15 }) as unknown as Match);
  const pool = { id: 'q', fencers: [a, b, x], matches } as unknown as Pool;
  const a$ = (keep: boolean) => questRoundRanking(pool, {}, keep).find(r => r.fencer.id === 'a')!;

  it('réglage vrai : A garde la victoire et les 4 points contre l’exclu', () => {
    expect(a$(true)).toMatchObject({ victories: 1, questPoints: 4 });
  });

  it('réglage faux : match contre l’exclu annulé', () => {
    expect(a$(false)).toMatchObject({ victories: 0, questPoints: 0 });
  });
});
