/**
 * Ressources d'une journée (#2474, docs/adr/0111) : priorité des états d'arbitre, piste hors
 * service, arbitres proposés (libre, rattaché, bonne arme).
 */
import { describe, it, expect } from 'vitest';
import { Weapon } from '../../types';
import type { DayReferee, DayStripStatus, DayUnavailability } from '../../types/eventDay';
import { dayResourcesOf, type DayResourceFacts } from './dayResources';

const NOW = Date.parse('2026-12-12T10:00:00.000Z');
const referee = (id: string, weapons: Weapon[] = []) =>
  ({ id, firstName: 'Tom', lastName: id, weapons }) as unknown as DayReferee;
const pause = (dayRefereeId: string, reason: string) =>
  ({
    resource: 'referee',
    dayRefereeId,
    strip: null,
    start: null,
    end: null,
    reason,
  }) as unknown as DayUnavailability;
const strip = (n: number, free: boolean): DayStripStatus => ({
  strip: n,
  free,
  competitionId: free ? null : 'c1',
  competitionTitle: free ? null : 'Épée',
  kind: free ? null : 'pool',
  number: free ? null : 1,
});
const slot = (refereeId: string, over: Partial<DayResourceFacts['fencing'][number]> = {}) => ({
  refereeId,
  name: refereeId,
  eventId: 'c1',
  blockId: 'b',
  certain: true,
  start: NOW - 1000,
  end: NOW + 1000,
  fencesAt: NOW,
  ...over,
});
const facts = (over: Partial<DayResourceFacts> = {}): DayResourceFacts => ({
  now: NOW,
  referees: [],
  assignments: [],
  windows: [],
  fencing: [],
  refereed: [],
  strips: [],
  unrefereed: new Map(),
  weapons: { c1: Weapon.EPEE },
  links: {},
  ...over,
});

