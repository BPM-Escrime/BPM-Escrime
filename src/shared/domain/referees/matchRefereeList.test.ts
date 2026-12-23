import { describe, expect, it } from 'vitest';
import { matchRefereeList } from './matchRefereeList';

describe('liste d’arbitres après l’affectation automatique (docs/adr/0084)', () => {
  it('principal puis assistant trouvé ; la vidéo déjà posée reste', () => {
    expect(
      matchRefereeList(
        'p',
        [{ refereeId: 'a', role: 'A' }],
        [
          { refereeId: 'old', role: 'P' },
          { refereeId: 'x', role: 'A' },
          { refereeId: 'v', role: 'V' },
        ]
      )
    ).toEqual([
      { refereeId: 'p', role: 'P' },
      { refereeId: 'a', role: 'A' },
      { refereeId: 'v', role: 'V' },
    ]);
  });

  it('un arbitre n’a jamais deux rôles', () => {
    expect(matchRefereeList('p', [], [{ refereeId: 'p', role: 'A' }])).toEqual([
      { refereeId: 'p', role: 'P' },
    ]);
  });
});
