/**
 * Tirage par paires borné (docs/adr/0045, amendée le 2026-11-28) : `drawHeads`, rangs placés
 * avant les paires (les paires commencent au rang drawHeads + 1) ; `drawUpTo`, dernier rang tiré
 * par paires (placement strict au-delà ; absent : jusqu'au dernier qualifié) ; non classés
 * toujours tirés au sort à la suite.
 */
import { describe, expect, it } from 'vitest';
import { drawBlocks, drawTableau, type TableauDrawEntry } from './tableauDraw';

const entries = (n: number): TableauDrawEntry[] =>
  Array.from({ length: n }, (_, i) => ({ id: `f${i + 1}`, entryRank: i + 1 }));
const SEEDS = [1, 7, 42, 20261128, 4294967295];

describe('drawBlocks : paires bornées par drawHeads et drawUpTo', () => {
  it('sans borne : paires 1-2, 3-4… jusqu’au dernier qualifié (comportement inchangé)', () => {
    expect(drawBlocks('pairs', 6)).toEqual([
      [0, 1],
      [2, 3],
      [4, 5],
    ]);
    expect(drawBlocks('pairs', 6, {})).toEqual(drawBlocks('pairs', 6));
  });

  it('drawHeads = 4 : rangs 1 à 4 placés, paires 5-6, 7-8… (o.102.1)', () => {
    expect(drawBlocks('pairs', 10, { heads: 4 })).toEqual([
      [4, 5],
      [6, 7],
      [8, 9],
    ]);
  });

  it('drawUpTo = 16 : paires jusqu’au rang 16, strict au-delà (o.87.2)', () => {
    const blocks = drawBlocks('pairs', 64, { upTo: 16 });
    expect(blocks).toHaveLength(8);
    expect(blocks[blocks.length - 1]).toEqual([14, 15]);
    expect(blocks.flat().every(k => k < 16)).toBe(true);
  });

  it('drawHeads et drawUpTo ensemble ; paire tronquée par la borne laissée', () => {
    expect(drawBlocks('pairs', 20, { heads: 4, upTo: 9 })).toEqual([
      [4, 5],
      [6, 7],
    ]);
  });

  it('bornes ignorées hors du mode paires', () => {
    expect(drawBlocks('groups', 8, { heads: 4, upTo: 4 })).toEqual(drawBlocks('groups', 8));
    expect(drawBlocks('random', 8, { heads: 4, upTo: 4 })).toEqual(drawBlocks('random', 8));
    expect(drawBlocks('strict', 8, { heads: 4 })).toEqual([]);
  });
});

describe('drawTableau : paires bornées', () => {
  it('drawHeads : les rangs placés gardent leur emplacement, quelle que soit la graine', () => {
    for (const seed of SEEDS) {
      const r = drawTableau(entries(16), { mode: 'pairs', seed, heads: 4 });
      expect(r.slots.slice(0, 4)).toEqual(['f1', 'f2', 'f3', 'f4']);
      // Paires suivantes : 5-6, 7-8… sur leurs deux emplacements
      for (let k = 4; k < 16; k += 2)
        expect(new Set(r.slots.slice(k, k + 2))).toEqual(new Set([`f${k + 1}`, `f${k + 2}`]));
    }
  });

  it('drawUpTo : au-delà, placement strict ; en deçà, paires', () => {
    for (const seed of SEEDS) {
      const r = drawTableau(entries(24), { mode: 'pairs', seed, upTo: 16 });
      for (let k = 16; k < 24; k++) expect(r.slots[k]).toBe(`f${k + 1}`);
      for (let k = 0; k < 16; k += 2)
        expect(new Set(r.slots.slice(k, k + 2))).toEqual(new Set([`f${k + 1}`, `f${k + 2}`]));
    }
    // Au moins une paire permutée sur l’ensemble des graines
    const swapped = SEEDS.some(
      seed => drawTableau(entries(24), { mode: 'pairs', seed, upTo: 16 }).slots[0] !== 'f1'
    );
    expect(swapped).toBe(true);
  });

  it('sans borne : tirage identique à celui d’avant l’amendement (rejeu)', () => {
    for (const seed of SEEDS)
      expect(drawTableau(entries(12), { mode: 'pairs', seed }).slots).toEqual(
        drawTableau(entries(12), { mode: 'pairs', seed, heads: undefined, upTo: undefined }).slots
      );
  });

  it('non classés toujours tirés au sort à la suite des classés (tableau au rang d’entrée)', () => {
    const list: TableauDrawEntry[] = [
      ...entries(4),
      { id: 'u1', entryRank: null },
      { id: 'u2', entryRank: null },
      { id: 'u3', entryRank: null },
    ];
    const orders = new Set<string>();
    for (const seed of SEEDS) {
      const r = drawTableau(list, { mode: 'pairs', seed, heads: 2, upTo: 4, byEntryRank: true });
      expect(r.order.slice(0, 4)).toEqual(['f1', 'f2', 'f3', 'f4']);
      expect(new Set(r.order.slice(4))).toEqual(new Set(['u1', 'u2', 'u3']));
      // Au-delà de drawUpTo : placement strict dans l’ordre tiré des non classés
      expect(r.slots.slice(4)).toEqual(r.order.slice(4));
      expect(r.slots.slice(0, 2)).toEqual(['f1', 'f2']);
      orders.add(r.order.slice(4).join());
      for (const id of ['u1', 'u2', 'u3']) expect(r.notes[id]).toBe('unranked');
    }
    expect(orders.size).toBeGreaterThan(1);
  });
});
