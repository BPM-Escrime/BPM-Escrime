/**
 * Cellules d'un Kata (docs/adr/0088, 0089 § 3) : ordre déclaré, fautes d'une passe, bulletin rangé
 * sur le règlement.
 */
import { describe, expect, it } from 'vitest';
import {
  kataOrderOf,
  normalizeCellMarks,
  normalizePasses,
  patchFault,
  sameCell,
} from './kataSheet';
import type { CellMark } from './artistic.types';
import type { DeclaredCell } from './choreImport';

const IDS = ['a', 'b', 'c'];
const cells = (...list: [DeclaredCell['form'], boolean][]) =>
  list.map(([form, connected]) => ({ form, connected }));

describe('ordre des formes', () => {
  it('chaque forme une fois : ordre et connexions déclarés, jamais après la dernière', () => {
    expect(kataOrderOf(IDS, cells(['F3', true], ['F1', false], ['F2', true]))).toEqual({
      order: ['c', 'a', 'b'],
      connected: ['c'],
      declared: true,
    });
  });

  it('forme absente, répétée, inconnue ou vide : ordre du règlement, aucune connexion', () => {
    const fallback = { order: IDS, connected: [], declared: false };
    for (const declared of [
      undefined,
      [],
      cells(['F1', true], ['F2', true]),
      cells(['F1', true], ['F1', true], ['F2', false]),
      cells(['F1', true], ['F2', true], ['F6', false]),
      cells(['F1', true], ['F2', true], [null, false]),
      cells(['F1', true], ['F2', true], ['F3', true], ['F1', false]),
    ])
      expect(kataOrderOf(IDS, declared)).toEqual(fallback);
  });
});

describe('saisie d’une passe', () => {
  it('fautes comptées, retirées une à une ; une passe manquée redevient jouée', () => {
    const twice = patchFault(patchFault(null, 'form', 1), 'form', 1);
    expect(twice).toEqual({ faults: { form: 2 } });
    expect(patchFault(patchFault(twice, 'form', -1), 'form', -1)).toEqual({ faults: {} });
    expect(patchFault({ missed: true }, 'posture', 1)).toEqual({ faults: { posture: 1 } });
    expect(patchFault(null, 'form', -1)).toEqual({ faults: {} });
  });

  it('même saisie : absent et null se valent, sans faute et pas notée diffèrent', () => {
    expect(sameCell(undefined, { cellId: 'a', passes: [null], marks: { x: null } })).toBe(true);
    expect(sameCell({ cellId: 'a', passes: [{}] }, { cellId: 'a', passes: [{ faults: {} }] })).toBe(
      true
    );
    expect(sameCell({ cellId: 'a', passes: [{}] }, { cellId: 'a', passes: [null] })).toBe(false);
    expect(
      sameCell({ cellId: 'a', passes: [{ missed: true }] }, { cellId: 'a', passes: [{}] })
    ).toBe(false);
    expect(sameCell({ cellId: 'a', marks: { x: 0 } }, { cellId: 'a' })).toBe(false);
    expect(sameCell({ cellId: 'a', connection: 0 }, { cellId: 'a' })).toBe(false);
  });
});

describe('bulletin rangé sur le règlement', () => {
  const shapes = [
    { cellId: 'a', passCount: 2 },
    { cellId: 'b', passCount: 1 },
  ];

  it('passage 1 : toutes les cellules et passes, fautes connues, rien d’autre', () => {
    const input = [
      { cellId: 'z', passes: [{}] },
      { cellId: 'a', passes: [{ faults: { form: 1, zz: 2, posture: 0 } }, { missed: true }, {}] },
    ];
    expect(normalizePasses(shapes, ['form', 'posture'], input)).toEqual([
      { cellId: 'a', passes: [{ faults: { form: 1 } }, { missed: true }] },
      { cellId: 'b', passes: [null] },
    ]);
  });

  it('passage 2 : critères du règlement, connexion seulement où elle est déclarée', () => {
    const input: CellMark[] = [
      { cellId: 'a', marks: { x: 3, zz: 1 }, connection: -1 },
      { cellId: 'b', marks: {}, connection: 2 },
    ];
    expect(normalizeCellMarks(shapes, ['x'], ['a'], input)).toEqual([
      { cellId: 'a', marks: { x: 3 }, connection: -1 },
      { cellId: 'b', marks: { x: null } },
    ]);
  });
});
