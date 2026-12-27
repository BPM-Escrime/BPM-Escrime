/**
 * Salve (Sabre Laser, entraînement et Mode Club) : compteur par tireur sur le combat, persisté
 * et renvoyé aux tablettes ; refusé en compétition sans réglage, sans combat, avant le départ ou après la fin
 * du match (règle : shared/domain/arena/salves, docs/adr/0056).
 */
import { describe, it, expect, vi } from 'vitest';
import type { Socket } from 'socket.io';
import { handleArenaControl, type ArenaControlContext } from './arenaControl';

function setup(opts: {
  isTrainingMode: boolean;
  status?: string;
  /** Réglage `laserSalveCompetition` */
  competition?: boolean;
  weapon?: string;
}) {
  const match: Record<string, unknown> = {
    id: 'm1',
    scoreA: 2,
    scoreB: 1,
    status: opts.status ?? 'in_progress',
  };
  const arena = { id: '1', status: 'in_progress', currentMatch: match };
  const persistArenaState = vi.fn();
  const broadcastArenaUpdate = vi.fn();
  const ctx = {
    getArena: () => arena,
    isTrainingMode: opts.isTrainingMode,
    arenaCards: new Map(),
    sessionWeapon: opts.weapon,
    db: { settings: { getSetting: () => opts.competition ?? false } },
    persistArenaState,
    broadcastArenaUpdate,
    logDiag: () => {},
  } as unknown as ArenaControlContext;
  const send = (fencer: string, zones?: string[]) =>
    handleArenaControl(ctx, { id: 's', emit: vi.fn() } as unknown as Socket, {
      arenaId: '1',
      action: 'salve',
      fencer: fencer as 'A' | 'B',
      zones,
    });
  return { match, persistArenaState, broadcastArenaUpdate, send };
}

describe('arena_control salve', () => {
  it('compte une salve pour le tireur A et la renvoie aux tablettes', () => {
    const { match, persistArenaState, broadcastArenaUpdate, send } = setup({
      isTrainingMode: true,
    });
    send('A');
    send('A');
    send('B');
    expect(match.salvesA).toBe(2);
    expect(match.salvesB).toBe(1);
    expect(persistArenaState).toHaveBeenCalledWith('1');
    expect(broadcastArenaUpdate).toHaveBeenLastCalledWith(
      '1',
      expect.objectContaining({ match, scoreA: 2, scoreB: 1 })
    );
  });

  it('garde les zones saisies (A/B/C seulement) pour l’écran d’arène', () => {
    const { match, send } = setup({ isTrainingMode: true });
    send('A', ['B', 'A', 'X', 'C', 'A']);
    expect(match.lastSalve).toEqual({ fencer: 'A', zones: ['B', 'A', 'C', 'A'] });
    send('B');
    expect(match.lastSalve).toEqual({ fencer: 'B', zones: [] });
  });

  it('ne change pas le score', () => {
    const { match, send } = setup({ isTrainingMode: true });
    send('A');
    expect(match.scoreA).toBe(2);
    expect(match.scoreB).toBe(1);
  });

  it('refusé en compétition, réglage éteint', () => {
    const { match, persistArenaState, send } = setup({ isTrainingMode: false });
    send('A');
    expect(match.salvesA).toBeUndefined();
    expect(persistArenaState).not.toHaveBeenCalled();
  });

  it('compté en compétition Sabre Laser quand le réglage est allumé', () => {
    const { match, send } = setup({ isTrainingMode: false, competition: true, weapon: 'L' });
    send('A');
    expect(match.salvesA).toBe(1);
  });

  it('refusé en compétition d’une autre arme, même réglage allumé', () => {
    const { match, send } = setup({ isTrainingMode: false, competition: true, weapon: 'E' });
    send('A');
    expect(match.salvesA).toBeUndefined();
  });

  it('refusé avant le départ du match (docs/adr/0056)', () => {
    const { match, persistArenaState, send } = setup({
      isTrainingMode: true,
      status: 'not_started',
    });
    send('A');
    expect(match.salvesA).toBeUndefined();
    expect(persistArenaState).not.toHaveBeenCalled();
  });

  it('refusé après la fin du match et pour un tireur inconnu', () => {
    const finished = setup({ isTrainingMode: true, status: 'finished' });
    finished.send('A');
    expect(finished.match.salvesA).toBeUndefined();

    const unknown = setup({ isTrainingMode: true });
    unknown.send('X');
    expect(unknown.match.salvesA).toBeUndefined();
    expect(unknown.match.salvesB).toBeUndefined();
  });
});
