/**
 * Plan publié de la journée (#2702, docs/adr/0079) : version suivante, convocations déplacées,
 * retard, bandeau « Publier », contrôle d'un déplacement.
 */
import { describe, expect, it } from 'vitest';
import type { PublishedDayPlanBlock } from '../../types/eventDay';
import {
  DEFAULT_LATE_MINUTES,
  blockLateMinutes,
  dayPlanMoves,
  eventLateMinutes,
  lateThresholdMinutes,
  nextPublishedBlocks,
  pinError,
  roundLateMinutes,
  startedAtOf,
  publishSuggested,
  publishedEvents,
  type DraftBlock,
} from './dayPlan';

const MIN = 60_000;
const H9 = Date.parse('2026-12-12T08:00:00.000Z');
const iso = (t: number) => new Date(t).toISOString();

const draft = (id: string, start: number, over: Partial<DraftBlock> = {}): DraftBlock => ({
  id,
  eventId: 'e',
  kind: 'pool',
  index: Number(id.split(':').pop()) || 1,
  strips: [1],
  start,
  end: start + 60 * MIN,
  fixed: false,
  ...over,
});
const published = (id: string, start: number, strips = [1]): PublishedDayPlanBlock => ({
  id,
  competitionId: 'e',
  kind: 'pool',
  index: Number(id.split(':').pop()) || 1,
  strips,
  start: iso(start),
  end: iso(start + 60 * MIN),
});

describe('nextPublishedBlocks', () => {
  it('première version : le brouillon', () => {
    expect(nextPublishedBlocks([draft('e:pool:1', H9)], null, H9)).toEqual([
      published('e:pool:1', H9),
    ]);
  });

  it('bloc commencé : garde l’heure annoncée précédente ; jamais publié : son début réel', () => {
    const prev = [published('e:pool:1', H9)];
    const next = nextPublishedBlocks(
      [
        draft('e:pool:1', H9 + 20 * MIN, { fixed: true, strips: [2] }),
        draft('e:pool:2', H9 + 5 * MIN, { fixed: true }),
      ],
      prev,
      H9 + 30 * MIN
    );
    expect(next.find(b => b.id === 'e:pool:1')).toEqual({ ...prev[0], strips: [2] });
    expect(next.find(b => b.id === 'e:pool:2')?.start).toBe(iso(H9 + 5 * MIN));
  });

  it('bloc commencé jamais publié : début réel donné, sinon celui du brouillon', () => {
    const real = H9 + 3 * MIN;
    const next = nextPublishedBlocks(
      [
        draft('e:pool:1', H9 + 30 * MIN, { fixed: true }),
        draft('e:pool:2', H9 + 30 * MIN, { fixed: true }),
        draft('e:pool:3', H9 + 40 * MIN),
      ],
      null,
      H9 + 30 * MIN,
      new Map([
        ['e:pool:1', real],
        ['e:pool:3', H9],
      ])
    );
    expect(next.find(b => b.id === 'e:pool:1')?.start).toBe(iso(real));
    expect(next.find(b => b.id === 'e:pool:2')?.start).toBe(iso(H9 + 30 * MIN));
    // Bloc à venir : jamais de début réel
    expect(next.find(b => b.id === 'e:pool:3')?.start).toBe(iso(H9 + 40 * MIN));
  });

  it('début réel : premier score saisi des matchs du bloc', () => {
    const r = startedAtOf(
      new Map([
        ['e:pool:1', ['m1', 'm2']],
        ['e:pool:2', ['m3']],
      ]),
      new Map([
        ['m2', H9 + 9 * MIN],
        ['m1', H9 + 4 * MIN],
      ])
    );
    expect(r.get('e:pool:1')).toBe(H9 + 4 * MIN);
    expect(r.has('e:pool:2')).toBe(false);
  });

  it('bloc commencé publié : heure annoncée gardée, pistes réelles (feuille = convocation)', () => {
    const prev = [published('e:pool:1', H9, [1]), published('e:T8', H9 + 90 * MIN)];
    const next = nextPublishedBlocks(
      [
        draft('e:pool:1', H9 + 10 * MIN, { fixed: true, strips: [3] }),
        draft('e:T8', H9 + 100 * MIN, { fixed: true, strips: [] }),
      ],
      prev,
      H9 + 100 * MIN
    );
    expect(next.find(b => b.id === 'e:pool:1')).toEqual({ ...prev[0], strips: [3] });
    // Tour commencé sans piste connue : pistes annoncées gardées
    expect(next.find(b => b.id === 'e:T8')).toEqual(prev[1]);
  });

  it('bloc passé absent du brouillon : gardé ; bloc à venir disparu : retiré', () => {
    const prev = [published('e:pool:1', H9), published('e:pool:9', H9 + 120 * MIN)];
    const next = nextPublishedBlocks([], prev, H9 + 70 * MIN);
    expect(next.map(b => b.id)).toEqual(['e:pool:1']);
  });
});

