/**
 * Indisponibilités datées d'une journée (#2700, docs/adr/0068), base SQLite réelle : opérations
 * du contrat, refus, nettoyage, lecture par l'épreuve, effet sur la fin estimée (onglet Salle) et
 * sur l'affectation des arbitres (RG-A04).
 */
import {
  absentReferees,
  intervalsOf,
  nextAvailableStart,
} from '../../../shared/domain/availability/availability';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, FencerStatus, Gender, Weapon } from '../../../shared/types';
import type { DayUnavailability } from '../../../shared/types/eventDay';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import type { CommandContext } from './context';
import { invoke } from '../api/engine';
import { getDayTimeline } from './dayTimeline';
import { generatePools } from './sport';
import { assignPoolReferee, assignPoolReferees } from './refereeing';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;
const MIN = 60_000;
const DATE = '2026-12-12';
const at = (h: number, m = 0) => new Date(2026, 11, 12, h, m).toISOString();
const ms = (h: number, m = 0) => new Date(2026, 11, 12, h, m).getTime();

let db: DatabaseManager;
let ctx: CommandContext;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db, emitChange: () => {} };
});
afterEach(() => db.close());

const call = <T>(name: string, input: unknown) => invoke(ctx, name, input) as Promise<T>;
const code = (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e: { code?: string }) => e.code
  );

function day(stripCount = 4) {
  return db.eventDays.createDay({ name: 'Samedi', date: DATE, stripCount });
}

function competition(dayId: string, fencers: number) {
  const comp = db.createCompetition({
    title: 'Épée senior',
    date: new Date(DATE),
    weapon: Weapon.EPEE,
    gender: Gender.MALE,
    category: Category.SENIOR,
    settings: buildDefaultCompetitionSettings({ weapon: Weapon.EPEE, category: Category.SENIOR }),
  });
  for (let i = 0; i < fencers; i++) {
    db.addFencer(comp.id, {
      lastName: `NOM${i + 1}`,
      firstName: `P${i + 1}`,
      gender: Gender.MALE,
      club: `Club${i % 4}`,
      nationality: 'FRA',
      ranking: i + 1,
      status: FencerStatus.CHECKED_IN,
    });
  }
  db.eventDays.setCompetitionDay(comp.id, dayId);
  return comp;
}

