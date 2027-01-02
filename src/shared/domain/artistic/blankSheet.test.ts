/**
 * Feuille papier du juge (docs/adr/0128 § 8) : ce que chaque règlement fait noter, et son maximum.
 */
import { describe, expect, it } from 'vitest';
import { programsOf } from './artisticState';
import { blankProgramsOf } from './blankSheet';
import { listArtisticProfiles } from './profiles';
import { rulesScaleOf, scorableOfficialRules } from './rules/rulesScoring';

const scales = [...listArtisticProfiles(), ...scorableOfficialRules().map(r => rulesScaleOf(r))];
const blankOf = (id: string) => {
  const scale = scales.find(s => s.id === id)!;
  return blankProgramsOf({ ...scale, programs: programsOf(scale.scoreFormulaId) });
};
const ids = (marks: readonly { id: string }[]) => marks.map(m => m.id);

describe('feuille papier du juge', () => {
  it('Kata : cellules et passes au passage 1, critères par cellule et connexion au passage 2', () => {
    const [run1, run2] = blankOf('kata-laser-2026-2027-r2');
    expect(run1).toMatchObject({ program: 'run1', criteria: [] });
    expect(run1.phrases).toBeUndefined();
    expect(run1.passes!.cells).toHaveLength(6);
    for (const c of run1.passes!.cells) expect(c).toMatchObject({ max: 12.5, passCount: 6 });
    expect(run1.passes!.faults[0]).toEqual({ id: 'form', points: 1.5 });
    expect(run2).toMatchObject({ program: 'run2', criteria: [] });
    expect(run2.cells!.ids).toEqual(ids(run1.passes!.cells));
    expect(run2.cells!.criteria.map(c => c.max)).toEqual([10, 10, 5]);
    expect(run2.cells!.connectionMax).toBe(2);
  });

  it('Kata sans connexion notée : aucune colonne de connexion', () => {
    expect(blankOf('kata-laser-2026-2027')[1].cells!.connectionMax).toBeNull();
  });

  it('classique : phrases au technique, phrases et critères au libre', () => {
    for (const id of ['classical-ffe-2024-v4.1', 'classical-ffe-v4.1-r2']) {
      const [technique, free] = blankOf(id);
      expect(technique.phrases).toEqual({ kind: 'phrase', criteria: [], max: 10 });
      expect(technique.criteria).toEqual([]);
      expect(free.phrases!.max).toBe(10);
      expect(free.criteria).toHaveLength(6);
      for (const c of free.criteria) expect(c.max).toBe(10);
    }
  });

  it('classique : maximum propre à chaque programme et à chaque critère', () => {
    const [technique, free] = blankProgramsOf({
      scoreFormulaId: 'classical_two_programs',
      programs: ['technique', 'free'],
      artisticCriteria: ['a', 'b'],
      artisticCriterionMax: 20,
      phraseMax: 20,
      phraseMarks: { technique: { max: 15 }, free: { max: 20 } },
      criteria: [
        { id: 'a', max: 5 },
        { id: 'b', max: 20 },
      ],
    });
    expect([technique.phrases!.max, free.phrases!.max]).toEqual([15, 20]);
    expect(free.criteria).toEqual([
      { id: 'a', max: 5 },
      { id: 'b', max: 20 },
    ]);
  });

  it('chorégraphie : critères de chaque phrase, puis de la prestation', () => {
    const [single] = blankOf('choreo-laser-2026-2027-r2');
    expect(single.phrases!.criteria.map(c => c.max)).toEqual([3, 3, 4]);
    expect(single.criteria).toHaveLength(5);
  });

  it('laser publié et /20 : une note par phrase ou par élément, critères au maximum du profil', () => {
    expect(blankOf('laser-asl-ffe-2026-2027')).toMatchObject([
      { program: 'single', phrases: { kind: 'phrase', criteria: [], max: 10 } },
    ]);
    const [art] = blankOf('laser-art-proposal-2026');
    expect(art.phrases).toEqual({ kind: 'element', criteria: [], max: 100 });
    expect(art.criteria.map(c => c.max)).toEqual([3, 3, 3, 3, 3]);
  });

  it('chaque règlement a de quoi noter à chacun de ses programmes', () => {
    for (const { id, scoreFormulaId } of scales) {
      const programs = blankOf(id);
      expect(programs.map(p => p.program)).toEqual(programsOf(scoreFormulaId));
      for (const p of programs) expect(p.phrases ?? p.passes ?? p.cells, id).toBeDefined();
    }
  });
});
