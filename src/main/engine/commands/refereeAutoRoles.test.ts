/**
 * Affectation automatique avec les rôles (#2428, docs/adr/0084 lot B), base SQLite réelle :
 * assignReferees sur un tour de tableau (principal, assistant, vidéo selon le réglage), seconde
 * passe en poules, simultanéité, compatibilité de maxRefereesPerPool / maxRefereesPerMatch,
 * rôles relus dans la table referee_assignments et dans l'état de l'épreuve.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, FencerStatus, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/domain/formula/defaults';
import type { CommandContext } from './context';
import { buildBracket, generatePools, listMatches, recordScore } from './sport';
import { invoke } from '../api/engine';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;

let db: DatabaseManager;
let ctx: CommandContext;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db, emitChange: () => {} };
});
afterEach(() => db.close());

const call = (op: string, input: Record<string, unknown>) =>
  invoke(ctx, op as never, input as never) as Promise<Record<string, any>>;

function setup(extra: Record<string, unknown> = {}) {
  const comp = db.createCompetition({
    title: 'Rôles automatiques',
    date: new Date('2026-12-16'),
    weapon: Weapon.EPEE,
    gender: Gender.MALE,
    category: Category.SENIOR,
    settings: {
      ...buildDefaultCompetitionSettings({ weapon: Weapon.EPEE, category: Category.SENIOR }),
      ...extra,
    } as never,
  });
  for (let i = 0; i < 8; i++)
    db.addFencer(comp.id, {
      lastName: `NOM${i}`,
      firstName: `P${i}`,
      club: `C${i}`,
      nationality: 'FRA',
      ranking: i + 1,
      status: FencerStatus.CHECKED_IN,
    });
  generatePools(ctx, comp.id, { poolCount: 2 });
  return comp;
}

function referees(competitionId: string, count: number) {
  for (let i = 0; i < count; i++)
    db.createReferee(competitionId, { name: `Arbitre R${i}`, club: `Z${i}` } as never);
  const all = db.getRefereesByCompetition(competitionId);
  for (const r of all) db.updateReferee(r.id, { status: 'available' } as never);
  return all;
}

/** Poules jouées, tableau de 8 tiré : tour de 8 (quarts, 4 matchs), demies, finale */
function toTableau(competitionId: string, thirdPlaceMatch = false) {
  for (let guard = 0; guard < 50; guard++) {
    const ready = listMatches(ctx, competitionId, { state: 'ready' }).filter(
      m => m.kind === 'pool'
    );
    if (ready.length === 0) break;
    for (const m of ready)
      recordScore(ctx, competitionId, { matchId: m.matchId, scoreA: 5, scoreB: 2 });
  }
  buildBracket(ctx, competitionId, { thirdPlaceMatch });
}

/** Table des rôles : rencontre → [arbitre, rôle] rangés */
function table(competitionId: string) {
  const out = new Map<string, Array<[string, string]>>();
  for (const a of db.refereeAssignments.listByCompetition(competitionId))
    out.set(`${a.targetKind}:${a.targetId}`, [
      ...(out.get(`${a.targetKind}:${a.targetId}`) ?? []),
      [a.refereeId, a.role],
    ]);
  return out;
}

const quarterIds = (competitionId: string) =>
  (
    db.getSessionState(competitionId) as { tableauMatches: Array<{ id: string; round: number }> }
  ).tableauMatches
    .filter(m => m.round === 8)
    .map(m => m.id);

d('setRefereeingSettings : arbitres en formation (docs/adr/0115)', () => {
  it('écrits par le contrat et relus, affectations de poule lues par leur table', async () => {
    const comp = setup();
    referees(comp.id, 2);
    const [first] = db.getRefereesByCompetition(comp.id);
    await call('setRefereeingSettings', { competitionId: comp.id, trainees: [first.id] });
    expect(db.getCompetition(comp.id)?.settings?.refereeing?.trainees).toEqual([first.id]);
  });
});

