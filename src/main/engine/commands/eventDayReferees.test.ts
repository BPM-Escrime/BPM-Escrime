/** Arbitres de plusieurs épreuves en une résolution (#2427, docs/adr/0114), base SQLite réelle */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, FencerStatus, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/domain/formula/defaults';
import type { EventDayRefereesResult } from '../../../shared/types/eventDay';
import type { CommandContext } from './context';
import { invoke } from '../api/engine';
import { generatePools } from './sport';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;
const DATE = '2026-12-12';

let db: DatabaseManager;
let ctx: CommandContext;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db, emitChange: () => {} };
});
afterEach(() => db.close());

const call = <T>(name: string, input: unknown) => invoke(ctx, name, input) as Promise<T>;

/** Deux épreuves d'une journée, deux poules chacune, tireurs des clubs donnés */
async function setup(clubs: [string, string][], referees: { name: string; club: string }[]) {
  const day = db.eventDays.createDay({ name: 'Samedi', date: DATE, stripCount: 4 });
  const comps = clubs.map((pair, i) => {
    const comp = db.createCompetition({
      title: `Épée ${i + 1}`,
      date: new Date(DATE),
      weapon: Weapon.EPEE,
      gender: Gender.MALE,
      category: Category.SENIOR,
      settings: buildDefaultCompetitionSettings({ weapon: Weapon.EPEE, category: Category.SENIOR }),
    });
    for (let n = 0; n < 8; n++)
      db.addFencer(comp.id, {
        lastName: `NOM${i}${n}`,
        firstName: 'P',
        club: pair[n % 2],
        nationality: 'FRA',
        ranking: n + 1,
        status: FencerStatus.CHECKED_IN,
      });
    generatePools(ctx, comp.id, { poolCount: 2 } as never);
    db.eventDays.setCompetitionDay(comp.id, day.id);
    return comp;
  });
  for (const r of referees)
    db.eventDays.createReferee(day.id, { firstName: r.name, lastName: 'X', club: r.club });
  await call('syncEventDayReferees', { dayId: day.id });
  for (const r of db.eventDays.listReferees(day.id))
    await call('setDayRefereeCheckIn', { dayRefereeId: r.id, present: true });
  return { day, comps };
}

const assign = (dayId: string, ids: string[], extra: object = {}) =>
  call<EventDayRefereesResult>('assignEventDayReferees', {
    dayId,
    competitionIds: ids,
    dryRun: false,
    ...extra,
  });

const names = (r: EventDayRefereesResult) =>
  r.competitions.map(c => [...new Set(c.assignments.map(a => a.referee.split(' ')[0]))].sort());

d('assignEventDayReferees (#2427)', () => {
  it('trouve la répartition complète que l’ordre des épreuves ferait manquer', async () => {
    // Ana est neutre partout ; Bob (club B) ne peut arbitrer que la première épreuve
    const { day, comps } = await setup(
      [
        ['A', 'C'],
        ['B', 'D'],
      ],
      [
        { name: 'Ana', club: 'Z' },
        { name: 'Bob', club: 'B' },
      ]
    );
    const r = await assign(
      day.id,
      comps.map(c => c.id)
    );
    expect(names(r)).toEqual([['Bob'], ['Ana']]);
    expect(r.competitions.flatMap(c => c.unassigned)).toEqual([]);
  });

  it('jamais le même arbitre sur deux épreuves : manque expliqué', async () => {
    const { day, comps } = await setup(
      [
        ['A', 'C'],
        ['A', 'C'],
      ],
      [{ name: 'Ana', club: 'Z' }]
    );
    const r = await assign(
      day.id,
      comps.map(c => c.id)
    );
    const served = names(r).filter(n => n.length > 0);
    expect(served).toEqual([['Ana']]);
    expect(r.competitions.flatMap(c => c.unassigned).length).toBe(2);
  });

  it('aperçu : rien n’est écrit', async () => {
    const { day, comps } = await setup(
      [
        ['A', 'C'],
        ['A', 'C'],
      ],
      [
        { name: 'Ana', club: 'Z' },
        { name: 'Zoé', club: 'Y' },
      ]
    );
    const r = await assign(
      day.id,
      comps.map(c => c.id),
      { dryRun: true }
    );
    expect(names(r).flat().sort()).toEqual(['Ana', 'Zoé']);
    for (const c of comps)
      expect(db.getPoolsByPhase(db.getPhasesByCompetition(c.id)[0].id)[0].referees ?? []).toEqual(
        []
      );
  });

  it('une seule épreuve cochée : arbitre pris dans l’autre écarté', async () => {
    const { day, comps } = await setup(
      [
        ['A', 'C'],
        ['A', 'C'],
      ],
      [{ name: 'Ana', club: 'Z' }]
    );
    await assign(day.id, [comps[0].id]);
    const r = await assign(day.id, [comps[1].id]);
    expect(r.competitions[0].assignments).toEqual([]);
  });

  it('épreuve hors de la journée : refusée', async () => {
    const { day, comps } = await setup([['A', 'C']], [{ name: 'Ana', club: 'Z' }]);
    await expect(assign(day.id, [comps[0].id, 'inconnue'])).rejects.toMatchObject({
      code: 'invalid_input',
    });
  });
});
