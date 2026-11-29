/**
 * Tirage manuel du tableau (docs/adr/0045 amendée le 2026-11-29) : saisie du DT contrôlée avec
 * les blocs du mode ; chaque qualifié dans sa paire ou son groupe, rangs placés et au-delà de
 * drawUpTo à leur place, non classés et ex aequo d'entrée dans leur bloc ; sortie d'un bloc,
 * oubli, doublon refusés ; emplacements rendus comme drawTableau.
 */
import { describe, expect, it } from 'vitest';
import { checkManualDraw, manualDrawBlocks } from './tableauManualDraw';
import { drawTableau, type TableauDrawEntry, type TableauDrawMode } from './tableauDraw';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `f${i + 1}`);
const entries = (n: number): TableauDrawEntry[] =>
  ids(n).map((id, i) => ({ id, entryRank: i + 1 }));
const swap = (list: string[], a: number, b: number) => {
  const out = [...list];
  [out[a - 1], out[b - 1]] = [out[b - 1], out[a - 1]];
  return out;
};
const ok = (r: ReturnType<typeof checkManualDraw>) => {
  if (!r.ok) throw new Error(r.reason);
  return r.result;
};

describe('checkManualDraw : saisie valide par mode', () => {
  it('par paires : chaque paire tirée par le DT ; emplacements comme drawTableau', () => {
    const saisie = ['f2', 'f1', 'f3', 'f4', 'f6', 'f5', 'f8', 'f7'];
    const r = ok(checkManualDraw(entries(8), { mode: 'pairs' }, saisie));
    expect(r.slots).toEqual(saisie);
    expect(r.emplacements).toEqual({ f2: 1, f1: 2, f3: 3, f4: 4, f6: 5, f5: 6, f8: 7, f7: 8 });
    // Le rang d'entrée reste celui du classement
    expect(r.order).toEqual(ids(8));
    expect(r.notes).toEqual({});
  });

  it('strict : seul le placement au rang est admis', () => {
    expect(checkManualDraw(entries(4), { mode: 'strict' }, ids(4)).ok).toBe(true);
    expect(checkManualDraw(entries(4), { mode: 'strict' }, swap(ids(4), 3, 4)).ok).toBe(false);
  });

  it('par groupes : rangs 1 et 2 placés, 3-4, 5-8, 9-16 permutés dans leur groupe', () => {
    expect(checkManualDraw(entries(16), { mode: 'groups' }, swap(ids(16), 5, 8)).ok).toBe(true);
    expect(checkManualDraw(entries(16), { mode: 'groups' }, swap(ids(16), 9, 16)).ok).toBe(true);
    expect(checkManualDraw(entries(16), { mode: 'groups' }, swap(ids(16), 1, 2)).ok).toBe(false);
    expect(checkManualDraw(entries(16), { mode: 'groups' }, swap(ids(16), 3, 5)).ok).toBe(false);
  });

  it('intégral : toute permutation est admise', () => {
    const saisie = [...ids(8)].reverse();
    expect(ok(checkManualDraw(entries(8), { mode: 'random' }, saisie)).slots).toEqual(saisie);
  });

  it('accepte tout tirage de la machine (même blocs) et rend ses emplacements', () => {
    for (const mode of ['strict', 'pairs', 'groups', 'random'] as TableauDrawMode[]) {
      const drawn = drawTableau(entries(13), { mode, seed: 99, heads: 2, upTo: 10 });
      const bounds = mode === 'pairs' ? { heads: 2, upTo: 10 } : {};
      const r = ok(checkManualDraw(entries(13), { mode, ...bounds }, drawn.slots));
      expect(r.emplacements).toEqual(drawn.emplacements);
      expect(r.order).toEqual(drawn.order);
    }
  });
});

describe('checkManualDraw : rangs placés et au-delà de drawUpTo fixes', () => {
  const opts = { mode: 'pairs' as const, heads: 4, upTo: 8 };
  it('paires 5-6 et 7-8 tirées ; rangs 1 à 4 et au-delà de 8 à leur place', () => {
    expect(checkManualDraw(entries(12), opts, swap(swap(ids(12), 5, 6), 7, 8)).ok).toBe(true);
    expect(checkManualDraw(entries(12), opts, swap(ids(12), 1, 2)).ok).toBe(false);
    expect(checkManualDraw(entries(12), opts, swap(ids(12), 4, 5)).ok).toBe(false);
    expect(checkManualDraw(entries(12), opts, swap(ids(12), 9, 10)).ok).toBe(false);
  });
});