d('assignReferees scope tableauRound (ADR-0014, ADR-0084 §5)', () => {
  it('P puis A et V selon le réglage, écrits dans la table, principal en session et en base', async () => {
    const comp = setup();
    referees(comp.id, 12);
    toTableau(comp.id);
    await call('setRefereeingSettings', {
      competitionId: comp.id,
      roles: { assistant: { fromRound: 8 }, video: { fromRound: 8 } },
    });
    const out = await call('assignReferees', {
      competitionId: comp.id,
      scope: 'tableauRound',
      round: 8,
    });
    const quarters = quarterIds(comp.id);
    expect(quarters).toHaveLength(4);
    expect(out.matchAssignments).toHaveLength(12);
    expect(out.unassignedMatches).toEqual([]);
    const rows = table(comp.id);
    const posted: string[] = [];
    for (const id of quarters) {
      const list = rows.get(`match:${comp.id}-${id}`)!;
      expect(list.map(([, role]) => role)).toEqual(['P', 'A', 'V']);
      posted.push(...list.map(([ref]) => ref));
      // Principal recopié dans matches.referee_id et dans l'état de session
      expect(db.getMatch(`${comp.id}-${id}`)?.referee?.id ?? null).toBe(list[0][0]);
    }
    // Un tour, un créneau : douze arbitres distincts
    expect(new Set(posted).size).toBe(12);
    const state = (await call('getCompetitionState', { competitionId: comp.id })).state as {
      tableauMatches: Array<{
        id: string;
        referee: { id: string } | null;
        refereeRoles: Array<{ referee: { id: string }; role: string }>;
      }>;
    };
    for (const id of quarters) {
      const m = state.tableauMatches.find(x => x.id === id)!;
      expect(m.refereeRoles.map(r => [r.referee.id, r.role])).toEqual(
        rows.get(`match:${comp.id}-${id}`)
      );
      expect(m.referee?.id).toBe(m.refereeRoles[0].referee.id);
    }
    // État de session : le principal seul, ni assistant ni vidéo (docs/adr/0084 §2)
    const session = db.getSessionState(comp.id) as {
      tableauMatches: Array<{ id: string; referees?: Array<{ id: string }> }>;
    };
    for (const id of quarters) {
      const m = session.tableauMatches.find(x => x.id === id)!;
      expect(m.referees?.map(r => r.id)).toEqual([rows.get(`match:${comp.id}-${id}`)![0][0]]);
    }
  });

  it('jamais deux rencontres simultanées : arbitres en nombre insuffisant, rôles manquants signalés', async () => {
    const comp = setup();
    referees(comp.id, 6);
    toTableau(comp.id);
    await call('setRefereeingSettings', {
      competitionId: comp.id,
      roles: { assistant: { fromRound: 8 } },
    });
    const out = await call('assignReferees', {
      competitionId: comp.id,
      scope: 'tableauRound',
      round: 8,
    });
    const posted = [...table(comp.id).values()].flat().map(([ref]) => ref);
    expect(posted).toHaveLength(6);
    expect(new Set(posted).size).toBe(6);
    expect(out.unassignedMatches.map((u: { role: string }) => u.role)).toEqual(['A', 'A']);
    expect(out.warnings).toHaveLength(2);
  });

  it.each([
    [2, 3],
    [3, 2],
  ])('tour %i puis %i : finale et petite finale simultanées (#2931)', async (first, then) => {
    const comp = setup();
    referees(comp.id, 1);
    toTableau(comp.id, true);
    const assign = (round: number, replace = false) =>
      call('assignReferees', {
        competitionId: comp.id,
        scope: 'tableauRound',
        round,
        replace,
      });
    expect((await assign(first)).matchAssignments).toHaveLength(1);
    for (const replace of [false, true]) {
      const out = await assign(then, replace);
      expect(out.matchAssignments).toEqual([]);
      expect(out.unassignedMatches.map((u: { role: string }) => u.role)).toEqual(['P']);
    }
  });

  it('petite finale : assistant et vidéo selon le réglage à partir des demies (#2931)', async () => {
    const comp = setup();
    referees(comp.id, 3);
    toTableau(comp.id, true);
    await call('setRefereeingSettings', {
      competitionId: comp.id,
      roles: { assistant: { fromRound: 4 }, video: { fromRound: 4 } },
    });
    const out = await call('assignReferees', {
      competitionId: comp.id,
      scope: 'tableauRound',
      round: 3,
    });
    expect(out.matchAssignments.map((a: { role: string }) => a.role)).toEqual(['P', 'A', 'V']);
  });

  it('sans replace : matchs déjà arbitrés gardés, leurs arbitres occupés sur le tour', async () => {
    const comp = setup();
    // Trois arbitres : l'un tient déjà un quart, deux restent pour les trois autres
    const refs = referees(comp.id, 3);
    toTableau(comp.id);
    const [first] = quarterIds(comp.id);
    await call('assignMatches', {
      competitionId: comp.id,
      matches: [{ matchId: first, referees: [{ refereeId: refs[0].id, role: 'P' }] }],
    });
    const out = await call('assignReferees', {
      competitionId: comp.id,
      scope: 'tableauRound',
      round: 8,
    });
    expect(out.matchAssignments).toHaveLength(2);
    expect(
      out.matchAssignments.some((a: { refereeId: string }) => a.refereeId === refs[0].id)
    ).toBe(false);
    expect(out.unassignedMatches.map((u: { role: string }) => u.role)).toEqual(['P']);
    expect(table(comp.id).get(`match:${comp.id}-${first}`)).toEqual([[refs[0].id, 'P']]);
    // replace : le tour entier réaffecté, trois matchs pourvus
    const all = await call('assignReferees', {
      competitionId: comp.id,
      scope: 'tableauRound',
      round: 8,
      replace: true,
    });
    expect(all.matchAssignments).toHaveLength(3);
  });

  it('dryRun : rien d’écrit ; tour inconnu : match_not_found', async () => {
    const comp = setup();
    referees(comp.id, 4);
    toTableau(comp.id);
    const preview = await call('assignReferees', {
      competitionId: comp.id,
      scope: 'tableauRound',
      round: 8,
      dryRun: true,
    });
    expect(preview.matchAssignments).toHaveLength(4);
    expect(table(comp.id).size).toBe(0);
    await expect(
      call('assignReferees', { competitionId: comp.id, scope: 'tableauRound', round: 64 })
    ).rejects.toMatchObject({ code: 'match_not_found' });
  });

  it('contrat : round exigé avec tableauRound, et seulement avec lui', async () => {
    const comp = setup();
    await expect(
      call('assignReferees', { competitionId: comp.id, scope: 'tableauRound' })
    ).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(
      call('assignReferees', { competitionId: comp.id, round: 8 })
    ).rejects.toMatchObject({ code: 'invalid_input' });
  });
});

