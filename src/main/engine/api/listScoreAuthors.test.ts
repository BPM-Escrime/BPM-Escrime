// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { DatabaseManager } from '../../../database';
import { Category, Gender, Weapon } from '../../../shared/types';
import { invoke } from './engine';
import type { CommandContext } from '../commands/context';

let db: DatabaseManager;
beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
});
afterEach(() => db.close());

describe('listScoreAuthors (#2477, docs/adr/0108)', () => {
  it('dernière saisie par match ; poste client : identifiant du compte, jamais la session', async () => {
    const c = db.createCompetition({
      title: 'Épée',
      date: new Date('2026-03-07'),
      weapon: Weapon.EPEE,
      gender: Gender.MALE,
      category: Category.SENIOR,
    });
    const score = (matchId: string) => ({
      type: 'ScoreRecorded' as const,
      payload: { matchId, scoreA: 5, scoreB: 2 },
    });
    db.eventLog.append(c.id, [score('m1'), score('m2')] as never, { source: 'screen' });
    db.eventLog.append(c.id, [score('m2')] as never, {
      source: 'station',
      author: 'acc1@session9',
    });
    // Ni identifiant d'arbitre ni adresse : seul un compte de poste client a un nom
    db.eventLog.append(c.id, [score('m3')] as never, { source: 'tablet', author: 'referee-42' });
    const ctx = {
      db,
      emitChange: () => {},
      station: { accounts: { get: (id: string) => (id === 'acc1' ? { login: 'marie' } : null) } },
    } as unknown as CommandContext;
    expect(await invoke(ctx, 'listScoreAuthors', { competitionId: c.id })).toEqual({
      m1: { source: 'screen', name: null },
      m2: { source: 'station', name: 'marie' },
      m3: { source: 'tablet', name: null },
    });
  });
});
