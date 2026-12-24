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
const facts = (over: Partial<DayResourceFacts> = {}): DayResourceFacts => ({
  now: NOW,
  referees: [],
  assignments: [],
  windows: [],
  fencing: new Set(),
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
        fencing: new Set(['fence']),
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
        fencing: new Set(['rest']),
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
});
