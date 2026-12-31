/**
 * Horaire annoncé sur le réseau (docs/adr/0079 §9) : lecture par le port du moteur, bloc de la
 * piste d'une arène, poule annoncée d'un tireur. Le serveur distant ne calcule rien d'autre
 * que le choix du bloc ; jamais l'heure estimée ni l'heure prévue.
 */
import { describe, it, expect } from 'vitest';
import type { PublishedDayPlan } from '../../shared/types/eventDay';
import { announcedScheduleOf } from '../../shared/domain/dayPlan/announcedSchedule';
import { announcedPoolOfFencer, arenaAnnounced, readSessionAnnounced } from './announced';

const at = (hhmm: string) => new Date(`2026-12-15T${hhmm}:00.000Z`).toISOString();

const PLAN: PublishedDayPlan = {
  dayId: 'd1',
  version: 3,
  publishedAt: at('08:00'),
  publishedBy: 'Compte DT',
  blocks: [
    {
      id: 'c1:pool:1',
      competitionId: 'c1',
      kind: 'pool',
      index: 1,
      strips: [1],
      start: at('09:00'),
      end: at('10:00'),
    },
    {
      id: 'c1:pool:2',
      competitionId: 'c1',
      kind: 'pool',
      index: 2,
      strips: [2, 3],
      start: at('09:30'),
      end: at('10:30'),
    },
    {
      id: 'c1:T16',
      competitionId: 'c1',
      kind: 'tableau',
      index: 16,
      strips: [1, 2],
      start: at('11:00'),
      end: at('12:00'),
    },
    {
      id: 'c1:T2',
      competitionId: 'c1',
      kind: 'tableau',
      index: 2,
      strips: [1],
      start: at('14:00'),
      end: at('14:30'),
    },
    {
      id: 'c2:pool:1',
      competitionId: 'c2',
      kind: 'pool',
      index: 1,
      strips: [4],
      start: at('09:00'),
      end: at('10:00'),
    },
  ],
  events: [
    {
      competitionId: 'c1',
      start: at('09:00'),
      poolsEnd: at('10:30'),
      tableauStart: at('11:00'),
      finalAt: at('14:00'),
      end: at('14:30'),
    },
  ],
};
const SCHEDULE = announcedScheduleOf(PLAN, 'c1')!;

const fakeDb = (plan: PublishedDayPlan | null, dayId: string | null = 'd1') =>
  ({
    eventDays: { getCompetitionDayId: () => dayId },
    daySplits: { list: () => [] },
    dayPlans: { getVersion: () => plan },
  }) as never;

describe('readSessionAnnounced', () => {
  it('lit la dernière version publiée de l’épreuve, sans auteur', () => {
    const s = readSessionAnnounced(fakeDb(PLAN), 'c1', false);
    expect(s).toMatchObject({ competitionId: 'c1', version: 3 });
    expect(s!.blocks.every(b => b.id.startsWith('c1:'))).toBe(true);
    expect(JSON.stringify(s)).not.toMatch(/publishedBy|Compte DT/);
  });
  it('null sans version, hors journée, sans session ou en entraînement', () => {
    expect(readSessionAnnounced(fakeDb(null), 'c1', false)).toBeNull();
    expect(readSessionAnnounced(fakeDb(PLAN, null), 'c1', false)).toBeNull();
    expect(readSessionAnnounced(fakeDb(PLAN), null, false)).toBeNull();
    expect(readSessionAnnounced(fakeDb(PLAN), 'c1', true)).toBeNull();
  });
  it('une lecture qui échoue ne donne aucune heure plutôt qu’une heure fausse', () => {
    const broken = {
      eventDays: {
        getCompetitionDayId: () => {
          throw new Error('base fermée');
        },
      },
    } as never;
    expect(readSessionAnnounced(broken, 'c1', false)).toBeNull();
  });
});

describe('arenaAnnounced : bloc en cours ou suivant de la piste', () => {
  const now = (hhmm: string) => Date.parse(at(hhmm));
  it('piste 2 : sa poule, puis le tour de 16, puis rien de plus tôt que le bloc suivant', () => {
    expect(arenaAnnounced(SCHEDULE, 2, now('08:30'))).toEqual({
      kind: 'pool',
      index: 2,
      start: at('09:30'),
    });
    expect(arenaAnnounced(SCHEDULE, 2, now('10:45'))).toEqual({
      kind: 'tableau',
      index: 16,
      start: at('11:00'),
    });
  });
  it('piste 1 : la finale (index 2) quand tout le reste est passé', () => {
    expect(arenaAnnounced(SCHEDULE, 1, now('12:30'))).toEqual({
      kind: 'tableau',
      index: 2,
      start: at('14:00'),
    });
  });
  it('null : plus de bloc, piste sans bloc, sans horaire, sans numéro', () => {
    expect(arenaAnnounced(SCHEDULE, 1, now('15:00'))).toBeNull();
    expect(arenaAnnounced(SCHEDULE, 9, now('08:00'))).toBeNull();
    expect(arenaAnnounced(null, 1, now('08:00'))).toBeNull();
    expect(arenaAnnounced(SCHEDULE, undefined, now('08:00'))).toBeNull();
  });
  it('un bloc d’une autre épreuve n’apparaît pas (piste 4 appartient à c2)', () => {
    expect(arenaAnnounced(SCHEDULE, 4, now('08:00'))).toBeNull();
  });
});

describe('announcedPoolOfFencer : poule annoncée du tireur', () => {
  const dbOf = (pools: unknown[]) =>
    ({
      getSessionState: () => ({ pools }),
      getPhasesByCompetition: () => [],
      getPoolsByPhase: () => [],
    }) as never;
  const pools = [
    { id: 'p1', number: 1, fencers: [{ id: 'a' }, { id: 'b' }] },
    { id: 'p2', number: 2, fencers: [{ id: 'c' }, { id: 'd' }] },
  ];
  it('numéro, pistes et début du bloc de sa poule', () => {
    expect(announcedPoolOfFencer(dbOf(pools), SCHEDULE, 'c')).toEqual({
      number: 2,
      strips: [2, 3],
      start: at('09:30'),
    });
    expect(announcedPoolOfFencer(dbOf(pools), SCHEDULE, 'a')).toEqual({
      number: 1,
      strips: [1],
      start: at('09:00'),
    });
  });
  it('null : sans horaire, tireur hors poule, poule sans bloc publié, lecture en échec', () => {
    expect(announcedPoolOfFencer(dbOf(pools), null, 'a')).toBeNull();
    expect(announcedPoolOfFencer(dbOf(pools), SCHEDULE, 'zz')).toBeNull();
    const three = [...pools, { id: 'p3', number: 3, fencers: [{ id: 'e' }] }];
    expect(announcedPoolOfFencer(dbOf(three), SCHEDULE, 'e')).toBeNull();
    expect(
      announcedPoolOfFencer(
        {
          getSessionState: () => {
            throw new Error('x');
          },
        } as never,
        SCHEDULE,
        'a'
      )
    ).toBeNull();
  });
});