d('assignReferees scope pools : seconde passe assistant (ADR-0084 §3, §4)', () => {
  it('réglage assistant.pools : P et A par poule, quatre arbitres distincts', async () => {
    const comp = setup();
    referees(comp.id, 4);
    await call('setRefereeingSettings', {
      competitionId: comp.id,
      roles: { assistant: { pools: true } },
    });
    const out = await call('assignReferees', { competitionId: comp.id });
    expect(out.assignments.map((a: { role: string }) => a.role).sort()).toEqual([
      'A',
      'A',
      'P',
      'P',
    ]);
    const pools = [...table(comp.id).entries()].filter(([k]) => k.startsWith('pool:'));
    expect(pools).toHaveLength(2);
    for (const [, list] of pools) expect(list.map(([, role]) => role)).toEqual(['P', 'A']);
    expect(new Set(pools.flatMap(([, l]) => l.map(([ref]) => ref))).size).toBe(4);
  });

  it('sans réglage : principaux seulement', async () => {
    const comp = setup();
    referees(comp.id, 4);
    const out = await call('assignReferees', { competitionId: comp.id });
    expect(out.assignments.map((a: { role: string }) => a.role)).toEqual(['P', 'P']);
  });
});

d('compatibilité maxRefereesPerMatch ; maxRefereesPerPool plus lu (ADR-0084 §4 amendé)', () => {
  it('maxRefereesPerPool ignoré ; maxRefereesPerMatch ≥ 2 : assistant dans tout le tableau, jamais écrit', async () => {
    const comp = setup({ maxRefereesPerPool: 2, maxRefereesPerMatch: 2 });
    referees(comp.id, 8);
    const pools = await call('assignReferees', { competitionId: comp.id });
    expect(pools.assignments.map((a: { role: string }) => a.role)).toEqual(['P', 'P']);
    toTableau(comp.id);
    const quarters = await call('assignReferees', {
      competitionId: comp.id,
      scope: 'tableauRound',
      round: 8,
      replace: true,
    });
    expect(quarters.matchAssignments.filter((a: { role: string }) => a.role === 'A')).toHaveLength(
      4
    );
    expect(quarters.matchAssignments.some((a: { role: string }) => a.role === 'V')).toBe(false);
    // Réglage des rôles enregistré champ par champ : la compatibilité reste relue, jamais écrite
    const set = await call('setRefereeingSettings', {
      competitionId: comp.id,
      roles: { video: { fromRound: 2 } },
    });
    expect(set.refereeing.roles.assistant).toEqual({ pools: false, fromRound: 'all' });
    expect(set.refereeing.roles.video.fromRound).toBe(2);
    expect(db.getCompetition(comp.id)!.settings.refereeing?.roles).toEqual({
      video: { fromRound: 2 },
    });
    // null enregistré : jamais, l'ancien réglage n'est plus relu
    const off = await call('setRefereeingSettings', {
      competitionId: comp.id,
      roles: { assistant: { fromRound: null } },
    });
    expect(off.refereeing.roles.assistant.fromRound).toBeNull();
  });
});