d('opérations du contrat (station:admin, sans journal)', () => {
  it('ajoute, liste et retire une fenêtre de piste ; pas d’événement au journal', async () => {
    const dd = day();
    const c = competition(dd.id, 6);
    const w = await call<DayUnavailability>('addDayUnavailability', {
      dayId: dd.id,
      resource: 'strip',
      strip: 2,
      start: at(15),
      end: at(15, 30),
      reason: 'ceremony',
    });
    expect(w).toMatchObject({
      resource: 'strip',
      strip: 2,
      dayRefereeId: null,
      reason: 'ceremony',
    });
    expect(await call('listDayUnavailabilities', { dayId: dd.id })).toEqual([w]);
    expect(await call('removeDayUnavailability', { dayId: dd.id, id: w.id })).toBe(true);
    expect(await call('removeDayUnavailability', { dayId: dd.id, id: w.id })).toBe(false);
    expect(await call('listDayUnavailabilities', { dayId: dd.id })).toEqual([]);
    // Présence d'un arbitre : pas de journal non plus
    const ref = db.eventDays.createReferee(dd.id, { firstName: 'A', lastName: 'B' });
    await call('setDayRefereePresence', {
      dayId: dd.id,
      dayRefereeId: ref.id,
      arrival: at(12),
      departure: at(17),
    });
    expect(db.eventLog.getRevision(c.id)).toBe(0);
  });

  it('refus : journée inconnue, arbitre hors du groupe, piste hors de la salle, fin avant début, motif', async () => {
    const dd = day(4);
    const ref = db.eventDays.createReferee(dd.id, { firstName: 'A', lastName: 'B' });
    const strip = (over: object) =>
      code(
        call('addDayUnavailability', {
          dayId: dd.id,
          resource: 'strip',
          strip: 1,
          start: at(8),
          end: at(9),
          reason: 'warmup',
          ...over,
        })
      );
    expect(await code(call('listDayUnavailabilities', { dayId: 'nope' }))).toBe(
      'event_day_not_found'
    );
    expect(await strip({ strip: 5 })).toBe('invalid_input');
    expect(await strip({ start: at(10) })).toBe('invalid_input');
    expect(await strip({ reason: 'break' })).toBe('invalid_input');
    expect(await strip({ start: null, end: null })).toBe('invalid_input');
    expect(await strip({ start: 'midi' })).toBe('invalid_input');
    // Instant sans fuseau : refusé (docs/adr/0068 §1, instants ISO 8601)
    expect(await strip({ start: '2026-12-12T08:00' })).toBe('invalid_input');
    // Arrivée et départ : seulement par setDayRefereePresence (une de chaque par arbitre)
    for (const reason of ['arrival', 'departure'])
      expect(
        await code(
          call('addDayUnavailability', {
            dayId: dd.id,
            resource: 'referee',
            dayRefereeId: ref.id,
            start: at(12),
            end: at(13),
            reason,
          })
        )
      ).toBe('invalid_input');
    expect(
      await code(
        call('addDayUnavailability', {
          dayId: dd.id,
          resource: 'referee',
          dayRefereeId: 'inconnu',
          start: at(12),
          end: at(13),
          reason: 'break',
        })
      )
    ).toBe('referee_not_found');
    expect(
      await code(
        call('setDayRefereePresence', {
          dayId: dd.id,
          dayRefereeId: ref.id,
          arrival: at(14),
          departure: at(12),
        })
      )
    ).toBe('invalid_input');
  });

  it('instant avec décalage horaire : ramené en UTC', async () => {
    const dd = day();
    const w = await call<DayUnavailability>('addDayUnavailability', {
      dayId: dd.id,
      resource: 'strip',
      strip: 1,
      start: '2026-12-12T08:00+01:00',
      end: null,
      reason: 'reserved',
    });
    expect(w.start).toBe('2026-12-12T07:00:00.000Z');
  });

  it('présence : arrivée et départ remplacés, pauses gardées', async () => {
    const dd = day();
    const ref = db.eventDays.createReferee(dd.id, { firstName: 'A', lastName: 'B' });
    const presence = (arrival: string | null, departure: string | null) =>
      call('setDayRefereePresence', { dayId: dd.id, dayRefereeId: ref.id, arrival, departure });
    expect(await presence(at(12), at(17))).toEqual({ arrival: at(12), departure: at(17) });
    await call('addDayUnavailability', {
      dayId: dd.id,
      resource: 'referee',
      dayRefereeId: ref.id,
      start: at(13),
      end: at(13, 45),
      reason: 'break',
    });
    expect(await presence(at(11), null)).toEqual({ arrival: at(11), departure: null });
    const list = await call<DayUnavailability[]>('listDayUnavailabilities', { dayId: dd.id });
    expect(list.map(w => w.reason).sort()).toEqual(['arrival', 'break']);
  });

  it('arbitre ou journée supprimés : leurs fenêtres partent avec eux', async () => {
    const dd = day();
    const ref = db.eventDays.createReferee(dd.id, { firstName: 'A', lastName: 'B' });
    await call('setDayRefereePresence', {
      dayId: dd.id,
      dayRefereeId: ref.id,
      arrival: at(12),
      departure: null,
    });
    await call('addDayUnavailability', {
      dayId: dd.id,
      resource: 'strip',
      strip: 1,
      start: null,
      end: at(9),
      reason: 'warmup',
    });
    db.eventDays.deleteReferee(ref.id);
    expect(db.dayUnavailability.list(dd.id).map(w => w.resource)).toEqual(['strip']);
    db.eventDays.deleteDay(dd.id);
    expect(db.dayUnavailability.list(dd.id)).toEqual([]);
  });

  it('base sans clés étrangères : le dépôt supprime lui-même les fenêtres (docs/adr/0068 §2)', async () => {
    (db as unknown as { db: { pragma(s: string): unknown } }).db.pragma('foreign_keys = OFF');
    const dd = day();
    const ref = db.eventDays.createReferee(dd.id, { firstName: 'A', lastName: 'B' });
    await call('setDayRefereePresence', {
      dayId: dd.id,
      dayRefereeId: ref.id,
      arrival: at(12),
      departure: at(17),
    });
    await call('addDayUnavailability', {
      dayId: dd.id,
      resource: 'strip',
      strip: 1,
      start: null,
      end: at(9),
      reason: 'warmup',
    });
    db.eventDays.deleteReferee(ref.id);
    expect(db.dayUnavailability.list(dd.id).map(w => w.resource)).toEqual(['strip']);
    db.eventDays.deleteDay(dd.id);
    expect(db.dayUnavailability.list(dd.id)).toEqual([]);
  });
});

