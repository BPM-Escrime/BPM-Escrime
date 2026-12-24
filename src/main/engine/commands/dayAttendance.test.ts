/**
 * Épreuves choisies et pointage unique des arbitres de la journée (#2497, docs/adr/0111),
 * base SQLite réelle.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, FencerStatus, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import type { CommandContext } from './context';
import { invoke } from '../api/engine';
import { generatePools } from './sport';
import { assignPoolReferee } from './refereeing';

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
const code = (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e: { code?: string }) => e.code
  );

function setup(count: number) {
  const day = db.eventDays.createDay({ name: 'Samedi', date: DATE, stripCount: 4 });
  const comps = Array.from({ length: count }, (_, i) => {
    const comp = db.createCompetition({
      title: `Épée ${i + 1}`,
      date: new Date(DATE),
      weapon: Weapon.EPEE,
      gender: Gender.MALE,
      category: Category.SENIOR,
      settings: buildDefaultCompetitionSettings({ weapon: Weapon.EPEE, category: Category.SENIOR }),
    });
    db.eventDays.setCompetitionDay(comp.id, day.id);
    return comp;
  });
  const ref = db.eventDays.createReferee(day.id, { firstName: 'Ana', lastName: 'Roux' });
  return { day, comps, ref };
}

const statuses = (ids: { id: string }[]) =>
  ids.map(c => db.getRefereesByCompetition(c.id)[0]?.status ?? null);

d('arbitres de la journée : épreuves et pointage unique (#2497)', () => {
  it('cinq épreuves, deux choisies : présent dans ces deux seulement', async () => {
    const { day, comps, ref } = setup(5);
    await call('syncEventDayReferees', { dayId: day.id });
    await call('setDayRefereeCompetitions', {
      dayRefereeId: ref.id,
      competitionIds: [comps[0].id, comps[2].id],
    });
    expect(comps.map(c => db.getRefereesByCompetition(c.id).length)).toEqual([1, 0, 1, 0, 0]);
    await call('syncEventDayReferees', { dayId: day.id });
    expect(comps.map(c => db.getRefereesByCompetition(c.id).length)).toEqual([1, 0, 1, 0, 0]);
  });

  it('pointage unique puis correction dans une épreuve : synchronisés', async () => {
    const { day, comps, ref } = setup(2);
    await call('syncEventDayReferees', { dayId: day.id });
    await call('setDayRefereeCheckIn', { dayRefereeId: ref.id, present: true });
    expect(statuses(comps)).toEqual(['available', 'available']);
    const fiche = db.getRefereesByCompetition(comps[1].id)[0];
    await call('setRefereeAvailability', {
      competitionId: comps[1].id,
      refereeIds: [fiche.id],
      available: false,
    });
    expect(statuses(comps)).toEqual(['unavailable', 'unavailable']);
    expect(db.eventDays.getReferee(ref.id)?.present).toBe(false);
  });

  it('épreuve ajoutée après le pointage : la fiche le reprend', async () => {
    const { day, comps, ref } = setup(2);
    await call('setDayRefereeCompetitions', {
      dayRefereeId: ref.id,
      competitionIds: [comps[0].id],
    });
    await call('setDayRefereeCheckIn', { dayRefereeId: ref.id, present: true });
    await call('setDayRefereeCompetitions', {
      dayRefereeId: ref.id,
      competitionIds: comps.map(c => c.id),
    });
    expect(statuses(comps)).toEqual(['available', 'available']);
    expect(day.id).toBeTruthy();
  });

  it('sans pointage de journée : chaque épreuve garde le sien', async () => {
    const { day, comps, ref } = setup(2);
    await call('syncEventDayReferees', { dayId: day.id });
    const fiche = db.getRefereesByCompetition(comps[0].id)[0];
    await call('setRefereeAvailability', {
      competitionId: comps[0].id,
      refereeIds: [fiche.id],
      available: true,
    });
    expect(statuses(comps)).toEqual(['available', 'unavailable']);
    expect(db.eventDays.getReferee(ref.id)?.present).toBeNull();
  });

  it('retrait : historique gardé non pointé ; hors journée et journée inconnue refusés', async () => {
    const { day, comps, ref } = setup(2);
    await call('syncEventDayReferees', { dayId: day.id });
    await call('setDayRefereeCheckIn', { dayRefereeId: ref.id, present: true });
    const fiche = db.getRefereesByCompetition(comps[1].id)[0];
    db.addRefereeComment(comps[1].id, fiche.id, 'ok', null, null);
    await call('setDayRefereeCompetitions', {
      dayRefereeId: ref.id,
      competitionIds: [comps[0].id],
    });
    expect(statuses(comps)).toEqual(['available', 'unavailable']);
    expect(
      await code(
        call('setDayRefereeCompetitions', { dayRefereeId: ref.id, competitionIds: ['ailleurs'] })
      )
    ).toBe('invalid_composition');
    expect(await code(call('setDayRefereeCheckIn', { dayRefereeId: 'x', present: true }))).toBe(
      'referee_not_found'
    );
  });

  it('affectation en cours dans une épreuve retirée : refus, rien n’est écrit', async () => {
    const { day, comps, ref } = setup(2);
    for (let i = 0; i < 6; i++) {
      db.addFencer(comps[1].id, {
        ref: i + 1,
        lastName: `NOM${i + 1}`,
        firstName: `P${i + 1}`,
        gender: Gender.MALE,
        club: `Club${i}`,
        nationality: 'FRA',
        ranking: i + 1,
        status: FencerStatus.CHECKED_IN,
      });
    }
    await call('syncEventDayReferees', { dayId: day.id });
    await call('setDayRefereeCheckIn', { dayRefereeId: ref.id, present: true });
    const fiche = db.getRefereesByCompetition(comps[1].id)[0];
    const { pools } = generatePools(ctx, comps[1].id, { poolCount: 1 });
    assignPoolReferee(ctx, comps[1].id, { poolNumber: pools[0].number, refereeId: fiche.id });
    expect(
      await code(
        call('setDayRefereeCompetitions', {
          dayRefereeId: ref.id,
          competitionIds: [comps[0].id],
        })
      )
    ).toBe('referee_busy');
    expect(db.eventDays.getReferee(ref.id)?.competitionIds).toBeNull();
    expect(statuses(comps)).toEqual(['available', 'available']);
  });

  it('épreuve rattachée après le choix : pas ajoutée à la liste', async () => {
    const { day, comps, ref } = setup(2);
    db.eventDays.setCompetitionDay(comps[1].id, null);
    await call('setDayRefereeCompetitions', {
      dayRefereeId: ref.id,
      competitionIds: [comps[0].id],
    });
    await call('assignCompetitionToDay', { competitionId: comps[1].id, dayId: day.id });
    expect(statuses(comps)).toEqual(['unavailable', null]);
  });

  it('match de tableau à jouer dans une épreuve retirée : refus', async () => {
    const { day, comps, ref } = setup(2);
    await call('syncEventDayReferees', { dayId: day.id });
    const fiche = db.getRefereesByCompetition(comps[1].id)[0];
    const bout = {
      id: 't1',
      round: 2,
      position: 0,
      fencerA: null,
      fencerB: null,
      scoreA: null,
      scoreB: null,
      winner: null,
      isBye: false,
      referee: { id: fiche.id, firstName: 'Ana', lastName: 'Roux' },
    };
    db.saveSessionState(comps[1].id, { tableauMatches: [bout] });
    expect(
      await code(
        call('setDayRefereeCompetitions', { dayRefereeId: ref.id, competitionIds: [comps[0].id] })
      )
    ).toBe('referee_busy');
    expect(db.getRefereesByCompetition(comps[1].id)).toHaveLength(1);
  });

  it.each(['tableau de classement', 'consolante', 'tableau de groupe'])(
    'match à jouer du %s dans une épreuve retirée : refus',
    async kind => {
      const { day, comps, ref } = setup(2);
      await call('syncEventDayReferees', { dayId: day.id });
      const fiche = db.getRefereesByCompetition(comps[1].id)[0];
      const bout = {
        id: 'b1',
        round: 2,
        position: 0,
        fencerA: null,
        fencerB: null,
        scoreA: null,
        scoreB: null,
        winner: null,
        isBye: false,
        referee: { id: fiche.id, firstName: 'Ana', lastName: 'Roux' },
      };
      if (kind === 'tableau de groupe') {
        const comp = db.getCompetition(comps[1].id)!;
        db.updateCompetition(comp.id, {
          settings: { ...comp.settings, postPoolSplitCriteria: 'gender' },
        });
        db.saveSessionState(comps[1].id, {
          groupTableaux: {
            M: { tableauMatches: [bout], consolationBrackets: [], finalResults: [] },
          },
        });
      } else if (kind === 'consolante') {
        db.saveSessionState(comps[1].id, { plate: { id: 'p', size: 2, matches: [bout] } });
      } else {
        db.saveSessionState(comps[1].id, {
          consolationBrackets: [{ id: 'c', matches: [bout] }],
        });
      }
      expect(
        await code(
          call('setDayRefereeCompetitions', { dayRefereeId: ref.id, competitionIds: [comps[0].id] })
        )
      ).toBe('referee_busy');
    }
  );

  it('fiche gardée dans une épreuve retirée : ni pointée par la journée, ni source', async () => {
    const { day, comps, ref } = setup(2);
    await call('syncEventDayReferees', { dayId: day.id });
    const fiche = db.getRefereesByCompetition(comps[1].id)[0];
    db.addRefereeComment(comps[1].id, fiche.id, 'ok', null, null);
    await call('setDayRefereeCompetitions', {
      dayRefereeId: ref.id,
      competitionIds: [comps[0].id],
    });
    await call('setDayRefereeCheckIn', { dayRefereeId: ref.id, present: true });
    expect(statuses(comps)).toEqual(['available', 'unavailable']);
    await call('setDayRefereeCheckIn', { dayRefereeId: ref.id, present: false });
    await call('setRefereeAvailability', {
      competitionId: comps[1].id,
      refereeIds: [fiche.id],
      available: true,
    });
    expect(statuses(comps)).toEqual(['unavailable', 'available']);
    expect(db.eventDays.getReferee(ref.id)?.present).toBe(false);
  });

  it('pointage et choix des épreuves : rien au journal (docs/adr/0111 §4)', async () => {
    const { day, comps, ref } = setup(2);
    await call('syncEventDayReferees', { dayId: day.id });
    await call('setDayRefereeCheckIn', { dayRefereeId: ref.id, present: true });
    await call('setDayRefereeCompetitions', {
      dayRefereeId: ref.id,
      competitionIds: [comps[0].id],
    });
    expect(comps.map(c => db.eventLog.getRevision(c.id))).toEqual([0, 0]);
  });

  it('absent au pointage de journée : affectation manuelle acceptée, sans avertissement ; rien au journal', async () => {
    const { day, comps, ref } = setup(1);
    for (let i = 0; i < 6; i++) {
      db.addFencer(comps[0].id, {
        ref: i + 1,
        lastName: `NOM${i + 1}`,
        firstName: `P${i + 1}`,
        gender: Gender.MALE,
        club: `Club${i}`,
        nationality: 'FRA',
        ranking: i + 1,
        status: FencerStatus.CHECKED_IN,
      });
    }
    await call('syncEventDayReferees', { dayId: day.id });
    await call('setDayRefereeCheckIn', { dayRefereeId: ref.id, present: false });
    const fiche = db.getRefereesByCompetition(comps[0].id)[0];
    generatePools(ctx, comps[0].id, { poolCount: 1 });
    const { pools } = db.getSessionState(comps[0].id) as { pools: { matches: { id: string }[] }[] };
    const revision = db.eventLog.getRevision(comps[0].id);
    await call('setRefereeAvailability', {
      competitionId: comps[0].id,
      refereeIds: [fiche.id],
      available: true,
    });
    await call('setRefereeAvailability', {
      competitionId: comps[0].id,
      refereeIds: [fiche.id],
      available: false,
    });
    expect(db.eventLog.getRevision(comps[0].id)).toBe(revision);
    const out = assignPoolReferee(ctx, comps[0].id, {
      matchId: pools[0].matches[0].id,
      refereeId: fiche.id,
    }) as { referee: string | null; warnings: string[] };
    expect(out.referee).toBe('Ana Roux');
    expect(out.warnings).toEqual([]);
  });

  it.each(['station', 'tablet'] as const)(
    'pointage venu du réseau (%s) : son épreuve seulement',
    async source => {
      const { day, comps, ref } = setup(2);
      await call('syncEventDayReferees', { dayId: day.id });
      await call('setDayRefereeCheckIn', { dayRefereeId: ref.id, present: true });
      const fiche = db.getRefereesByCompetition(comps[1].id)[0];
      await invoke({ ...ctx, actor: { source } }, 'setRefereeAvailability', {
        competitionId: comps[1].id,
        refereeIds: [fiche.id],
        available: false,
      });
      expect(statuses(comps)).toEqual(['available', 'unavailable']);
      expect(db.eventDays.getReferee(ref.id)?.present).toBe(true);
    }
  );

  it('épreuve déjà retirée, arbitre réaffecté à la main : la liste reste modifiable', async () => {
    const { day, comps, ref } = setup(3);
    await call('syncEventDayReferees', { dayId: day.id });
    const fiche = db.getRefereesByCompetition(comps[1].id)[0];
    db.addRefereeComment(comps[1].id, fiche.id, 'ok', null, null);
    await call('setDayRefereeCompetitions', {
      dayRefereeId: ref.id,
      competitionIds: [comps[0].id, comps[2].id],
    });
    db.saveSessionState(comps[1].id, {
      tableauMatches: [
        { id: 't1', round: 2, position: 0, winner: null, isBye: false, referee: { id: fiche.id } },
      ],
    });
    await call('setDayRefereeCompetitions', {
      dayRefereeId: ref.id,
      competitionIds: [comps[0].id],
    });
    expect(db.eventDays.getReferee(ref.id)?.competitionIds).toEqual([comps[0].id]);
  });

  it.each(['screen', 'mcp'] as const)(
    'correction sur le poste (%s) : remonte à la journée',
    async source => {
      const { day, comps, ref } = setup(2);
      await call('syncEventDayReferees', { dayId: day.id });
      await call('setDayRefereeCheckIn', { dayRefereeId: ref.id, present: true });
      const fiche = db.getRefereesByCompetition(comps[1].id)[0];
      await invoke({ ...ctx, actor: { source } }, 'setRefereeAvailability', {
        competitionId: comps[1].id,
        refereeIds: [fiche.id],
        available: false,
      });
      expect(statuses(comps)).toEqual(['unavailable', 'unavailable']);
      expect(db.eventDays.getReferee(ref.id)?.present).toBe(false);
    }
  );
});
