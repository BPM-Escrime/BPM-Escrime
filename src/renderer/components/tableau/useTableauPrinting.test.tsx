// @vitest-environment jsdom
/**
 * BPM - Escrime - Impressions du tableau (#2602, #2603, docs/adr/0064) : clé de l'arbre (groupe
 * ou « main »), feuilles enregistrées avec leur empreinte, choix par défaut selon l'avancement.
 * Licensed under GPL-3.0
 */
import { describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { Fencer } from '../../../shared/types';
import type { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import {
  tableauMatchSheetDocument,
  type PrintOutput,
  type PrintedDocumentRef,
} from '../../../shared/domain/printing/printFingerprint';
import { indexPrints } from '../../../shared/domain/printing/printStatus';
import type { PrintTracking } from '../../hooks/usePrintTracking';
import type { AnnouncedSchedule } from '../../../shared/types/eventDay';
import { useTableauPrinting } from './useTableauPrinting';

const f = (id: string) => ({ id, lastName: id, firstName: '' }) as unknown as Fencer;
const match = (id: string, round: number, position: number, over: Partial<TableauMatch> = {}) =>
  ({
    id,
    round,
    position,
    fencerA: f(`${id}a`),
    fencerB: f(`${id}b`),
    scoreA: null,
    scoreB: null,
    winner: null,
    isBye: false,
    ...over,
  }) as TableauMatch;

type Recorded = Array<[PrintOutput, readonly PrintedDocumentRef[]]>;
const tracking = (
  printed: PrintedDocumentRef[] = [],
  schedule: AnnouncedSchedule | null = null
) => {
  const calls: Recorded = [];
  const t: PrintTracking = {
    schedule,
    index: indexPrints(printed.map(d => ({ ...d, output: 'print', at: '2026-12-09T08:00:00Z' }))),
    record: vi.fn(async (o: PrintOutput, docs: readonly PrintedDocumentRef[]) => {
      calls.push([o, docs]);
    }),
  };
  return { t, calls };
};

const setup = (matches: TableauMatch[], printTracking?: PrintTracking, group?: string | null) =>
  renderHook(() =>
    useTableauPrinting({
      matches,
      consolationBrackets: [],
      matchCodes: new Map(),
      printPendingOnly: true,
      tableauSize: 8,
      printTracking,
      group,
      competitionTitle: 'Open',
      t: (k: string) => k,
    })
  );

describe('useTableauPrinting — arbre entier', () => {
  it('clé « main » sans tableau séparé, sinon celle du groupe', async () => {
    const ms = [match('m1', 8, 1)];
    for (const [group, key] of [
      [null, 'main'],
      ['F', 'F'],
    ] as const) {
      const { t, calls } = tracking();
      const { result } = setup(ms, t, group);
      await act(async () => {
        await result.current.recordTree('pdf');
      });
      expect(calls).toHaveLength(1);
      expect(calls[0][0]).toBe('pdf');
      expect(calls[0][1]).toEqual([expect.objectContaining({ kind: 'tableauTree', key })]);
    }
  });

  it('arbre sorti : imprimé ; un résultat ensuite : modifié', async () => {
    const ms = [match('m1', 8, 1)];
    const { t, calls } = tracking();
    const { result } = setup(ms, t);
    await act(async () => {
      await result.current.recordTree('print');
    });
    const printed = tracking(calls[0][1] as PrintedDocumentRef[]);
    expect(setup(ms, printed.t).result.current.treeStatus?.state).toBe('printed');
    const played = [match('m1', 8, 1, { scoreA: 15, scoreB: 3, winner: f('m1a') })];
    expect(setup(played, printed.t).result.current.treeStatus?.state).toBe('modified');
  });
});

describe('useTableauPrinting — feuilles de match', () => {
  it('feuilles sorties enregistrées, sans exempt ni tireur manquant', async () => {
    const { t, calls } = tracking();
    const real = match('m1', 8, 1);
    const { result } = setup([real], t);
    await act(async () => {
      await result.current.recordSheets('print', [
        real,
        match('bye', 8, 2, { isBye: true }),
        match('tbd', 4, 1, { fencerB: null }),
      ]);
    });
    expect(calls).toEqual([['print', [tableauMatchSheetDocument({ ...real, code: undefined })]]]);
  });

  it('choix par défaut : tour fini écarté, tour imprimé écarté, filtre coché', () => {
    const t16 = [1, 2].map(p =>
      match(`h${p}`, 8, p, { scoreA: 15, scoreB: 2, winner: f(`h${p}a`) })
    );
    const q = [match('q1', 8, 3), match('q2', 8, 4)];
    const d = [match('d1', 4, 1)];
    const printed = tracking(q.map(m => tableauMatchSheetDocument({ ...m, code: undefined })));
    // Résultats saisis retirés par le réglage du poste : le tour de 8 garde q1, q2 (imprimés)
    const { result } = setup([...t16, ...q, ...d], printed.t);
    const sel = result.current.defaultSheetsSelection();
    expect([...sel.rounds]).toEqual([4]);
    expect(sel.onlyUnprinted).toBe(true);
  });

  it('sans suivi : tours ouverts, filtre décoché', () => {
    const { result } = setup([match('q1', 8, 1), match('d1', 4, 1)]);
    const sel = result.current.defaultSheetsSelection();
    expect([...sel.rounds].sort()).toEqual([4, 8]);
    expect(sel.onlyUnprinted).toBe(false);
  });
});

// Consolante (docs/adr/0078) : « Le PDF du tableau l'imprime »
describe('useTableauPrinting — consolante', () => {
  const plateMatch = match('plate-2-0', 2, 0, {
    fencerA: f('PLATEA'),
    fencerB: f('PLATEB'),
  });
  const setupPlate = (printTracking?: PrintTracking, plateMatches: TableauMatch[] = [plateMatch]) =>
    renderHook(() =>
      useTableauPrinting({
        matches: [match('m1', 8, 1)],
        consolationBrackets: [],
        matchCodes: new Map(),
        printPendingOnly: true,
        tableauSize: 8,
        printTracking,
        competitionTitle: 'Open',
        plate: { title: 'Consolante', matches: plateMatches },
        t: (k: string) => k,
      })
    );

  it('le document d’arbre imprimé contient la consolante et ses matchs', async () => {
    const { result } = setupPlate();
    const html = await result.current.buildTreeHTML('a4');
    expect(html).toContain('Consolante — ');
    expect(html).toContain('PLATEA');
    expect(html).toContain('PLATEB');
  });

  it('sans consolante : le document d’arbre ne la contient pas', async () => {
    const { result } = setup([match('m1', 8, 1)]);
    const html = await result.current.buildTreeHTML('a4');
    expect(html).not.toContain('Consolante');
    expect(html).not.toContain('PLATEA');
  });

  it('un score de la consolante modifie l’arbre déjà imprimé', async () => {
    const { t, calls } = tracking();
    const first = setupPlate(t);
    await act(async () => {
      await first.result.current.recordTree('print');
    });
    const printed = tracking(calls[0][1] as PrintedDocumentRef[]);
    expect(setupPlate(printed.t).result.current.treeStatus?.state).toBe('printed');
    const played = match('plate-2-0', 2, 0, {
      fencerA: f('PLATEA'),
      fencerB: f('PLATEB'),
      scoreA: 15,
      scoreB: 4,
      winner: f('PLATEA'),
    });
    expect(setupPlate(printed.t, [played]).result.current.treeStatus?.state).toBe('modified');
  });
});

// Heure annoncée du tour par le plan publié (docs/adr/0079 §9, docs/adr/0064) : imprimée sur la
// feuille et l'arbre, comprise dans l'empreinte ; une republication qui la change = « à réimprimer »
describe('useTableauPrinting — heure annoncée du tour', () => {
  const schedule = (start: string | null): AnnouncedSchedule | null =>
    start
      ? {
          competitionId: 'c1',
          version: 1,
          publishedAt: '2026-12-15T06:00:00.000Z',
          blocks: [
            { id: 'c1:T8', kind: 'tableau', index: 8, strips: [1], start, end: start },
            { id: 'c1:T2', kind: 'tableau', index: 2, strips: [1], start, end: start },
          ],
          event: null,
        }
      : null;
  const at = (h: number, m: number) => new Date(2026, 11, 15, h, m).toISOString();
  const ms = [match('m1', 8, 1)];

  /** Feuille et arbre imprimés avec l'horaire donné, puis relus avec un autre */
  const printedWith = async (first: AnnouncedSchedule | null) => {
    const { t, calls } = tracking([], first);
    const { result } = setup(ms, t);
    await act(async () => {
      await result.current.recordSheets('print', ms);
      await result.current.recordTree('print');
    });
    return calls.flatMap(c => c[1]) as PrintedDocumentRef[];
  };

  it('même heure : feuille et arbre imprimés ; heure republiée : feuille et arbre modifiés', async () => {
    const docs = await printedWith(schedule(at(10, 0)));
    const same = tracking(docs, schedule(at(10, 0)));
    expect(setup(ms, same.t).result.current.sheetsSummary?.state).toBe('printed');
    expect(setup(ms, same.t).result.current.treeStatus?.state).toBe('printed');
    const moved = tracking(docs, schedule(at(10, 30)));
    expect(setup(ms, moved.t).result.current.sheetsSummary?.state).toBe('modified');
    expect(setup(ms, moved.t).result.current.treeStatus?.state).toBe('modified');
    expect(setup(ms, moved.t).result.current.isSheetPrinted(ms[0])).toBe(false);
  });

  it('première version publiée après impression : feuille et arbre à réimprimer', async () => {
    const docs = await printedWith(null);
    const published = tracking(docs, schedule(at(10, 0)));
    expect(setup(ms, published.t).result.current.sheetsSummary?.state).toBe('modified');
    expect(setup(ms, published.t).result.current.treeStatus?.state).toBe('modified');
  });

  it('sans version publiée : empreinte d’avant le plan publié, feuille imprimée toujours à jour', async () => {
    const docs = await printedWith(null);
    expect(docs).toEqual([
      tableauMatchSheetDocument({ ...ms[0], code: undefined }),
      expect.objectContaining({ kind: 'tableauTree', key: 'main' }),
    ]);
    const none = tracking(docs, null);
    expect(setup(ms, none.t).result.current.sheetsSummary?.state).toBe('printed');
    expect(setup(ms, none.t).result.current.treeStatus?.state).toBe('printed');
  });

  it('heure du tour : bloc du tour du match (petite finale avec la finale) ; tableau principal seulement', () => {
    const { t } = tracking([], schedule(at(10, 0)));
    const third = match('third', 3, 1);
    const { result } = setup([...ms, third], t);
    expect(result.current.announcedStartOf(ms[0])).toBe(at(10, 0));
    expect(result.current.announcedStartOf(third)).toBe(at(10, 0));
    // Match hors tableau principal (tableau de classement) : pas de bloc propre, pas d'heure
    expect(result.current.announcedStartOf(match('placement', 8, 1))).toBeNull();
    // Tour sans bloc annoncé : pas d'heure
    expect(result.current.announcedStartOf(match('m1', 16, 1))).toBeNull();
    // Sans suivi : rien
    expect(setup(ms).result.current.announcedStartOf(ms[0])).toBeNull();
  });
});
