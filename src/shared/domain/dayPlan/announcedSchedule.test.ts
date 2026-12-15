/**
 * Horaire annoncé d'une épreuve (#2702, docs/adr/0079 §3, §9) : extrait de la version publiée,
 * bloc d'une poule, d'un tour, bloc en cours ou suivant d'une piste.
 */
import { describe, it, expect } from 'vitest';
import type { PublishedDayPlan } from '../../types/eventDay';
import {
  announcedPoolBlock,
  announcedPoolStarts,
  announcedRoundBlock,
  announcedScheduleOf,
  announcedStripBlock,
} from './announcedSchedule';

const at = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 12, h, m)).toISOString();
const block = (
  id: string,
  kind: 'pool' | 'tableau',
  index: number,
  strips: number[],
  start: string,
  end: string
) => ({ id, competitionId: id.split(':')[0], kind, index, strips, start, end });

const plan: PublishedDayPlan = {
  dayId: 'd1',
  version: 3,
  publishedAt: at(7, 30),
  publishedBy: 'Compte DT',
  blocks: [
    block('c1:pool:2', 'pool', 2, [2], at(9), at(10)),
    block('c1:pool:1', 'pool', 1, [1], at(9), at(10)),
    block('c1:T8', 'tableau', 8, [1, 2], at(10, 30), at(11)),
    block('c1:T2', 'tableau', 2, [1], at(11, 30), at(11, 45)),
    block('c2:pool:1', 'pool', 1, [3], at(9), at(10)),
  ],
  events: [
    {
      competitionId: 'c1',
      start: at(9),
      poolsEnd: at(10),
      tableauStart: at(10, 30),
      finalAt: at(11, 30),
      end: at(11, 45),
    },
    {
      competitionId: 'c2',
      start: at(9),
      poolsEnd: at(10),
      tableauStart: null,
      finalAt: null,
      end: at(10),
    },
  ],
};

describe('horaire annoncé (docs/adr/0079 §3, §9)', () => {
  it('sans version : null', () => {
    expect(announcedScheduleOf(null, 'c1')).toBeNull();
  });

  it('blocs de l’épreuve seulement, dans l’ordre de leur début ; ni auteur ni autre épreuve', () => {
    const s = announcedScheduleOf(plan, 'c1')!;
    expect(s).toEqual({
      competitionId: 'c1',
      version: 3,
      publishedAt: at(7, 30),
      blocks: [
        { id: 'c1:pool:1', kind: 'pool', index: 1, strips: [1], start: at(9), end: at(10) },
        { id: 'c1:pool:2', kind: 'pool', index: 2, strips: [2], start: at(9), end: at(10) },
        { id: 'c1:T8', kind: 'tableau', index: 8, strips: [1, 2], start: at(10, 30), end: at(11) },
        { id: 'c1:T2', kind: 'tableau', index: 2, strips: [1], start: at(11, 30), end: at(11, 45) },
      ],
      event: {
        start: at(9),
        poolsEnd: at(10),
        tableauStart: at(10, 30),
        finalAt: at(11, 30),
        end: at(11, 45),
      },
    });
    expect(JSON.stringify(s)).not.toContain('Compte DT');
  });

  it('épreuve absente de la version : aucun bloc, pas d’heures', () => {
    expect(announcedScheduleOf(plan, 'c9')).toMatchObject({ blocks: [], event: null });
  });

  it('poule : bloc par rang de numéro (comme le planificateur) ; tour : taille, petite finale avec la finale', () => {
    const s = announcedScheduleOf(plan, 'c1');
    // Poules numérotées 3 et 7 : la 7 est la 2e
    expect(announcedPoolBlock(s, 7, [7, 3])?.id).toBe('c1:pool:2');
    expect(announcedPoolBlock(s, 3, [7, 3])?.id).toBe('c1:pool:1');
    expect(announcedPoolBlock(s, 5, [7, 3])).toBeNull();
    expect(announcedRoundBlock(s, 8)?.start).toBe(at(10, 30));
    expect(announcedRoundBlock(s, 3)?.id).toBe('c1:T2');
    expect(announcedRoundBlock(s, 16)).toBeNull();
    expect(announcedPoolBlock(null, 1, [1])).toBeNull();
    expect(announcedRoundBlock(null, 2)).toBeNull();
  });

  it('piste : bloc en cours, sinon suivant ; plus rien après le dernier', () => {
    const s = announcedScheduleOf(plan, 'c1');
    const t = (h: number, m = 0) => Date.parse(at(h, m));
    expect(announcedStripBlock(s, 1, t(8))?.id).toBe('c1:pool:1');
    expect(announcedStripBlock(s, 1, t(9, 30))?.id).toBe('c1:pool:1');
    expect(announcedStripBlock(s, 1, t(10))?.id).toBe('c1:T8');
    expect(announcedStripBlock(s, 2, t(11))).toBeNull();
    expect(announcedStripBlock(s, 1, t(12))).toBeNull();
    expect(announcedStripBlock(s, 3, t(8))).toBeNull();
    expect(announcedStripBlock(null, 1, t(8))).toBeNull();
  });

  it('début de chaque poule du tour (feuilles imprimées, docs/adr/0064) : par identifiant', () => {
    const s = announcedScheduleOf(plan, 'c1');
    const pools = [
      { id: 'pB', number: 7 },
      { id: 'pA', number: 3 },
    ];
    expect(announcedPoolStarts(s, pools)).toEqual({ pA: at(9), pB: at(9) });
    // Plus de poules que de blocs annoncés : la poule sans bloc n'a pas d'entrée
    expect(
      announcedPoolStarts(s, [
        { id: 'p1', number: 1 },
        { id: 'p2', number: 2 },
        { id: 'p3', number: 3 },
      ])
    ).toEqual({ p1: at(9), p2: at(9) });
    expect(announcedPoolStarts(null, pools)).toEqual({});
  });
});