d('lecture par l’épreuve (listRefereeAbsences)', () => {
  it('clé : arbitre de l’épreuve lié à l’arbitre de journée ; vide hors journée', async () => {
    const dd = day();
    const c = competition(dd.id, 6);
    const ref = db.eventDays.createReferee(dd.id, { firstName: 'A', lastName: 'B' });
    db.eventDays.syncCompetition(c.id);
    const [compRefId] = Object.keys(db.eventDays.getLinks({ competitionId: c.id }));
    await call('setDayRefereePresence', {
      dayId: dd.id,
      dayRefereeId: ref.id,
      arrival: at(12),
      departure: null,
    });
    const out = await call<Record<string, DayUnavailability[]>>('listRefereeAbsences', {
      competitionId: c.id,
    });
    expect(Object.keys(out)).toEqual([compRefId]);
    expect(out[compRefId][0]).toMatchObject({ reason: 'arrival', end: at(12) });
    const alone = db.createCompetition({
      title: 'Seule',
      date: new Date(DATE),
      weapon: Weapon.EPEE,
      gender: Gender.MALE,
      category: Category.SENIOR,
      settings: buildDefaultCompetitionSettings({ weapon: Weapon.EPEE, category: Category.SENIOR }),
    });
    expect(await call('listRefereeAbsences', { competitionId: alone.id })).toEqual({});
  });
});

d('fin estimée de l’onglet Salle (docs/adr/0067, 0068)', () => {
  const end = (dayId: string, now: number) =>
    Date.parse(getDayTimeline(ctx, dayId, now).competitions[0].estimatedEnd!);

  it('fenêtre de piste, arrivée des arbitres et piste hors service retardent la fin', async () => {
    const dd = day(4);
    const c = competition(dd.id, 28);
    for (const n of ['A', 'C', 'E', 'G'])
      db.eventDays.createReferee(dd.id, { firstName: n, lastName: 'X', weapons: [Weapon.EPEE] });
    const now = ms(9);
    const free = end(dd.id, now);
    // Toutes les pistes fermées jusqu'à 10:00 (échauffement)
    for (const strip of [1, 2, 3, 4])
      await call('addDayUnavailability', {
        dayId: dd.id,
        resource: 'strip',
        strip,
        start: null,
        end: at(10),
        reason: 'warmup',
      });
    const warmup = end(dd.id, now);
    expect(warmup).toBeGreaterThanOrEqual(free + 60 * MIN);
    for (const w of db.dayUnavailability.list(dd.id))
      await call('removeDayUnavailability', { dayId: dd.id, id: w.id });
    // Trois arbitres sur quatre n'arrivent qu'à 11:00
    for (const r of db.eventDays.listReferees(dd.id).slice(1))
      await call('setDayRefereePresence', {
        dayId: dd.id,
        dayRefereeId: r.id,
        arrival: at(11),
        departure: null,
      });
    expect(end(dd.id, now)).toBeGreaterThan(free);
    for (const r of db.eventDays.listReferees(dd.id))
      await call('setDayRefereePresence', {
        dayId: dd.id,
        dayRefereeId: r.id,
        arrival: null,
        departure: null,
      });
    expect(end(dd.id, now)).toBe(free);
    // Pistes 2 à 4 hors service pour l'épreuve (setStripAvailability)
    db.stripPlans.saveStripPlan(c.id, { start: 1, unavailable: [2, 3, 4] }, at(9));
    expect(end(dd.id, now)).toBeGreaterThan(free);
  });

  it('arbitre « toutes armes » compté pour l’arme de l’épreuve', () => {
    const dd = day(4);
    competition(dd.id, 28);
    const now = ms(9);
    db.eventDays.createReferee(dd.id, { firstName: 'A', lastName: 'B', weapons: [Weapon.EPEE] });
    const one = end(dd.id, now);
    for (const n of ['C', 'E', 'G'])
      db.eventDays.createReferee(dd.id, { firstName: n, lastName: 'X' });
    expect(end(dd.id, now)).toBeLessThan(one);
  });
});

