/**
 * Heure injectée dans l'orchestration des poules (docs/adr/0002) : score saisi et forfait
 * datent la poule et le match de l'heure reçue, sans toucher à l'entrée.
 */
import { describe, it, expect } from 'vitest';
import {
  applyFencerForfeit,
  applyScoreToPool,
  buildMatchScores,
  buildPools,
} from './poolOrchestration';
import { FencerStatus, type Fencer } from '../../types';

const at = new Date('2026-01-01T10:00:00Z');
const later = new Date('2026-01-01T11:00:00Z');
const pool = () => {
  let n = 0;
  const fencers = ['a', 'b', 'c'].map(
    (id, i) =>
      ({ id, ref: i + 1, lastName: id, firstName: id, status: FencerStatus.CHECKED_IN }) as Fencer
  );
  return buildPools(fencers, {
    poolMaxScore: 5,
    newId: () => `id-${n++}`,
    now: () => at,
    random: () => 0.5,
  })[0];
};

describe('heure injectée', () => {
  it('applyScoreToPool date la poule et le match', () => {
    const before = pool();
    const after = applyScoreToPool(before, 0, buildMatchScores(5, 2), false, later);
    expect(after.updatedAt).toBe(later);
    expect(after.matches[0].updatedAt).toBe(later);
    expect(before.updatedAt).not.toBe(later);
  });

  it('applyFencerForfeit date la poule et les matchs perdus', () => {
    const before = pool();
    const { pools } = applyFencerForfeit([before], 'a', 'forfait', false, later);
    expect(pools[0].updatedAt).toBe(later);
    const lost = pools[0].matches.filter(m => m.fencerA?.id === 'a' || m.fencerB?.id === 'a');
    expect(lost.length).toBeGreaterThan(0);
    expect(lost.every(m => m.updatedAt === later)).toBe(true);
  });
});
