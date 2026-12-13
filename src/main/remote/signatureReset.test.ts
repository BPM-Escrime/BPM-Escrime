/**
 * Remise à zéro d'une feuille signée (ADR-0072) : l'avis pool:signatures_reset vide le cache
 * des signatures de la seule poule visée.
 */
import { describe, it, expect } from 'vitest';
import { publishCompetitionEvent } from '../engine/api/events';
import { onPoolSignaturesReset } from './signatureReset';

describe('onPoolSignaturesReset (ADR-0072)', () => {
  it('vide le cache de la poule visée, pas celui des autres poules', () => {
    const cache = new Map<string, Map<string, string>>([
      ['p1', new Map([['f1', 'img']])],
      ['p2', new Map([['f2', 'img']])],
    ]);
    const unsubscribe = onPoolSignaturesReset(cache);
    publishCompetitionEvent({ type: 'pool:signatures_reset', competitionId: 'c', poolId: 'p1' });
    expect(cache.has('p1')).toBe(false);
    expect(cache.has('p2')).toBe(true);
    unsubscribe();
  });

  it('autres avis : cache intact', () => {
    const cache = new Map<string, Map<string, string>>([['p1', new Map([['f1', 'img']])]]);
    const unsubscribe = onPoolSignaturesReset(cache);
    publishCompetitionEvent({ type: 'journal:appended', competitionId: 'c', revision: 3 });
    expect(cache.has('p1')).toBe(true);
    unsubscribe();
  });

  it('ne publie pas pool_signature_updated (pas de push temps réel dans ce lot, ADR-0072)', async () => {
    const { onCompetitionEvent } = await import('../engine/api/events');
    const cache = new Map<string, Map<string, string>>([['p1', new Map([['f1', 'img']])]]);
    const unsubscribe = onPoolSignaturesReset(cache);
    const seen: string[] = [];
    const stop = onCompetitionEvent(e => seen.push(e.type));
    publishCompetitionEvent({ type: 'pool:signatures_reset', competitionId: 'c', poolId: 'p1' });
    stop();
    unsubscribe();
    expect(seen).not.toContain('pool_signature_updated');
  });
});