describe('dayPlanMoves', () => {
  it('début ou pistes changés ; avancées en tête ; pas de limite en minutes', () => {
    const prev = [
      published('e:pool:1', H9),
      published('e:pool:2', H9 + 60 * MIN),
      published('e:pool:3', H9 + 60 * MIN),
    ];
    const next = [
      published('e:pool:1', H9 + 90 * MIN),
      published('e:pool:2', H9 - 120 * MIN),
      published('e:pool:3', H9 + 60 * MIN, [4]),
    ];
    const moves = dayPlanMoves(prev, next);
    expect(moves.map(m => [m.blockId, m.advanced])).toEqual([
      ['e:pool:2', true],
      ['e:pool:3', false],
      ['e:pool:1', false],
    ]);
    expect(moves[1].after.strips).toEqual([4]);
  });

  it('aucune version précédente ou rien de changé : aucune', () => {
    expect(dayPlanMoves(null, [published('e:pool:1', H9)])).toEqual([]);
    expect(dayPlanMoves([published('e:pool:1', H9)], [published('e:pool:1', H9)])).toEqual([]);
  });
});

describe('retard et bandeau', () => {
  it('bloc à venir : sur le début ; commencé : sur la fin ; non publié : null', () => {
    const a = published('e:pool:1', H9);
    expect(blockLateMinutes({ start: H9 + 17 * MIN, end: 0, fixed: false }, a)).toBe(17);
    // Tronqué, jamais arrondi : 14 min 30 s reste sous un seuil de 15 (ADR-0079 §7)
    expect(blockLateMinutes({ start: H9 + 14.5 * MIN, end: 0, fixed: false }, a)).toBe(14);
    expect(blockLateMinutes({ start: H9 - 14.5 * MIN, end: 0, fixed: false }, a)).toBe(-14);
    expect(eventLateMinutes(H9 + 74.5 * MIN, iso(H9 + 60 * MIN))).toBe(14);
    expect(blockLateMinutes({ start: 0, end: H9 + 50 * MIN, fixed: true }, a)).toBe(-10);
    expect(blockLateMinutes({ start: H9, end: H9, fixed: false }, undefined)).toBeNull();
  });

  it('épreuve : fin estimée − fin annoncée', () => {
    expect(eventLateMinutes(H9 + 75 * MIN, iso(H9 + 60 * MIN))).toBe(15);
    expect(eventLateMinutes(null, iso(H9))).toBeNull();
    expect(eventLateMinutes(H9, null)).toBeNull();
  });

  it('seuil : 15 min par défaut, 1 à 120', () => {
    expect(DEFAULT_LATE_MINUTES).toBe(15);
    expect(lateThresholdMinutes(undefined)).toBe(15);
    expect(lateThresholdMinutes(0)).toBe(15);
    expect(lateThresholdMinutes(30)).toBe(30);
  });

  it('« Publier » : plan publié et bloc à venir écarté du seuil, ou non publié', () => {
    const ok = { fixed: false, announcedStart: iso(H9), lateMinutes: 14 };
    expect(publishSuggested([ok], 1, 15)).toBe(false);
    expect(publishSuggested([{ ...ok, lateMinutes: -15 }], 1, 15)).toBe(true);
    expect(publishSuggested([{ ...ok, announcedStart: null, lateMinutes: null }], 1, 15)).toBe(
      true
    );
    expect(publishSuggested([{ ...ok, fixed: true, lateMinutes: 60 }], 1, 15)).toBe(false);
    expect(publishSuggested([{ ...ok, lateMinutes: 60 }], null, 15)).toBe(false);
  });

  it('heures des épreuves déduites des blocs publiés', () => {
    const t = { ...published('e:T2', H9 + 200 * MIN), kind: 'tableau' as const, index: 2 };
    const [e] = publishedEvents([published('e:pool:1', H9), t]);
    expect(e).toEqual({
      competitionId: 'e',
      start: iso(H9),
      poolsEnd: iso(H9 + 60 * MIN),
      tableauStart: iso(H9 + 200 * MIN),
      finalAt: iso(H9 + 200 * MIN),
      end: iso(H9 + 260 * MIN),
    });
  });
});

describe('roundLateMinutes', () => {
  it('tour : le plus grand retard de ses blocs ; poules d’une épreuve ensemble, tableau par tour', () => {
    const b = (id: string, kind: 'pool' | 'tableau', lateMinutes: number | null) => ({
      id,
      competitionId: 'e',
      kind,
      lateMinutes,
    });
    const r = roundLateMinutes([
      b('e:pool:1', 'pool', 5),
      b('e:pool:2', 'pool', 22),
      b('e:pool:3', 'pool', null),
      b('e:T8', 'tableau', -3),
      b('e:T4', 'tableau', null),
    ]);
    expect(r.get('e:pool')).toBe(22);
    expect(r.get('e:T8')).toBe(-3);
    expect(r.get('e:T4')).toBeNull();
  });
});

describe('pinError', () => {
  const pool = { kind: 'pool' as const, strips: [1, 2], fixed: false };
  it('poule : autant de pistes qu’elle en a, distinctes, dans la salle', () => {
    expect(pinError(pool, [3, 4], 6)).toBeNull();
    expect(pinError(pool, [3], 6)).toBe('strips');
    expect(pinError(pool, [3, 3], 6)).toBe('strips');
    expect(pinError(pool, [6, 7], 6)).toBe('strips');
  });
  it('tour : autant de pistes que le bloc ; bloc commencé refusé', () => {
    const t = { kind: 'tableau' as const, strips: [1, 2], fixed: false };
    expect(pinError(t, [3, 4], 4)).toBeNull();
    expect(pinError(t, [3], 4)).toBe('strips');
    expect(pinError(t, [1, 2, 3], 4)).toBe('strips');
    expect(pinError({ ...pool, fixed: true }, [3, 4], 6)).toBe('started');
  });
});