d('affectation des arbitres (RG-A04)', () => {
  function setup() {
    const dd = day(4);
    const c = competition(dd.id, 8);
    generatePools(ctx, c.id, { poolCount: 2 } as never);
    for (const n of ['Anne', 'Paul'])
      db.eventDays.createReferee(dd.id, { firstName: n, lastName: 'NEUTRE', club: 'Z' });
    db.eventDays.syncCompetition(c.id);
    for (const r of db.getRefereesByCompetition(c.id))
      db.updateReferee(r.id, { status: 'available' } as never);
    return { dd, c };
  }

  it('affectation automatique : un arbitre pas encore arrivé n’est pas proposé', async () => {
    const { dd, c } = setup();
    expect(
      new Set(assignPoolReferees(ctx, c.id, { dryRun: true }).assignments.map(a => a.referee)).size
    ).toBe(2);
    const [late] = db.eventDays.listReferees(dd.id);
    await call('setDayRefereePresence', {
      dayId: dd.id,
      dayRefereeId: late.id,
      arrival: new Date(Date.now() + 3 * 60 * MIN).toISOString(),
      departure: null,
    });
    const res = assignPoolReferees(ctx, c.id, { dryRun: true });
    expect(res.assignments.map(a => a.referee)).not.toContain(`${late.firstName} ${late.lastName}`);
    expect(res.assignments.length).toBeGreaterThan(0);
  });

  it('départ avant la fin estimée de la poule : écarté ; à la main, signalé sans bloquer', async () => {
    const { dd, c } = setup();
    const [leaving, other] = db.eventDays.listReferees(dd.id);
    // Part dans 5 minutes : la poule de 4 (6 matchs) n'aura pas fini
    await call('setDayRefereePresence', {
      dayId: dd.id,
      dayRefereeId: leaving.id,
      arrival: null,
      departure: new Date(Date.now() + 5 * MIN).toISOString(),
    });
    const names = assignPoolReferees(ctx, c.id, { dryRun: true }).assignments.map(a => a.referee);
    expect(names.every(n => n === `${other.firstName} ${other.lastName}`)).toBe(true);
    const links = db.eventDays.getLinks({ competitionId: c.id });
    const compRef = Object.keys(links).find(id => links[id] === leaving.id)!;
    const manual = assignPoolReferee(ctx, c.id, {
      poolNumber: 1,
      refereeId: compRef,
      dryRun: true,
    });
    expect(manual.warnings.some(w => w.includes('indisponible'))).toBe(true);
    // conflicts : critères de neutralité seuls (ADR-0053), l'absence n'y entre pas
    expect(manual.conflicts).toEqual([]);
    // Match choisi à la main : même avertissement, sans bloquer (départ avant la fin du match)
    await call('setDayRefereePresence', {
      dayId: dd.id,
      dayRefereeId: leaving.id,
      arrival: null,
      departure: new Date(Date.now() + 30_000).toISOString(),
    });
    const pools = (db.getSessionState(c.id) as { pools: { matches: { id: string }[] }[] }).pools;
    const match = assignPoolReferee(ctx, c.id, {
      matchId: pools[0].matches[0].id,
      refereeId: compRef,
      dryRun: true,
    });
    expect(match.referee).toBe(`${leaving.firstName} ${leaving.lastName}`);
    expect(match.warnings.some(w => w.includes('indisponible'))).toBe(true);
    expect(match.conflicts).toEqual([]);
  });
});