d('tableauRound : replace, occupés, groupes (ADR-0084 §5, §6)', () => {
  it('replace : un match sans principal trouvé perd ses anciens arbitres ; chaque arbitre sur un quart au plus', async () => {
    const comp = setup();
    toTableau(comp.id);
    const quarters = quarterIds(comp.id);
    const tableau = (
      db.getSessionState(comp.id) as {
        tableauMatches: Array<{ id: string; fencerA: { club: string } | null; referee: unknown }>;
      }
    ).tableauMatches;
    // Trois arbitres du club d'un tireur du premier quart : aucun n'y est neutre
    const club = tableau.find(m => m.id === quarters[0])!.fencerA!.club;
    for (let i = 0; i < 3; i++) db.createReferee(comp.id, { name: `Arbitre R${i}`, club } as never);
    const refs = db.getRefereesByCompetition(comp.id);
    for (const r of refs) db.updateReferee(r.id, { status: 'available' } as never);
    // Premier quart arbitré à la main (non neutre, accepté)
    await call('assignMatches', {
      competitionId: comp.id,
      matches: [{ matchId: quarters[0], referees: [{ refereeId: refs[0].id, role: 'P' }] }],
    });
    const out = await call('assignReferees', {
      competitionId: comp.id,
      scope: 'tableauRound',
      round: 8,
      replace: true,
    });
    expect(out.matchAssignments).toHaveLength(3);
    const posted = [...table(comp.id).values()].flat().map(([ref]) => ref);
    expect(posted).toHaveLength(3);
    expect(new Set(posted).size).toBe(3);
    // Le premier quart : ni table, ni colonne, ni principal en session
    expect(table(comp.id).has(`match:${comp.id}-${quarters[0]}`)).toBe(false);
    expect(db.getMatch(`${comp.id}-${quarters[0]}`)?.referee ?? null).toBeNull();
    const inSession = (
      db.getSessionState(comp.id) as { tableauMatches: Array<{ id: string; referee: unknown }> }
    ).tableauMatches.find(m => m.id === quarters[0])!;
    expect(inSession.referee).toBeNull();
  });

  it('sans replace : un match qui a déjà son principal n’est pas complété d’un assistant', async () => {
    const comp = setup();
    const refs = referees(comp.id, 6);
    toTableau(comp.id);
    await call('setRefereeingSettings', {
      competitionId: comp.id,
      roles: { assistant: { fromRound: 8 } },
    });
    const [first] = quarterIds(comp.id);
    await call('assignMatches', {
      competitionId: comp.id,
      matches: [{ matchId: first, referees: [{ refereeId: refs[0].id, role: 'P' }] }],
    });
    await call('assignReferees', { competitionId: comp.id, scope: 'tableauRound', round: 8 });
    expect(table(comp.id).get(`match:${comp.id}-${first}`)).toEqual([[refs[0].id, 'P']]);
  });

  it('arbitre occupé sur une autre épreuve de la journée, ou absent : dans aucun rôle', async () => {
    const comp = setup();
    const refs = referees(comp.id, 12);
    toTableau(comp.id);
    await call('setRefereeingSettings', {
      competitionId: comp.id,
      roles: { assistant: { fromRound: 8 }, video: { fromRound: 8 } },
    });
    const [busy, late] = refs;
    vi.spyOn(db.eventDays, 'getCompetitionDayId').mockReturnValue('d1');
    vi.spyOn(db.eventDays, 'getLinks').mockReturnValue({ [busy.id]: 'dr1', [late.id]: 'dr2' });
    vi.spyOn(db.eventDays, 'getAssignments').mockReturnValue([
      {
        dayRefereeId: 'dr1',
        competitionId: 'autre',
        competitionTitle: 'Autre épreuve',
        refereeId: 'x',
        kind: 'pool',
        number: 1,
        strip: 1,
      },
    ] as never);
    vi.spyOn(db.dayUnavailability, 'list').mockReturnValue([
      {
        id: 'w1',
        eventDayId: 'd1',
        resource: 'referee',
        dayRefereeId: 'dr2',
        strip: null,
        start: null,
        end: new Date(Date.now() + 3 * 3_600_000).toISOString(),
        reason: 'arrival',
        createdAt: '',
        updatedAt: '',
      },
    ] as never);
    const out = await call('assignReferees', {
      competitionId: comp.id,
      scope: 'tableauRound',
      round: 8,
    });
    // 10 arbitres libres pour 12 places : aucun rôle pour les deux écartés
    expect(out.matchAssignments).toHaveLength(10);
    const posted = [...table(comp.id).values()].flat().map(([ref]) => ref);
    expect(posted).not.toContain(busy.id);
    expect(posted).not.toContain(late.id);
  });

  it('tableaux des groupes : le tour de chaque groupe, un seul créneau', async () => {
    const comp = db.createCompetition({
      title: 'Groupes',
      date: new Date('2026-12-16'),
      weapon: Weapon.EPEE,
      gender: Gender.MIXED,
      category: Category.SENIOR,
      settings: {
        ...buildDefaultCompetitionSettings({ weapon: Weapon.EPEE, category: Category.SENIOR }),
        postPoolSplitCriteria: 'gender',
      } as never,
    });
    for (let i = 0; i < 8; i++)
      db.addFencer(comp.id, {
        lastName: `NOM${i}`,
        firstName: `P${i}`,
        gender: i % 2 === 0 ? Gender.FEMALE : Gender.MALE,
        club: `C${i}`,
        ranking: i + 1,
        status: FencerStatus.CHECKED_IN,
      });
    generatePools(ctx, comp.id, { poolCount: 2 });
    for (let guard = 0; guard < 50; guard++) {
      const ready = listMatches(ctx, comp.id, { state: 'ready' }).filter(m => m.kind === 'pool');
      if (ready.length === 0) break;
      for (const m of ready)
        recordScore(ctx, comp.id, { matchId: m.matchId, scoreA: 5, scoreB: 2 });
    }
    await call('generateTableau', { competitionId: comp.id, group: 'F' });
    await call('generateTableau', { competitionId: comp.id, group: 'M' });
    referees(comp.id, 4);
    const out = await call('assignReferees', {
      competitionId: comp.id,
      scope: 'tableauRound',
      round: 4,
    });
    const groups = (
      db.getSessionState(comp.id) as {
        groupTableaux: Record<
          string,
          { tableauMatches: Array<{ id: string; round: number; referee: { id: string } | null }> }
        >;
      }
    ).groupTableaux;
    const semis = Object.values(groups).flatMap(g => g.tableauMatches.filter(m => m.round === 4));
    expect(semis).toHaveLength(4);
    expect(out.matchAssignments).toHaveLength(4);
    // Chaque demie de chaque groupe a son principal en session, quatre arbitres distincts
    expect(new Set(semis.map(m => m.referee?.id)).size).toBe(4);
  });
});

