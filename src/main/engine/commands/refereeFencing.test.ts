/**
 * Tireur inscrit dans deux épreuves du jour, arbitre qui tire (#2701, docs/adr/0071), base SQLite
 * réelle : alertes du plan (getDayTimeline), fenêtres `fencing` de l'arbitre (listRefereeAbsences),
 * affectation automatique et à la main.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, FencerStatus, Gender, Weapon } from '../../../shared/types';
import type { DayTimeline, DayUnavailability } from '../../../shared/types/eventDay';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import type { CommandContext } from './context';
import { invoke } from '../api/engine';
import { generatePools, writeSession } from './sport';
import { getDayTimeline } from './dayTimeline';
import { readSession } from './sessionView';
import { assignPoolReferee, assignPoolReferees } from './refereeing';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;
const MIN = 60_000;
const DATE = '2026-12-12';
const NOW = new Date(2026, 11, 12, 9, 0).getTime();

let db: DatabaseManager;
let ctx: CommandContext;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db, emitChange: () => {} };
});
afterEach(() => {
  db.close();
  vi.useRealTimers();
});

const call = <T>(name: string, input: unknown) => invoke(ctx, name, input) as Promise<T>;

function competition(dayId: string, title: string, fencers: number, roux = true) {
  const comp = db.createCompetition({
    title,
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
  if (roux)
    db.addFencer(comp.id, {
      lastName: 'ROUX',
      firstName: 'Théo',
      license: 'L1',
      gender: Gender.MALE,
      club: 'Roux club',
      nationality: 'FRA',
      ranking: 99,
      status: FencerStatus.CHECKED_IN,
    });
  db.eventDays.setCompetitionDay(comp.id, dayId);
  return comp;
}

/** Deux épreuves au même moment ; T. Roux tire dans m17 et arbitre dans m15 */
function setup(rouxInM15 = false) {
  const day = db.eventDays.createDay({ name: 'Samedi', date: DATE, stripCount: 6 });
  const m15 = competition(day.id, 'Épée M15', 8, rouxInM15);
  const m17 = competition(day.id, 'Épée M17', 13);
  generatePools(ctx, m15.id, { poolCount: 2 } as never);
  generatePools(ctx, m17.id, { poolCount: 2 } as never);
  const roux = db.eventDays.createReferee(day.id, {
    firstName: 'Théo',
    lastName: 'ROUX',
    license: 'l 1',
    club: 'Z',
  });
  // Assez d'arbitres pour que les quatre poules partent ensemble
  for (const n of ['Anne', 'Paul', 'Léa', 'Marc', 'Inès'])
    db.eventDays.createReferee(day.id, { firstName: n, lastName: 'NEUTRE', club: 'Z' });
  db.eventDays.syncCompetition(m15.id);
  for (const r of db.getRefereesByCompetition(m15.id))
    db.updateReferee(r.id, { status: 'available' } as never);
  const links = db.eventDays.getLinks({ competitionId: m15.id });
  const rouxInComp = Object.keys(links).find(id => links[id] === roux.id)!;
  return { day, m15, m17, roux, rouxInComp };
}