describe('checkManualDraw : saisies refusées', () => {
  it('sortie d’un bloc', () => {
    const r = checkManualDraw(entries(8), { mode: 'pairs' }, swap(ids(8), 2, 3));
    expect(r).toMatchObject({ ok: false });
  });
  it('oubli, doublon, qualifié inconnu', () => {
    expect(checkManualDraw(entries(4), { mode: 'random' }, ['f1', 'f2', 'f3'])).toMatchObject({
      ok: false,
      reason: expect.stringContaining('oublié'),
    });
    expect(checkManualDraw(entries(4), { mode: 'random' }, ['f1', 'f2', 'f3', 'f3'])).toMatchObject(
      { ok: false, reason: expect.stringContaining('répété') }
    );
    expect(checkManualDraw(entries(4), { mode: 'random' }, ['f1', 'f2', 'f3', 'x'])).toMatchObject({
      ok: false,
      reason: expect.stringContaining('inconnu'),
    });
  });
});

describe('checkManualDraw : non classés et ex aequo d’entrée (tableau au rang d’entrée)', () => {
  const field: TableauDrawEntry[] = [
    { id: 'u', entryRank: null },
    { id: 'b', entryRank: 2 },
    { id: 'a', entryRank: 1 },
    { id: 'c', entryRank: 2 },
    { id: 'v', entryRank: null },
  ];
  it('strict : ex aequo et non classés rangés par le DT dans leur bloc', () => {
    const r = ok(
      checkManualDraw(field, { mode: 'strict', byEntryRank: true }, ['a', 'c', 'b', 'v', 'u'])
    );
    expect(r.order).toEqual(['a', 'c', 'b', 'v', 'u']);
    expect(r.notes).toEqual({ b: 'tie', c: 'tie', u: 'unranked', v: 'unranked' });
  });
  it('un classé ne quitte pas son rang ; un non classé ne passe pas devant un classé', () => {
    const opts = { mode: 'strict' as const, byEntryRank: true };
    expect(checkManualDraw(field, opts, ['b', 'a', 'c', 'u', 'v']).ok).toBe(false);
    expect(checkManualDraw(field, opts, ['a', 'b', 'u', 'c', 'v']).ok).toBe(false);
  });
  it('par paires : ex aequo à cheval sur deux paires, chacun dans une paire qu’il touche', () => {
    const tied: TableauDrawEntry[] = [
      { id: 'r1', entryRank: 1 },
      { id: 'r2', entryRank: 2 },
      { id: 't1', entryRank: 3 },
      { id: 't2', entryRank: 3 },
      { id: 't3', entryRank: 3 },
      { id: 'r6', entryRank: 6 },
    ];
    const opts = { mode: 'pairs' as const, byEntryRank: true };
    const r = ok(checkManualDraw(tied, opts, ['r1', 'r2', 't3', 't1', 'r6', 't2']));
    expect(r.order).toEqual(['r1', 'r2', 't3', 't1', 't2', 'r6']);
    expect(r.emplacements).toMatchObject({ t3: 3, t1: 4, r6: 5, t2: 6 });
    // r6 hors de sa paire (5-6)
    expect(checkManualDraw(tied, opts, ['r1', 'r2', 't1', 'r6', 't2', 't3']).ok).toBe(false);
  });
});

describe('manualDrawBlocks : blocs de la saisie (aperçu, écran)', () => {
  it('par paires : une paire par bloc, emplacements 1 à N couverts', () => {
    expect(manualDrawBlocks(entries(5), { mode: 'pairs' })).toEqual([
      { emplacements: [1, 2], ids: ['f1', 'f2'] },
      { emplacements: [3, 4], ids: ['f3', 'f4'] },
      { emplacements: [5], ids: ['f5'] },
    ]);
  });
  it('ex aequo réunis aux paires qu’ils touchent ; non classés en un bloc', () => {
    const field: TableauDrawEntry[] = [
      { id: 'r1', entryRank: 1 },
      { id: 'r2', entryRank: 2 },
      { id: 't1', entryRank: 3 },
      { id: 't2', entryRank: 3 },
      { id: 't3', entryRank: 3 },
      { id: 'r6', entryRank: 6 },
      { id: 'u1', entryRank: null },
      { id: 'u2', entryRank: null },
    ];
    expect(manualDrawBlocks(field, { mode: 'pairs', byEntryRank: true })).toEqual([
      { emplacements: [1, 2], ids: ['r1', 'r2'] },
      { emplacements: [3, 4, 5, 6], ids: ['t1', 't2', 't3', 'r6'] },
      { emplacements: [7, 8], ids: ['u1', 'u2'] },
    ]);
    expect(manualDrawBlocks(field, { mode: 'strict', byEntryRank: true })).toEqual([
      { emplacements: [1], ids: ['r1'] },
      { emplacements: [2], ids: ['r2'] },
      { emplacements: [3, 4, 5], ids: ['t1', 't2', 't3'] },
      { emplacements: [6], ids: ['r6'] },
      { emplacements: [7, 8], ids: ['u1', 'u2'] },
    ]);
  });
});