d('assignReferees scope pools : poule dédoublée (ADR-0084 §1, §3 amendés)', () => {
  it('un principal et un assistant par piste, écrits avec leur piste', async () => {
    const comp = setup();
    referees(comp.id, 8);
    const pools = (db.getSessionState(comp.id) as { pools: Array<Record<string, any>> }).pools;
    await call('generatePools', {
      competitionId: comp.id,
      composition: pools.map((p, i) => ({
        poolId: p.id,
        number: p.number,
        fencerIds: p.fencers.map((f: { id: string }) => f.id),
        matches: p.matches.map((m: Record<string, any>) => ({
          matchId: m.id,
          fencerAId: m.fencerA.id,
          fencerBId: m.fencerB.id,
        })),
        strips: [i * 2 + 1, i * 2 + 2],
      })),
      replace: true,
    });
    await call('setRefereeingSettings', {
      competitionId: comp.id,
      roles: { assistant: { pools: true } },
    });
    const out = await call('assignReferees', { competitionId: comp.id });
    expect(out.assignments).toHaveLength(8);
    // Rang de la piste de chaque arbitre posé : P puis A sur chaque piste
    for (const n of [1, 2])
      expect(
        out.assignments
          .filter((a: { poolNumber: number }) => a.poolNumber === n)
          .map((a: { role: string; strip: number }) => `${a.role}${a.strip}`)
      ).toEqual(['P0', 'P1', 'A0', 'A1']);
    for (const [key, list] of table(comp.id)) {
      if (!key.startsWith('pool:')) continue;
      expect(list.map(([, role]) => role)).toEqual(['P', 'P', 'A', 'A']);
    }
    const rows = db.refereeAssignments
      .listByCompetition(comp.id)
      .filter(a => a.targetKind === 'pool' && a.role === 'A');
    expect(rows.map(a => a.strip).sort()).toEqual([0, 0, 1, 1]);
    expect(
      new Set(db.refereeAssignments.listByCompetition(comp.id).map(a => a.refereeId)).size
    ).toBe(8);
  });
});

