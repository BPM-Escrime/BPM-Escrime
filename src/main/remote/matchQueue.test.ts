import { describe, it, expect } from 'vitest';
import { takeFromQueue, uniqueById } from './matchQueue';
import type { ArenaMatch } from '../../shared/types/remote';

const match = (id: string, status = 'not_started', poolId?: string) =>
  ({ id, status, poolId }) as unknown as ArenaMatch;

describe('file de la piste (#2921)', () => {
  it('match choisi retiré de la file, match de tableau remplacé remis en tête', () => {
    const queues = new Map([['arena1', [match('b'), match('c')]]]);
    takeFromQueue(queues, 'arena1', 'b', match('a'));
    expect(queues.get('arena1')?.map(m => m.id)).toEqual(['a', 'c']);
  });

  it('match remplacé terminé ou de poule : non remis', () => {
    for (const replaced of [match('a', 'finished'), match('a', 'not_started', 'p1')]) {
      const queues = new Map([['arena1', [match('b')]]]);
      takeFromQueue(queues, 'arena1', 'b', replaced);
      expect(queues.get('arena1')).toEqual([]);
    }
  });

  it('match choisi hors file : file inchangée', () => {
    const queue = [match('c')];
    const queues = new Map([['arena1', queue]]);
    takeFromQueue(queues, 'arena1', 'b', match('a'));
    expect(queues.get('arena1')).toBe(queue);
  });

  it('liste sans doublon, premier exemplaire gardé', () => {
    const list = uniqueById([match('b', 'in_progress'), match('a'), match('b')]);
    expect(list.map(m => `${m.id}:${m.status}`)).toEqual(['b:in_progress', 'a:not_started']);
  });
});
