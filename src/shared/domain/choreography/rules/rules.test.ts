/** Contrôles réglementaires d'une chorégraphie (docs/adr/0027 § 7) */
import { describe, expect, it } from 'vitest';
import { addAction, addSequence, emptyChoreography, emptyMove, setMove, addFighter } from '../edit';
import { checkChoreography, phraseDifficulty } from './index';

const duel = (duration: string, opposition: string) => ({
  ...addFighter(addFighter(emptyChoreography('x'))),
  duration,
  opposition,
});

describe('contrôles', () => {
  it('combat chorégraphié : durée et opposition d’un duel', () => {
    expect(checkChoreography(duel('3:00', '2:00'))).toEqual([]);
    const season = '2026-2027';
    expect(checkChoreography(duel('1:00', '10s'))).toEqual([
      { code: 'duration_short', limitSeconds: 120, season },
      { code: 'opposition_low', percent: 60, season },
    ]);
    expect(checkChoreography(duel('5:00', ''))).toEqual([
      { code: 'duration_long', limitSeconds: 240, season },
    ]);
    expect(checkChoreography({ ...duel('1:00', ''), discipline: 'artistic' })).toEqual([]);
    expect(checkChoreography(duel('', ''))).toEqual([]);
  });

  it('partition technique : 6 cellules entre deux saluts', () => {
    let doc = emptyChoreography('x', 'laserTechnical');
    expect(checkChoreography(doc)).toEqual([]);
    doc = addSequence(doc, 'cell');
    expect(checkChoreography(doc).map(w => w.code)).toEqual([
      'cells_count',
      'salute_start',
      'salute_end',
    ]);
    doc = emptyChoreography('x', 'laserTechnical');
    doc = addSequence(doc, 'salute');
    for (let i = 0; i < 6; i++) doc = addSequence(doc, 'cell');
    expect(checkChoreography(addSequence(doc, 'salute'))).toEqual([]);
  });

  it('difficulté : trois actions d’un niveau', () => {
    const s = { type: 'phrase' as const, description: '', actions: [] };
    let seq = addAction(addAction(addAction(s)));
    expect(phraseDifficulty(seq)).toBe('simple');
    for (let i = 0; i < 3; i++) seq = setMove(seq, i, { ...emptyMove(1), level: 'compound' });
    expect(phraseDifficulty(seq)).toBe('compound');
    for (let i = 0; i < 3; i++) seq = setMove(seq, i, { ...emptyMove(1), level: 'advanced' });
    expect(phraseDifficulty(seq)).toBe('advanced');
  });
});