d('assignMatches : sans plafond d’arbitres par poule (ADR-0053, 0084 §1 amendées)', () => {
  it('onze arbitres acceptés, dans l’ordre : P puis dix A', async () => {
    const comp = setup();
    const refs = referees(comp.id, 11);
    const pool = (db.getSessionState(comp.id) as { pools: Array<{ id: string }> }).pools[0];
    await call('assignMatches', {
      competitionId: comp.id,
      pools: [{ poolId: pool.id, refereeIds: refs.map(r => r.id) }],
    });
    const list = table(comp.id).get(`pool:${pool.id}`)!;
    expect(list.map(([ref]) => ref)).toEqual(refs.map(r => r.id));
    expect(list.map(([, role]) => role)).toEqual(['P', ...Array(10).fill('A')]);
    await call('assignMatches', {
      competitionId: comp.id,
      pools: [
        {
          poolId: pool.id,
          referees: refs.map((r, i) => ({ refereeId: r.id, role: i === 0 ? 'P' : 'A' })),
        },
      ],
    });
    expect(table(comp.id).get(`pool:${pool.id}`)).toHaveLength(11);
  });
});

d('assignReferees : matchs verrouillés et consolations (docs/adr/0084 §5, #2975)', () => {
  const poolsOf = (competitionId: string) =>
    (db.getSessionState(competitionId) as { pools: any[] }).pools;

  it('poule : le principal du match verrouillé devient celui de la poule, tenu nulle part ailleurs', async () => {
    const comp = setup();
    const refs = referees(comp.id, 4);
    const locked = poolsOf(comp.id)[1].matches[0].id;
    await call('assignReferee', { competitionId: comp.id, matchId: locked, refereeId: refs[0].id });
    const out = await call('assignReferees', {
      competitionId: comp.id,
      replace: true,
      lockedMatchIds: [locked],
    });
    const byPool = new Map(out.assignments.map((a: any) => [a.poolNumber, a.refereeId]));
    expect(byPool.get(2)).toBe(refs[0].id);
    expect(byPool.get(1)).not.toBe(refs[0].id);
    expect(table(comp.id).get(`match:${locked}`)).toEqual([[refs[0].id, 'P']]);
  });

  it('poule : les arbitres d’un second match verrouillé restent les siens', async () => {
    const comp = setup();
    const refs = referees(comp.id, 4);
    const [first, second] = poolsOf(comp.id)[0].matches.map((m: any) => m.id);
    for (const [matchId, r] of [
      [first, refs[0]],
      [second, refs[1]],
    ] as const)
      await call('assignReferee', { competitionId: comp.id, matchId, refereeId: r.id });
    const out = await call('assignReferees', {
      competitionId: comp.id,
      replace: true,
      lockedMatchIds: [first, second],
    });
    const byPool = new Map(out.assignments.map((a: any) => [a.poolNumber, a.refereeId]));
    expect(byPool.get(1)).toBe(refs[0].id);
    expect(byPool.get(2)).not.toBe(refs[1].id);
    expect(table(comp.id).get(`match:${second}`)).toEqual([[refs[1].id, 'P']]);
  });

  it('poule : A du match verrouillé gardé, y compris hérité de sa poule', async () => {
    const comp = setup();
    const refs = referees(comp.id, 6);
    const [own, inherited] = poolsOf(comp.id)[0].matches.map((m: any) => m.id);
    for (const [refereeId, role] of [
      [refs[0].id, 'P'],
      [refs[1].id, 'A'],
    ])
      await call('assignReferee', { competitionId: comp.id, poolNumber: 1, refereeId, role });
    await call('assignReferee', {
      competitionId: comp.id,
      matchId: own,
      refereeId: refs[2].id,
      role: 'A',
    });
    const ownBefore = table(comp.id).get(`match:${own}`);
    // Le principal de la poule change (verrou sur un autre match) : l'héritier garde les siens
    const other = poolsOf(comp.id)[0].matches[2].id;
    await call('assignReferee', { competitionId: comp.id, matchId: other, refereeId: refs[3].id });
    await call('assignReferees', {
      competitionId: comp.id,
      replace: true,
      lockedMatchIds: [other, own, inherited],
    });
    expect(table(comp.id).get(`match:${own}`)).toEqual(ownBefore);
    expect(table(comp.id).get(`match:${inherited}`)).toEqual(
      expect.arrayContaining([
        [refs[0].id, 'P'],
        [refs[1].id, 'A'],
      ])
    );
  });

  it('poule : même arbitre verrouillé sur deux poules, principal des deux', async () => {
    const comp = setup();
    const refs = referees(comp.id, 4);
    const locked = poolsOf(comp.id).map(p => p.matches[0].id);
    for (const matchId of locked)
      await call('assignReferee', { competitionId: comp.id, matchId, refereeId: refs[0].id });
    const out = await call('assignReferees', {
      competitionId: comp.id,
      replace: true,
      lockedMatchIds: locked,
    });
    expect(out.assignments.map((a: any) => a.refereeId)).toEqual([refs[0].id, refs[0].id]);
  });

  it('poule : arbitre verrouillé non pointé, gardé pour sa poule seulement', async () => {
    const comp = setup();
    const refs = referees(comp.id, 3);
    const locked = poolsOf(comp.id)[0].matches[0].id;
    await call('assignReferee', { competitionId: comp.id, matchId: locked, refereeId: refs[0].id });
    db.updateReferee(refs[0].id, { status: 'unavailable' } as never);
    const out = await call('assignReferees', {
      competitionId: comp.id,
      replace: true,
      lockedMatchIds: [locked],
    });
    expect(out.assignments[0].refereeId).toBe(refs[0].id);
    expect(out.assignments[1].refereeId).not.toBe(refs[0].id);
  });

  it('replace : une poule terminée garde son arbitre', async () => {
    const comp = setup();
    const refs = referees(comp.id, 4);
    await call('assignReferee', { competitionId: comp.id, poolNumber: 1, refereeId: refs[3].id });
    for (const m of poolsOf(comp.id)[0].matches)
      recordScore(ctx, comp.id, { matchId: m.id, scoreA: 5, scoreB: 2 });
    const out = await call('assignReferees', { competitionId: comp.id, replace: true });
    expect(out.assignments.map((a: any) => a.poolNumber)).toEqual([2]);
    expect(poolsOf(comp.id)[0].referees[0].id).toBe(refs[3].id);
  });

  it('manques : créneaux sans principal en identifiants', async () => {
    const comp = setup();
    const refs = referees(comp.id, 1);
    db.updateReferee(refs[0].id, { club: 'C0' } as never);
    const out = await call('assignReferees', { competitionId: comp.id, replace: true });
    expect(out.shortages[0]).toMatchObject({
      missing: 1,
      slots: [expect.objectContaining({ kind: 'pool' })],
      conflicts: [expect.objectContaining({ refereeId: refs[0].id, reasons: ['club'] })],
    });
  });

  it('tableau : match verrouillé gardé, ses arbitres occupés sur le tour', async () => {
    const comp = setup();
    const refs = referees(comp.id, 8);
    toTableau(comp.id);
    const [locked] = quarterIds(comp.id);
    await call('assignReferee', { competitionId: comp.id, matchId: locked, refereeId: refs[0].id });
    const out = await call('assignReferees', {
      competitionId: comp.id,
      scope: 'tableauRound',
      round: 8,
      replace: true,
      lockedMatchIds: [locked],
    });
    expect(out.matchAssignments).toHaveLength(3);
    expect(out.matchAssignments.map((a: any) => a.matchId)).not.toContain(locked);
    expect(out.matchAssignments.map((a: any) => a.refereeId)).not.toContain(refs[0].id);
  });

  it('tableau : A et V du match verrouillé gardés et occupés sur le tour', async () => {
    const comp = setup();
    const refs = referees(comp.id, 12);
    toTableau(comp.id);
    await call('setRefereeingSettings', {
      competitionId: comp.id,
      roles: { assistant: { fromRound: 8 }, video: { fromRound: 8 } },
    });
    const [locked] = quarterIds(comp.id);
    for (const [i, role] of (['P', 'A', 'V'] as const).entries())
      await call('assignReferee', {
        competitionId: comp.id,
        matchId: locked,
        refereeId: refs[i].id,
        role,
      });
    const key = `match:${comp.id}-${locked}`;
    const before = table(comp.id).get(key);
    const out = await call('assignReferees', {
      competitionId: comp.id,
      scope: 'tableauRound',
      round: 8,
      replace: true,
      lockedMatchIds: [locked],
    });
    expect(before).toHaveLength(3);
    expect(table(comp.id).get(key)).toEqual(before);
    const used = out.matchAssignments.map((a: any) => a.refereeId);
    for (const r of refs.slice(0, 3)) expect(used).not.toContain(r.id);
  });

  it('tableau : consolations et consolante du même tour affectées', async () => {
    const comp = setup();
    referees(comp.id, 12);
    toTableau(comp.id);
    const session = db.getSessionState(comp.id) as any;
    const [quarter] = session.tableauMatches.filter((m: any) => m.round === 8);
    const extra = (id: string) => ({ ...quarter, id });
    db.saveSessionState(comp.id, {
      ...session,
      consolationBrackets: [
        {
          id: 'b1',
          name: 'B',
          firstPlace: 9,
          matches: [extra('b1-8-1')],
          size: 8,
          isComplete: false,
          sourceRound: 16,
          parentBracketId: 'main',
        },
      ],
      plate: {
        id: 'plate',
        size: 8,
        matches: [extra('plate-8-1')],
        isComplete: false,
        entrants: [],
      },
    });
    const out = await call('assignReferees', {
      competitionId: comp.id,
      scope: 'tableauRound',
      round: 8,
    });
    const ids = out.matchAssignments.map((a: any) => a.matchId);
    expect(ids).toEqual(expect.arrayContaining(['b1-8-1', 'plate-8-1']));
    const after = db.getSessionState(comp.id) as any;
    expect(after.consolationBrackets[0].matches[0].referee).toBeTruthy();
    expect(after.plate.matches[0].referee).toBeTruthy();
  });

  it('composition et lockedMatchIds : refusés ensemble (les poules provisoires n’ont pas de match)', async () => {
    const comp = setup();
    referees(comp.id, 2);
    const composition = poolsOf(comp.id).map(p => ({
      number: p.number,
      fencerIds: p.fencers.map((x: any) => x.id),
    }));
    await expect(
      call('assignReferees', {
        competitionId: comp.id,
        composition,
        dryRun: true,
        lockedMatchIds: [poolsOf(comp.id)[0].matches[0].id],
      })
    ).rejects.toMatchObject({ code: 'invalid_input' });
  });
});
