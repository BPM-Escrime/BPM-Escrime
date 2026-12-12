import { describe, expect, it } from 'vitest';
import {
  COMPETITION_COLORS,
  normalizeCompetitionColor,
  pickCompetitionColor,
} from './competitionColor';

describe('normalizeCompetitionColor', () => {
  it('accepte #RRGGBB et le met en majuscules', () => {
    expect(normalizeCompetitionColor('#3b82f6')).toBe('#3B82F6');
    expect(normalizeCompetitionColor(' #10B981 ')).toBe('#10B981');
  });

  it('refuse le reste', () => {
    for (const v of ['', 'red', '#FFF', '#12345G', '3B82F6', '#3B82F6AA', 'url(x)']) {
      expect(normalizeCompetitionColor(v)).toBeNull();
    }
  });
});

describe('pickCompetitionColor', () => {
  it('tire dans la palette, bornes comprises', () => {
    expect(pickCompetitionColor(() => 0)).toBe(COMPETITION_COLORS[0]);
    expect(pickCompetitionColor(() => 0.999999)).toBe(
      COMPETITION_COLORS[COMPETITION_COLORS.length - 1]
    );
    expect(pickCompetitionColor(() => 1)).toBe(COMPETITION_COLORS[COMPETITION_COLORS.length - 1]);
  });

  it('palette en #RRGGBB valides', () => {
    for (const c of COMPETITION_COLORS) expect(normalizeCompetitionColor(c)).toBe(c);
  });
});
