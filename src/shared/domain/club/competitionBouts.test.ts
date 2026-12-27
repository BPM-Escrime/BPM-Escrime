import { describe, expect, it } from 'vitest';
import {
  boutPhase,
  convertMatch,
  convertMatches,
  OPPONENT_WINNER,
  type ImportMatch,
  type ImportSide,
} from './competitionBouts';

const side = (fencerId: string, memberId?: string): ImportSide => ({
  fencerId,
  memberId,
  opponent: { name: `Tireur ${fencerId}`, club: 'Autre club' },
});
const score = (value: number | null, extra = {}) => ({ value, ...extra });
const match = (over: Partial<ImportMatch> = {}): ImportMatch => ({
  id: 'x1',
  phase: 'pool',
  status: 'finished',
  maxScore: 5,
  scoreA: score(5),
  scoreB: score(3),
  sideA: side('fa', 'm1'),
  sideB: side('fb', 'm2'),
  ...over,
});

describe('boutPhase', () => {
  it('poule, tableau avec tour, autre phase telle quelle', () => {
    expect(boutPhase({ phase: 'pool' })).toBe('pool');
    expect(boutPhase({ phase: 'tableau', round: 16 })).toBe('tableau:16');
    expect(boutPhase({ phase: 'tableau' })).toBe('tableau');
    expect(boutPhase({ phase: 'classement' })).toBe('classement');
  });
});

describe('convertMatch', () => {
  it('deux membres : score, vainqueur, phase, durée', () => {
    const r = convertMatch(match({ duration: 120.4, round: undefined }));
    expect(r.bout).toMatchObject({
      sourceMatchId: 'x1',
      memberAId: 'm1',
      memberBId: 'm2',
      opponent: undefined,
      scoreA: 5,
      scoreB: 3,
      winnerId: 'm1',
      phase: 'pool',
      duration: 120,
    });
  });

  it('adversaire hors club : nom libre, victoire de l’adversaire = sentinelle', () => {
    const r = convertMatch(match({ sideB: side('fb'), scoreA: score(2), scoreB: score(5) }));
    expect(r.bout).toMatchObject({
      memberAId: 'm1',
      memberBId: null,
      winnerId: OPPONENT_WINNER,
      opponent: { name: 'Tireur fb', club: 'Autre club' },
    });
  });

  it('côté A hors club : le membre B est le seul côté écrit', () => {
    const r = convertMatch(match({ sideA: side('fa'), scoreA: score(5), scoreB: score(1) }));
    expect(r.bout).toMatchObject({ memberAId: null, memberBId: 'm2', winnerId: OPPONENT_WINNER });
  });

  it('côté A hors club : zones et cartons de A restent vides', () => {
    const r = convertMatch(
      match({
        sideA: side('fa'),
        scoreA: score(5),
        scoreB: score(1),
        touches: [{ fencerId: 'fa', zone: 'A' }],
        cards: [{ fencerId: 'fa', type: 'yellow' }],
      })
    );
    expect(r.bout?.zonesA).toBeUndefined();
    expect(r.bout?.cardsA).toBeUndefined();
  });

  it('égalité : pas de vainqueur', () => {
    expect(convertMatch(match({ scoreA: score(4), scoreB: score(4) })).bout?.winnerId).toBeNull();
  });

  it('zones (Sabre Laser) et cartons du membre seulement, côté hors club à undefined', () => {
    const r = convertMatch(
      match({
        sideB: side('fb'),
        touches: [
          { fencerId: 'fa', zone: 'A' },
          { fencerId: 'fb', zone: 'C' },
          { fencerId: 'fa', zone: 'C' },
          { fencerId: 'fa', zone: 'Z' },
        ],
        cards: [
          { fencerId: 'fa', type: 'yellow' },
          { fencerId: 'fa', type: 'p-red' },
          { fencerId: 'fa', type: 'inconnu' },
          { fencerId: 'fb', type: 'red' },
        ],
      })
    );
    expect(r.bout).toMatchObject({
      zonesA: 'AC',
      zonesB: undefined,
      cardsA: 'JP',
      cardsB: undefined,
    });
  });

  it('match sans touches ni cartons lus : zones et cartons absents (inconnus)', () => {
    const r = convertMatch(match());
    expect(r.bout?.zonesA).toBeUndefined();
    expect(r.bout?.cardsA).toBeUndefined();
  });

  it.each([
    ['bye', match({ sideB: null }), 'bye'],
    ['non terminé', match({ status: 'in_progress' }), 'not_finished'],
    ['score absent', match({ scoreB: null }), 'no_score'],
    ['score non numérique', match({ scoreA: score(null) }), 'no_score'],
    ['forfait', match({ scoreA: score(0, { isForfait: true }) }), 'forfeit'],
    ['abandon', match({ scoreB: score(2, { isAbstention: true }) }), 'forfeit'],
    ['exclusion', match({ scoreB: score(2, { isExclusion: true }) }), 'forfeit'],
    ['aucun membre', match({ sideA: side('fa'), sideB: side('fb') }), 'no_member'],
  ] as const)('écarté : %s', (_n, m, reason) => {
    expect(convertMatch(m)).toEqual({ skipped: reason });
  });
});

describe('convertMatches', () => {
  it('garde les combats retenus et compte les écartés par motif', () => {
    const r = convertMatches([
      match({ id: '1' }),
      match({ id: '2', sideB: null }),
      match({ id: '3', status: 'not_started' }),
      match({ id: '4' }),
    ]);
    expect(r.bouts.map(b => b.sourceMatchId)).toEqual(['1', '4']);
    expect(r.skipped).toMatchObject({ bye: 1, not_finished: 1, forfeit: 0 });
  });
});

describe('salves reprises (docs/adr/0056, amendement)', () => {
  it('garde les salves des seuls côtés membres', () => {
    const r = convertMatch(match({ salvesA: 2, salvesB: 1 }));
    expect(r.bout?.salvesA).toBe(r.bout?.memberAId ? 2 : undefined);
    expect(r.bout?.salvesB).toBe(r.bout?.memberBId ? 1 : undefined);
  });

  it('côté hors club : pas de salves', () => {
    const r = convertMatch(match({ salvesA: 2, salvesB: 1, sideB: side('fb') }));
    expect(r.bout?.salvesA).toBe(2);
    expect(r.bout?.salvesB).toBeUndefined();
  });

  it('valeur hors 0–999 écartée (ADR-0056)', () => {
    const r = convertMatch(match({ salvesA: 1000, salvesB: -1 }));
    expect(r.bout?.salvesA).toBeUndefined();
    expect(r.bout?.salvesB).toBeUndefined();
  });
});
