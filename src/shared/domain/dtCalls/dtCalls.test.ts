/**
 * Registre des appels du DT (docs/adr/0059 §1) : remplacement par arène, retrait par annulation
 * ou acquittement, retrait idempotent.
 */
import { describe, expect, it } from 'vitest';
import {
  dtCallStrips,
  dtCallsOf,
  raiseDtCall,
  removeDtCall,
  type DtCall,
  type DtCallRequest,
} from './dtCalls';

const request = (arenaId: string, competitionId = 'c1'): DtCallRequest => ({
  competitionId,
  arenaId,
  arenaNumber: 1,
  matchNumber: 4,
  reason: 'abandon',
  fencerId: 'f1',
});

describe('appels du DT (ADR-0059 §1)', () => {
  it('un appel porte un identifiant et l’heure injectée', () => {
    const { call, calls } = raiseDtCall([], request('a1'), 1000, 7);
    expect(call).toMatchObject({ id: 'dt-1000-7', timestamp: 1000, arenaId: 'a1' });
    expect(calls).toEqual([call]);
  });

  it('un nouvel appel sur la même arène remplace le précédent ; une autre épreuve non', () => {
    const first = raiseDtCall([], request('a1'), 1000, 1);
    const other = raiseDtCall(first.calls, request('a1', 'c2'), 1500, 2);
    const second = raiseDtCall(other.calls, request('a1'), 2000, 3);
    expect(second.calls.map(c => c.id)).toEqual(['dt-1500-2', 'dt-2000-3']);
  });

  it('annulation ou acquittement : retire l’appel de l’arène', () => {
    const { calls } = raiseDtCall([], request('a1'), 1000, 1);
    const out = removeDtCall(calls, 'c1', 'a1');
    expect(out.removed?.id).toBe('dt-1000-1');
    expect(out.calls).toEqual([]);
  });

  it('retirer un appel absent ne fait rien (idempotent)', () => {
    const { calls } = raiseDtCall([], request('a1'), 1000, 1);
    const once = removeDtCall(calls, 'c1', 'a1');
    const twice = removeDtCall(once.calls, 'c1', 'a1');
    expect(twice.removed).toBeNull();
    expect(twice.calls).toBe(once.calls);
    expect(removeDtCall(calls, 'c2', 'a1')).toEqual({ calls, removed: null });
  });

  it('appels d’une épreuve, du plus ancien au plus récent', () => {
    let calls = raiseDtCall([], request('a2'), 3000, 1).calls;
    calls = raiseDtCall(calls, request('a1'), 1000, 2).calls;
    calls = raiseDtCall(calls, request('a3', 'c2'), 2000, 3).calls;
    expect(dtCallsOf(calls, 'c1').map(c => c.arenaId)).toEqual(['a1', 'a2']);
  });
});

describe('pistes du badge « Appel DT » (ADR-0062 §4)', () => {
  it('numéros croissants, sans doublon, de l’épreuve seule ; piste inconnue omise', () => {
    let calls: DtCall[] = [];
    let seq = 0;
    const add = (arenaId: string, arenaNumber: number | null, competitionId = 'c1') => {
      calls = [
        ...raiseDtCall(calls, { ...request(arenaId, competitionId), arenaNumber }, 1000, ++seq)
          .calls,
      ];
    };
    add('a5', 5);
    add('a2', 2);
    add('a2bis', 2);
    add('ax', null);
    add('a1', 1, 'c2');
    expect(dtCallStrips(calls, 'c1')).toEqual([2, 5]);
    expect(dtCallStrips(calls, 'c2')).toEqual([1]);
    expect(dtCallStrips(calls, 'c3')).toEqual([]);
  });
});