d('tireur dans deux épreuves, arbitre qui tire (docs/adr/0071)', () => {
  it('plan (contrat) : alerte tireur commun et alerte arbitre qui tire, nom court', async () => {
    const { day, m15, m17 } = setup(true);
    const { plan } = await call<DayTimeline>('getDayTimeline', { dayId: day.id });
    expect(plan.alerts).toContainEqual(
      expect.objectContaining({
        type: 'fencer_overlap',
        name: 'T. ROUX',
        certain: true,
      })
    );
    const overlap = plan.alerts.find(a => a.type === 'fencer_overlap') as {
      competitionId: string;
      otherCompetitionId: string;
    };
    expect([overlap.competitionId, overlap.otherCompetitionId].sort()).toEqual(
      [m15.id, m17.id].sort()
    );
    expect(plan.alerts).toContainEqual(
      expect.objectContaining({ type: 'referee_fencing', name: 'T. ROUX', certain: true })
    );
  });

  it('listRefereeAbsences : créneau de poule de l’arbitre, 20 min avant, motif fencing', async () => {
    const { day, m15, m17, rouxInComp } = setup();
    const { plan } = await call<DayTimeline>('getDayTimeline', { dayId: day.id });
    const alert = plan.alerts.find(a => a.type === 'referee_fencing')!;
    expect(alert).toMatchObject({ competitionId: m17.id });
    const absences = await call<Record<string, DayUnavailability[]>>('listRefereeAbsences', {
      competitionId: m15.id,
    });
    expect(Object.keys(absences)).toEqual([rouxInComp]);
    // Poule seulement : son créneau de tableau (conditionnel) ne le retire pas (souple)
    expect(plan.alerts).toContainEqual(
      expect.objectContaining({ type: 'referee_fencing', certain: false })
    );
    expect(absences[rouxInComp]).toHaveLength(1);
    const [w] = absences[rouxInComp];
    expect(w).toMatchObject({ resource: 'referee', reason: 'fencing' });
    expect(Date.parse(w.start!)).toBe(Date.parse((alert as { at: string }).at) - 20 * MIN);
    // Rien n'est écrit en base
    expect(db.dayUnavailability.list(day.id)).toEqual([]);
  });

  it('affectation automatique : l’arbitre qui tire n’est pas proposé ; à la main : signalé', () => {
    const { m15, rouxInComp } = setup();
    const res = assignPoolReferees(ctx, m15.id, { dryRun: true });
    expect(res.assignments.map(a => a.refereeId)).not.toContain(rouxInComp);
    expect(res.assignments.length).toBeGreaterThan(0);
    const manual = assignPoolReferee(ctx, m15.id, {
      poolNumber: 1,
      refereeId: rouxInComp,
      dryRun: true,
    });
    // Heure de sa poule en M17, dans le fuseau du poste
    const { plan } = getDayTimeline(ctx, db.eventDays.getCompetitionDayId(m15.id)!);
    const fencesAt = new Date(
      (plan.alerts.find(a => a.type === 'referee_fencing') as { at: string }).at
    );
    const hhmm = `${String(fencesAt.getHours()).padStart(2, '0')}:${String(fencesAt.getMinutes()).padStart(2, '0')}`;
    expect(manual.warnings).toEqual([
      `Poule 1 : Théo ROUX est indisponible sur ce créneau (tire en Épée M17 à ${hhmm})`,
    ]);
  });

  it('écarté aussi par sa présence (pas encore arrivé) : motif « présence », pas « tire en »', async () => {
    const { day, m15, roux, rouxInComp } = setup();
    await call('setDayRefereePresence', {
      dayId: day.id,
      dayRefereeId: roux.id,
      arrival: new Date(2026, 11, 12, 17, 0).toISOString(),
      departure: null,
    });
    const manual = assignPoolReferee(ctx, m15.id, {
      poolNumber: 1,
      refereeId: rouxInComp,
      dryRun: true,
    });
    expect(manual.warnings).toEqual([
      'Poule 1 : Théo ROUX est indisponible sur ce créneau (présence)',
    ]);
  });

  it('sans licence ni date de naissance : pas de lien (homonyme gardé)', async () => {
    const day = db.eventDays.createDay({ name: 'Samedi', date: DATE, stripCount: 6 });
    const m17 = competition(day.id, 'Épée M17', 13);
    generatePools(ctx, m17.id, { poolCount: 2 } as never);
    db.eventDays.createReferee(day.id, { firstName: 'Théo', lastName: 'ROUX', club: 'Z' });
    db.eventDays.syncCompetition(m17.id);
    const { plan } = await call<DayTimeline>('getDayTimeline', { dayId: day.id });
    expect(plan.alerts.filter(a => a.type === 'referee_fencing')).toEqual([]);
  });

  it('à la main sur un match : même avertissement', () => {
    const { m15, rouxInComp } = setup();
    const session = readSession(ctx, m15.id) as {
      pools: Array<{ matches: Array<{ id: string }> }>;
    };
    const matchId = session.pools[0].matches[0].id;
    const out = assignPoolReferee(ctx, m15.id, { matchId, refereeId: rouxInComp, dryRun: true });
    expect(out.warnings).toContainEqual(expect.stringMatching(/tire en Épée M17 à \d{2}:\d{2}\)$/));
  });

  it('tireur retiré ou épreuve par équipes : pas considéré', async () => {
    const { day, m17 } = setup();
    const roux = db.getFencersByCompetition(m17.id).find(f => f.license === 'L1')!;
    db.updateFencer(roux.id, { status: FencerStatus.ABANDONED } as never);
    let plan = (await call<DayTimeline>('getDayTimeline', { dayId: day.id })).plan;
    expect(plan.alerts.filter(a => a.type === 'referee_fencing')).toEqual([]);
    db.updateFencer(roux.id, { status: FencerStatus.CHECKED_IN } as never);
    db.updateCompetition(m17.id, { isTeamEvent: true } as never);
    plan = (await call<DayTimeline>('getDayTimeline', { dayId: day.id })).plan;
    expect(plan.alerts.filter(a => a.type === 'referee_fencing')).toEqual([]);
  });

  it('motif fencing : servi en lecture, refusé à l’écriture (addDayUnavailability)', async () => {
    const { day, roux } = setup();
    const window = {
      dayId: day.id,
      resource: 'referee',
      dayRefereeId: roux.id,
      start: `${DATE}T10:00:00.000Z`,
      end: `${DATE}T11:00:00.000Z`,
    };
    // Témoin : la même fenêtre bornée passe avec un motif d'écriture
    await expect(
      call('addDayUnavailability', { ...window, reason: 'break' })
    ).resolves.toMatchObject({ reason: 'break' });
    await expect(
      call('addDayUnavailability', { ...window, reason: 'fencing' })
    ).rejects.toMatchObject({ code: 'invalid_input' });
  });

  it('battu au tableau, tour pas encore clos : plus d’alerte de tableau (docs/adr/0071 §2)', async () => {
    const { day, m17 } = setup();
    const ids = db.getFencersByCompetition(m17.id);
    const roux = ids.find(f => f.license === 'L1')!;
    const [a, b, c] = ids.filter(f => f.id !== roux.id);
    const brief = (f: { id: string; lastName: string; firstName: string }) => ({
      id: f.id,
      lastName: f.lastName,
      firstName: f.firstName,
    });
    const bout = (
      id: string,
      position: number,
      x: typeof a,
      y: typeof a,
      winner: typeof a | null
    ) => ({
      id,
      round: 4,
      position,
      fencerA: brief(x),
      fencerB: brief(y),
      scoreA: winner ? (winner === x ? 15 : 9) : null,
      scoreB: winner ? (winner === y ? 15 : 9) : null,
      winner: winner ? brief(winner) : null,
      isBye: false,
    });
    const tableauAlert = async () =>
      (await call<DayTimeline>('getDayTimeline', { dayId: day.id })).plan.alerts.filter(
        a => a.type === 'referee_fencing' && !a.certain
      );
    writeSession(ctx, m17.id, {
      tableauMatches: [bout('t1', 0, roux, a, null), bout('t2', 1, b, c, null)],
    });
    expect(await tableauAlert()).toHaveLength(1);
    writeSession(ctx, m17.id, {
      tableauMatches: [bout('t1', 0, roux, a, a), bout('t2', 1, b, c, null)],
    });
    expect(await tableauAlert()).toEqual([]);
  });
});