d('pause repas groupée (#2712, docs/adr/0068 §6)', () => {
  const referee = (dayId: string, lastName: string) =>
    db.eventDays.createReferee(dayId, { firstName: 'A', lastName }).id;

  it('sans durée : toute la plage pour chacun ; la saisie suivante remplace', async () => {
    const dd = day();
    const ids = [referee(dd.id, 'B'), referee(dd.id, 'C')];
    const input = { dayId: dd.id, dayRefereeIds: ids, start: at(12), end: at(13, 30) };
    await call('addDayRefereeBreaks', input);
    await call('addDayRefereeBreaks', input);
    const windows = await call<DayUnavailability[]>('listDayUnavailabilities', { dayId: dd.id });
    expect(windows.map(w => [w.reason, w.start, w.end])).toEqual([
      ['break', at(12), at(13, 30)],
      ['break', at(12), at(13, 30)],
    ]);
  });

  it('avec durée : à tour de rôle dans la plage', async () => {
    const dd = day();
    const ids = [referee(dd.id, 'B'), referee(dd.id, 'C'), referee(dd.id, 'D')];
    const windows = await call<DayUnavailability[]>('addDayRefereeBreaks', {
      dayId: dd.id,
      dayRefereeIds: ids,
      start: at(12),
      end: at(13, 30),
      durationMinutes: 45,
    });
    expect(windows.map(w => [w.start, w.end])).toEqual([
      [at(12), at(12, 45)],
      [at(12, 45), at(13, 30)],
      [at(12), at(12, 45)],
    ]);
  });

  it('refus : plage trop courte, arbitre hors du groupe', async () => {
    const dd = day();
    const id = referee(dd.id, 'B');
    const run = (over: object) =>
      code(
        call('addDayRefereeBreaks', {
          dayId: dd.id,
          dayRefereeIds: [id],
          start: at(12),
          end: at(12, 30),
          ...over,
        })
      );
    expect(await run({ durationMinutes: 45 })).toBe('invalid_input');
    expect(await run({ end: at(11) })).toBe('invalid_input');
    expect(await run({ dayRefereeIds: ['absent'] })).toBe('referee_not_found');
  });

  it('arbitres de mêmes armes répartis sur les créneaux ; rien au journal ; tout ou rien', async () => {
    const dd = day();
    const c = competition(dd.id, 6);
    const add = (lastName: string, weapons: Weapon[]) =>
      db.eventDays.createReferee(dd.id, { firstName: 'A', lastName, weapons }).id;
    const e1 = add('E1', [Weapon.EPEE]);
    const f1 = add('F1', [Weapon.FOIL]);
    const e2 = add('E2', [Weapon.EPEE]);
    const f2 = add('F2', [Weapon.FOIL]);
    const input = {
      dayId: dd.id,
      dayRefereeIds: [e1, f1, e2, f2],
      start: at(12),
      end: at(13),
      durationMinutes: 30,
    };
    const windows = await call<DayUnavailability[]>('addDayRefereeBreaks', input);
    const startOf = (id: string) => windows.find(w => w.dayRefereeId === id)?.start;
    expect(startOf(e1)).not.toBe(startOf(e2));
    expect(startOf(f1)).not.toBe(startOf(f2));
    // Fenêtres ordinaires : lues comme toute pause par l'affectation et le planificateur
    const byReferee = new Map([[e1, windows.filter(w => w.dayRefereeId === e1)]]);
    const from = Date.parse(startOf(e1)!);
    expect([...absentReferees(byReferee, from, from + 60_000)]).toEqual([e1]);
    expect(nextAvailableStart(intervalsOf(byReferee.get(e1)!), from, 60_000)).toBe(
      from + 30 * 60_000
    );
    expect(db.eventLog.getRevision(c.id)).toBe(0);

    const before = db.dayUnavailability.list(dd.id);
    const real = db.dayUnavailability.add.bind(db.dayUnavailability);
    let calls = 0;
    db.dayUnavailability.add = (...args) => {
      if (++calls > 1) throw new Error('panne');
      return real(...args);
    };
    expect(await code(call('addDayRefereeBreaks', input))).not.toBe('ok');
    db.dayUnavailability.add = real;
    expect(db.dayUnavailability.list(dd.id)).toEqual(before);
  });
});
