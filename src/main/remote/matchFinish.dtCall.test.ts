/**
 * Fin de match signalée par l'appareil de piste (docs/adr/0059 §1) : exclusion (statut E) et
 * abandon (statut A) lèvent l'appel du DT dans le registre du moteur, identifiants seulement,
 * avec ou sans fenêtre principale.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyDeviceExclusion, proposeAbandonToDT, type MatchFinishContext } from './matchFinish';
import { dtCallHandlers, resetDtCalls } from '../engine/commands/dtCalls';
import type { CommandContext } from '../engine/commands/context';

vi.mock('../mainWindowRef', () => ({ getSharedMainWindow: () => null }));

const ctx = {
  session: { competitionId: 'c1' },
  arenas: new Map([['arena4', { id: 'arena4', number: 4 }]]),
  isTrainingMode: false,
  db: null,
} as unknown as MatchFinishContext;
const match = {
  id: 'm1',
  number: 12,
  fencerA: { id: 'fa', lastName: 'DUPONT', firstName: 'Alice' },
  fencerB: { id: 'fb', lastName: 'MARTIN', firstName: 'Paul' },
} as never;
const list = () => dtCallHandlers.listDtCalls({} as CommandContext, { competitionId: 'c1' });

afterEach(() => resetDtCalls());

describe('appareil de piste : appel du DT (ADR-0059 §1)', () => {
  it('exclusion : appel carton noir sur le tireur fautif', () => {
    applyDeviceExclusion(ctx, 'arena4', match, 'B');
    expect(list()).toEqual([
      expect.objectContaining({
        arenaId: 'arena4',
        arenaNumber: 4,
        matchNumber: 12,
        reason: 'black_card',
        fencerId: 'fb',
      }),
    ]);
    expect(list()[0]).not.toHaveProperty('fencerName');
  });

  it('abandon : appel à confirmer par le DT', () => {
    proposeAbandonToDT(ctx, 'arena4', match, 'A');
    expect(list()).toEqual([expect.objectContaining({ reason: 'abandon', fencerId: 'fa' })]);
  });
});
