import { describe, expect, it } from 'vitest';
import { isArtisticJournal } from './artisticCompetition';

describe('isArtisticJournal (docs/adr/0088)', () => {
  it('vrai dès qu’un profil est posé, où qu’il soit dans le journal', () => {
    expect(
      isArtisticJournal([
        { type: 'FencerRegistered' },
        { type: 'ArtisticProfileSet' },
        { type: 'ArtisticJuryComposed' },
      ])
    ).toBe(true);
  });

  it('faux pour un journal vide ou sportif', () => {
    expect(isArtisticJournal([])).toBe(false);
    expect(isArtisticJournal([{ type: 'FencerRegistered' }])).toBe(false);
  });
});
