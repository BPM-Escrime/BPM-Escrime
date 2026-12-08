// @vitest-environment jsdom
/**
 * Champ « Poule (P3…) » : ouverture de la saisie du prochain match d'une poule, une fois par
 * demande ; fin signalée à la fermeture (enchaînement compris) ou quand l'ouverture est impossible.
 */
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { usePoolOpenNext } from './usePoolOpenNext';

type Props = Parameters<typeof usePoolOpenNext>[0];

const setup = (over: Partial<Props> = {}) => {
  const onDone = vi.fn();
  const base: Props = {
    openNext: { token: 1, onDone },
    editingMatch: null,
    isLocked: false,
    firstPendingIndex: 4,
    openScoreModal: vi.fn(),
    focusFirstScore: vi.fn(),
    ...over,
  };
  const hook = renderHook((p: Props) => usePoolOpenNext(p), { initialProps: base });
  return { ...hook, base, onDone };
};

describe('usePoolOpenNext', () => {
  it('demande : saisie du premier match en attente ouverte, une seule fois par jeton', () => {
    const { base, rerender } = setup();
    expect(base.openScoreModal).toHaveBeenCalledWith(4);
    expect(base.focusFirstScore).toHaveBeenCalled();
    rerender({ ...base, editingMatch: 4 });
    rerender({ ...base, editingMatch: 4, firstPendingIndex: 5 });
    expect(base.openScoreModal).toHaveBeenCalledTimes(1);
  });

  it('fermeture : fin signalée ; enchaînement d’un match à l’autre : pas encore', () => {
    const { base, rerender, onDone } = setup();
    rerender({ ...base, editingMatch: 4 });
    rerender({ ...base, editingMatch: 6 });
    expect(onDone).not.toHaveBeenCalled();
    rerender({ ...base, editingMatch: null });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('poule verrouillée ou sans match en attente : rien d’ouvert, fin signalée', () => {
    const locked = setup({ isLocked: true });
    expect(locked.base.openScoreModal).not.toHaveBeenCalled();
    expect(locked.onDone).toHaveBeenCalledTimes(1);
    const done = setup({ firstPendingIndex: undefined });
    expect(done.base.openScoreModal).not.toHaveBeenCalled();
    expect(done.onDone).toHaveBeenCalledTimes(1);
  });

  it('sans demande : rien ; saisie ouverte autrement puis fermée : pas de fin signalée', () => {
    const { base, rerender, onDone } = setup({ openNext: undefined });
    expect(base.openScoreModal).not.toHaveBeenCalled();
    rerender({ ...base, openNext: undefined, editingMatch: 2 });
    rerender({ ...base, openNext: undefined, editingMatch: null });
    expect(onDone).not.toHaveBeenCalled();
  });
});
