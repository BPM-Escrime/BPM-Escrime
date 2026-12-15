// @vitest-environment jsdom
/**
 * Feuilles de poule telles qu'elles sortent (docs/adr/0064, docs/adr/0079 §9) : l'impression
 * groupée et la carte de chaque poule lisent le même début annoncé, compris dans l'empreinte.
 */
import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { Pool } from '../../../shared/types';
import type { AnnouncedSchedule } from '../../../shared/types/eventDay';
import { poolSheetDocument } from '../../../shared/domain/printing/printFingerprint';
import { usePoolSheetDocuments } from './usePoolSheetDocuments';

const at = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 12, h, m)).toISOString();
const pool = (id: string, number: number, strip: number) =>
  ({
    id,
    number,
    strip,
    fencers: [{ id: `${id}-a` }, { id: `${id}-b` }],
    matches: [{ number: 1, fencerA: { id: `${id}-a` }, fencerB: { id: `${id}-b` } }],
  }) as unknown as Pool;
const pools = [pool('p1', 1, 1), pool('p2', 2, 2)];
const schedule = (start: string): AnnouncedSchedule => ({
  competitionId: 'c1',
  version: 1,
  publishedAt: at(7),
  blocks: [
    { id: 'c1:pool:1', kind: 'pool', index: 1, strips: [1], start, end: at(10) },
    { id: 'c1:pool:2', kind: 'pool', index: 2, strips: [2], start: at(9, 30), end: at(10) },
  ],
  event: null,
});

describe('usePoolSheetDocuments (docs/adr/0079 §9, docs/adr/0064)', () => {
  it('début annoncé de chaque poule, le même pour les cartes et dans l’empreinte des feuilles', () => {
    const { result } = renderHook(() => usePoolSheetDocuments(pools, undefined, schedule(at(9))));
    expect(result.current.announcedStarts).toEqual({ p1: at(9), p2: at(9, 30) });
    expect(result.current.sheetDocument(pools[0])).toEqual(poolSheetDocument(pools[0], 1, at(9)));
    expect(result.current.sheetDocument(pools[0])).not.toEqual(poolSheetDocument(pools[0], 1));
  });

  it('sans version publiée : aucun début, empreinte de la feuille en blanc', () => {
    const { result } = renderHook(() => usePoolSheetDocuments(pools, undefined, null));
    expect(result.current.announcedStarts).toEqual({});
    expect(result.current.sheetDocument(pools[1])).toEqual(poolSheetDocument(pools[1], 2, null));
  });

  it('republication qui déplace la poule : empreinte changée, feuille à réimprimer', () => {
    const { result, rerender } = renderHook(({ s }) => usePoolSheetDocuments(pools, undefined, s), {
      initialProps: { s: schedule(at(9)) },
    });
    const before = result.current.sheetDocument(pools[0]).fingerprint;
    rerender({ s: schedule(at(9, 15)) });
    expect(result.current.announcedStarts.p1).toBe(at(9, 15));
    expect(result.current.sheetDocument(pools[0]).fingerprint).not.toBe(before);
  });
});
