// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { Referee } from '../../../shared/types';
import { usePoolReferees } from './usePoolReferees';

const ref = (id: string): Referee =>
  ({ id, firstName: 'F', lastName: id, status: 'checkedIn' }) as unknown as Referee;
const noReferees = { referees: [] as Referee[] };

describe('usePoolReferees (docs/adr/0084 §9)', () => {
  it('garde l’ordre de sélection sans plafond : P puis A1, A2, A3', () => {
    const { result } = renderHook(() => usePoolReferees({ poolId: 'p1', pool: noReferees }));
    act(() => result.current.togglePendingReferee('a'));
    act(() => result.current.togglePendingReferee('b'));
    act(() => result.current.togglePendingReferee('c'));
    act(() => result.current.togglePendingReferee('d'));
    expect(result.current.selection).toEqual([['a', 'b', 'c', 'd']]);
    act(() => result.current.togglePendingReferee('a'));
    expect(result.current.selection).toEqual([['b', 'c', 'd']]);
  });

  it('envoie les arbitres avec leur rôle et leur piste, sans écriture directe en base', () => {
    const onRefereeAssigned = vi.fn();
    const { result } = renderHook(() =>
      usePoolReferees({ poolId: 'p1', pool: noReferees, onRefereeAssigned })
    );
    // Arbitres connus de la poule (pas de liste de l'épreuve hors moteur)
    const withKnown = renderHook(() =>
      usePoolReferees({
        poolId: 'p1',
        pool: {
          referees: [ref('x'), ref('y')],
          refereeRoles: [
            { referee: ref('x'), role: 'P', strip: 0 },
            { referee: ref('y'), role: 'A', strip: 0 },
          ],
        },
        onRefereeAssigned,
      })
    );
    act(() => withKnown.result.current.openRefereeModal());
    act(() => withKnown.result.current.confirmPendingReferees());
    expect(onRefereeAssigned).toHaveBeenCalledWith('p1', [
      { referee: ref('x'), role: 'P', strip: 0 },
      { referee: ref('y'), role: 'A', strip: 0 },
    ]);
    expect(withKnown.result.current.showRefereeModal).toBe(false);
    expect(result.current.showRefereeModal).toBe(false);
  });

  it('poule dédoublée : sélection par piste, son P puis ses A, un arbitre sur une seule piste', () => {
    const onRefereeAssigned = vi.fn();
    const { result } = renderHook(() =>
      usePoolReferees({
        poolId: 'p1',
        pool: {
          referees: [ref('a'), ref('b'), ref('c'), ref('d')],
          refereeRoles: [
            { referee: ref('a'), role: 'P', strip: 0 },
            { referee: ref('b'), role: 'P', strip: 1 },
          ],
        },
        stripCount: 2,
        onRefereeAssigned,
      })
    );
    act(() => result.current.openRefereeModal());
    // Rôles donnés par le moteur : un principal par piste
    expect(result.current.selection).toEqual([['a'], ['b']]);
    act(() => result.current.togglePendingReferee('c'));
    act(() => result.current.setActiveStrip(1));
    act(() => result.current.togglePendingReferee('d'));
    // « c » est déjà sur la piste 0 : pas déplacé sur la piste 1
    act(() => result.current.togglePendingReferee('c'));
    expect(result.current.selection).toEqual([
      ['a', 'c'],
      ['b', 'd'],
    ]);
    act(() => result.current.confirmPendingReferees());
    expect(onRefereeAssigned).toHaveBeenCalledWith('p1', [
      { referee: ref('a'), role: 'P', strip: 0 },
      { referee: ref('c'), role: 'A', strip: 0 },
      { referee: ref('b'), role: 'P', strip: 1 },
      { referee: ref('d'), role: 'A', strip: 1 },
    ]);
  });

  it('relit les rôles du moteur (refereeRoles) et « Aucun arbitre » vide la poule', () => {
    const onRefereeAssigned = vi.fn();
    const entry = (r: Referee, role: 'P' | 'A', strip: number) => ({
      referee: { id: r.id, firstName: r.firstName, lastName: r.lastName },
      role,
      strip,
    });
    const { result } = renderHook(() =>
      usePoolReferees({
        poolId: 'p1',
        pool: {
          referees: [ref('a'), ref('b')],
          refereeRoles: [entry(ref('a'), 'P', 0), entry(ref('b'), 'A', 0)],
        },
        onRefereeAssigned,
      })
    );
    expect(result.current.assignedPicks.map(p => [p.referee.id, p.role])).toEqual([
      ['a', 'P'],
      ['b', 'A'],
    ]);
    act(() => result.current.clearReferees());
    expect(onRefereeAssigned).toHaveBeenCalledWith('p1', []);
    expect(result.current.assignedReferees).toEqual([]);
  });
});