describe('dayResourcesOf', () => {
  it('état : occupé, puis absent, en pause, tireur, libre', () => {
    const out = dayResourcesOf(
      facts({
        referees: ['busy', 'gone', 'rest', 'fence', 'free'].map(id => referee(id)),
        assignments: [
          {
            dayRefereeId: 'busy',
            competitionId: 'c1',
            competitionTitle: 'Épée',
            refereeId: 'r',
            kind: 'pool',
            number: 1,
            strip: 1,
          },
        ],
        windows: [pause('busy', 'break'), pause('gone', 'departure'), pause('rest', 'break')],
        fencing: [slot('fence')],
      })
    );
    expect(out.referees.map(r => r.state)).toEqual(['busy', 'absent', 'break', 'fencing', 'free']);
  });

  it('priorité : absent avant pause, pause avant tireur ; occupation servie', () => {
    const out = dayResourcesOf(
      facts({
        referees: [referee('gone'), referee('rest'), referee('busy')],
        assignments: [
          {
            dayRefereeId: 'busy',
            competitionId: 'c1',
            competitionTitle: 'Épée',
            refereeId: 'r',
            kind: 'pool',
            number: 3,
            strip: 2,
          },
        ],
        windows: [pause('gone', 'break'), pause('gone', 'departure'), pause('rest', 'break')],
        fencing: [slot('rest')],
      })
    );
    expect(out.referees.map(r => r.state)).toEqual(['absent', 'break', 'busy']);
    expect(out.referees[2].assignments).toEqual([
      { competitionId: 'c1', competitionTitle: 'Épée', kind: 'pool', number: 3, strip: 2 },
    ]);
  });

  it('matchs arbitrés et dernier passage', () => {
    const out = dayResourcesOf(
      facts({
        referees: [referee('a')],
        refereed: [
          { dayRefereeId: 'a', end: NOW - 1000 },
          { dayRefereeId: 'a', end: null },
        ],
      })
    );
    expect(out.referees[0]).toMatchObject({
      matchesRefereed: 2,
      lastMatchEnd: new Date(NOW - 1000).toISOString(),
    });
  });

  it('candidats : libres, rattachés à l’épreuve, de la bonne arme', () => {
    const out = dayResourcesOf(
      facts({
        referees: [referee('ok', [Weapon.EPEE]), referee('foil', [Weapon.FOIL]), referee('alone')],
        strips: [strip(1, false), strip(2, true)],
        unrefereed: new Map([[1, { poolNumber: 1 }]]),
        links: { c1: { ok: 'r-ok', foil: 'r-foil' } },
      })
    );
    expect(out.strips[0].target?.candidates).toEqual([{ refereeId: 'r-ok', name: 'T. ok' }]);
    expect(out.strips[1].target).toBeNull();
  });

  it('piste fermée par une fenêtre : hors service', () => {
    const window = {
      resource: 'strip',
      strip: 2,
      start: null,
      end: null,
      reason: 'other',
    } as unknown as DayUnavailability;
    const out = dayResourcesOf(facts({ strips: [strip(2, true)], windows: [window] }));
    expect(out.strips[0].state).toBe('out_of_service');
  });

  it('tireur : poule en cours seulement ; ni tableau, ni créneau à venir ou passé', () => {
    const out = dayResourcesOf(
      facts({
        referees: ['pool', 'table', 'later', 'past'].map(id => referee(id)),
        fencing: [
          slot('pool'),
          slot('table', { certain: false }),
          slot('later', { start: NOW + 1, end: NOW + 2 }),
          slot('past', { start: NOW - 2, end: NOW }),
        ],
      })
    );
    expect(out.referees.map(r => r.state)).toEqual(['fencing', 'free', 'free', 'free']);
  });

  it('occupé avant absent ; non libre : pas candidat ; piste en cours fermée : occupée', () => {
    const window = {
      resource: 'strip',
      strip: 1,
      start: null,
      end: null,
      reason: 'other',
    } as unknown as DayUnavailability;
    const out = dayResourcesOf(
      facts({
        referees: [referee('busy'), referee('gone'), referee('ok')],
        assignments: [
          {
            dayRefereeId: 'busy',
            competitionId: 'c1',
            competitionTitle: 'Épée',
            refereeId: 'r',
            kind: 'pool',
            number: 2,
            strip: 2,
          },
        ],
        windows: [pause('busy', 'departure'), pause('gone', 'departure'), window],
        strips: [strip(1, false)],
        unrefereed: new Map([[1, { poolNumber: 1 }]]),
        links: { c1: { busy: 'r-busy', gone: 'r-gone', ok: 'r-ok' } },
      })
    );
    expect(out.referees[0].state).toBe('busy');
    expect(out.strips[0].state).toBe('busy');
    expect(out.strips[0].target?.candidates.map(c => c.refereeId)).toEqual(['r-ok']);
  });

  it('fenêtres : [début, fin[ couvrant l’instant seulement (arbitre et piste)', () => {
    const at = (t: number) => new Date(t).toISOString();
    const bounded = (w: DayUnavailability, start: number, end: number) => ({
      ...w,
      start: at(start),
      end: at(end),
    });
    const closed = (n: number) =>
      ({ resource: 'strip', strip: n, reason: 'other' }) as unknown as DayUnavailability;
    const out = dayResourcesOf(
      facts({
        referees: ['past', 'future', 'now', 'left', 'arrive'].map(id => referee(id)),
        windows: [
          bounded(pause('past', 'break'), NOW - 2000, NOW),
          bounded(pause('future', 'departure'), NOW + 1, NOW + 2000),
          bounded(pause('now', 'break'), NOW, NOW + 2000),
          bounded(pause('left', 'departure'), NOW - 2000, NOW),
          bounded(pause('arrive', 'arrival'), NOW - 2000, NOW + 1),
          bounded(closed(1), NOW - 2000, NOW),
          bounded(closed(2), NOW + 1, NOW + 2000),
          bounded(closed(3), NOW, NOW + 2000),
        ],
        strips: [strip(1, true), strip(2, true), strip(3, true)],
      })
    );
    expect(out.referees.map(r => r.state)).toEqual(['free', 'free', 'break', 'free', 'absent']);
    expect(out.strips.map(x => x.state)).toEqual(['free', 'free', 'out_of_service']);
  });
});
