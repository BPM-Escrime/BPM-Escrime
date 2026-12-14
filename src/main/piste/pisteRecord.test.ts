/**
 * Créneau OPP2 `software/record` (#1960) : libellé du tableau suivi du code court du match en
 * cours (#2476), absent en poule
 */
import { describe, expect, it } from 'vitest';
import type { ArenaMatch } from '../../shared/types/remote';
import type { Fencer } from '../../shared/types';
import { buildPisteRecord, pisteSlotId } from './pisteRecord';

const f = (id: string) => ({ id, lastName: id, firstName: 'P' }) as Fencer;
const match = {
  id: '8-2',
  round: 8,
  position: 2,
  isTableau: true,
  fencerA: f('a'),
  fencerB: f('b'),
} as unknown as ArenaMatch;
const options = { natSource: 'nation', international: false } as never;

describe('buildPisteRecord : code court (#2476)', () => {
  it('tableau : « Tableau de 8 · Q3 »', () => {
    const rec = buildPisteRecord({
      slot: { participants: [f('a'), f('b')], bouts: [{ match, result: null }] } as never,
      arenaId: 'arena1',
      options,
      matchCode: 'Q3',
    });
    expect(rec.label).toBe('Tableau de 8 · Q3');
  });

  it('sans code : libellé inchangé', () => {
    const rec = buildPisteRecord({
      slot: { participants: [f('a'), f('b')], bouts: [{ match, result: null }] } as never,
      arenaId: 'arena1',
      options,
    });
    expect(rec.label).toBe('Tableau de 8');
  });
});

describe('buildPisteRecord : poule dédoublée (docs/adr/0074 §8)', () => {
  const poolBout = { ...match, isTableau: false, poolId: 'p1', round: undefined } as ArenaMatch;
  const record = (strip?: number) =>
    buildPisteRecord({
      slot: {
        poolId: 'p1',
        ...(strip !== undefined ? { strip } : {}),
        participants: [f('a'), f('b')],
        bouts: [{ match: poolBout, result: null }],
      } as never,
      competitionId: 'c1',
      arenaId: 'arena4',
      options,
    });

  it('un créneau par série : `pool:<poule>:<piste>`', () => {
    expect(record(4).slotId).toBe(pisteSlotId('c1', 'pool:p1:4'));
    expect(record(5).slotId).not.toBe(record(4).slotId);
  });

  it('poule ordinaire : créneau inchangé', () => {
    expect(record().slotId).toBe(pisteSlotId('c1', 'pool:p1'));
  });
});
