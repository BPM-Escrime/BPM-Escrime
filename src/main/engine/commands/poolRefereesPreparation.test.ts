/**
 * Arbitres planifiés dès la préparation des poules (docs/adr/0053), base SQLite réelle :
 * arbitres de la composition écrits au lancement, aperçu d'assignReferees sur des poules
 * provisoires.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, FencerStatus, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import type { CommandContext } from './context';
import { generatePools } from './sport';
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

afterEach(() => {
  db.close();
});

interface SessionPool {
  id: string;
  number: number;
  fencers: { id: string }[];
  referees?: { id: string }[];
  matches: {
    id: string;
    fencerA: { id: string };
    fencerB: { id: string };
    referee?: { id: string };
  }[];
}

const sessionPools = (competitionId: string) =>
  (db.getSessionState(competitionId) as { pools: SessionPool[] }).pools;

/** 8 tireurs français, clubs A/B ; poules tirées une fois pour obtenir une composition d'écran */
function setup(settings: Record<string, unknown> = {}) {
  const comp = db.createCompetition({
    title: 'Préparation',
    date: new Date('2026-12-06'),
    weapon: Weapon.EPEE,
    gender: Gender.MALE,
    category: Category.SENIOR,
    settings: {
      ...buildDefaultCompetitionSettings({ weapon: Weapon.EPEE, category: Category.SENIOR }),
      ...settings,
    } as never,
  });
  for (let i = 0; i < 8; i++) {
    db.addFencer(comp.id, {
      lastName: `NOM${i}`,
      firstName: `P${i}`,
      club: i % 2 ? 'A' : 'B',
      nationality: 'FRA',
      ranking: i + 1,
      status: FencerStatus.CHECKED_IN,
    });
  }
  generatePools(ctx, comp.id, { poolCount: 2 } as never);
  return comp;
}

/** Composition de l'écran (usePoolsLaunch) à partir des poules lancées, arbitres par numéro */
function composition(competitionId: string, refereesByPool: Record<number, string[]> = {}) {
  return sessionPools(competitionId).map(p => ({
    poolId: p.id,
    number: p.number,
    fencerIds: p.fencers.map(f => f.id),
    matches: p.matches.map(m => ({
      matchId: m.id,
      fencerAId: m.fencerA.id,
      fencerBId: m.fencerB.id,
    })),
    ...(refereesByPool[p.number] ? { refereeIds: refereesByPool[p.number] } : {}),
  }));
}

function referee(competitionId: string, name: string, club: string) {
  db.createReferee(competitionId, { name, club, nationality: 'FRA' } as never);
  const r = db.getRefereesByCompetition(competitionId).find(x => x.club === club)!;
  db.updateReferee(r.id, { status: 'available' } as never);
  return r;
}

d('generatePools : arbitres de la composition (docs/adr/0053)', () => {
  it('écrits au lancement sur la poule et ses matchs, en session et en base', async () => {
    const comp = setup();
    const r = referee(comp.id, 'Jean NEUTRE', 'Z');
    const res = (await invoke(ctx, 'generatePools', {
      competitionId: comp.id,
      composition: composition(comp.id, { 1: [r.id] }),
      replace: true,
    })) as { refereeConflicts: unknown[] };
    expect(res.refereeConflicts).toEqual([]);
    const [p1, p2] = sessionPools(comp.id);
    expect(p1.referees?.map(x => x.id)).toEqual([r.id]);
    expect(p1.matches.every(m => m.referee?.id === r.id)).toBe(true);
    expect(p2.referees ?? []).toEqual([]);
    // Même écriture qu'assignReferee : matchs en base
    expect(p1.matches.every(m => db.getMatch(m.id)?.referee?.id === r.id)).toBe(true);
  });

  it('relance avec la composition : les arbitres sont conservés', async () => {
    const comp = setup();
    const r = referee(comp.id, 'Jean NEUTRE', 'Z');
    const launch = () =>
      invoke(ctx, 'generatePools', {
        competitionId: comp.id,
        composition: composition(comp.id, { 2: [r.id] }),
        replace: true,
      });
    await launch();
    await launch();
    expect(sessionPools(comp.id)[1].referees?.map(x => x.id)).toEqual([r.id]);
  });

  it('arbitre non neutre : écrit et signalé dans refereeConflicts', async () => {
    const comp = setup();
    const r = referee(comp.id, 'Anne CLUB', 'A');
    const res = (await invoke(ctx, 'generatePools', {
      competitionId: comp.id,
      composition: composition(comp.id, { 1: [r.id] }),
      replace: true,
    })) as {
      refereeConflicts: Array<{ poolNumber: number; refereeId: string; reasons: string[] }>;
    };
    expect(res.refereeConflicts).toEqual([{ poolNumber: 1, refereeId: r.id, reasons: ['club'] }]);
    expect(sessionPools(comp.id)[0].referees?.map(x => x.id)).toEqual([r.id]);
  });

  it('arbitre pas encore arrivé (docs/adr/0068) : motifs de refereeConflicts inchangés, écrit sans refus', async () => {
    const comp = setup();
    const late = referee(comp.id, 'Jean RETARD', 'Z');
    vi.spyOn(db.eventDays, 'getCompetitionDayId').mockReturnValue('d1');
    vi.spyOn(db.eventDays, 'getLinks').mockReturnValue({ [late.id]: 'dr1' });
    vi.spyOn(db.dayUnavailability, 'list').mockReturnValue([
      {
        id: 'w1',
        eventDayId: 'd1',
        resource: 'referee',
        dayRefereeId: 'dr1',
        strip: null,
        start: null,
        end: new Date(Date.now() + 3 * 3_600_000).toISOString(),
        reason: 'arrival',
        createdAt: '',
        updatedAt: '',
      },
    ]);
    const res = (await invoke(ctx, 'generatePools', {
      competitionId: comp.id,
      composition: composition(comp.id, { 1: [late.id] }),
      replace: true,
    })) as { refereeConflicts: unknown[] };
    expect(res.refereeConflicts).toEqual([]);
    expect(sessionPools(comp.id)[0].referees?.map(x => x.id)).toEqual([late.id]);
  });

  it('arbitre occupé sur une autre épreuve de la journée : écrit et signalé busy_elsewhere (amendement)', async () => {
    const comp = setup();
    const neutral = referee(comp.id, 'Jean OCCUPE', 'Z');
    const nonNeutral = referee(comp.id, 'Anne CLUB', 'A');
    const free = referee(comp.id, 'Paul LIBRE', 'Y');
    // Journée (#1714) : neutral et nonNeutral sur une poule lancée d'une autre épreuve
    vi.spyOn(db.eventDays, 'getCompetitionDayId').mockReturnValue('d1');
    vi.spyOn(db.eventDays, 'getLinks').mockReturnValue({
      [neutral.id]: 'dr1',
      [nonNeutral.id]: 'dr1b',
      [free.id]: 'dr2',
    });
    vi.spyOn(db.eventDays, 'getAssignments').mockReturnValue([
      ...['dr1', 'dr1b'].map(dayRefereeId => ({
        dayRefereeId,
        competitionId: 'autre',
        competitionTitle: 'Autre épreuve',
        refereeId: 'x',
        kind: 'pool' as const,
        number: 1,
        strip: 1,
      })),
      // Occupation sur l'épreuve elle-même : pas un conflit
      {
        dayRefereeId: 'dr2',
        competitionId: comp.id,
        competitionTitle: 'Préparation',
        refereeId: free.id,
        kind: 'pool' as const,
        number: 1,
        strip: 1,
      },
    ]);
    const res = (await invoke(ctx, 'generatePools', {
      competitionId: comp.id,
      composition: composition(comp.id, { 1: [neutral.id], 2: [nonNeutral.id] }),
      replace: true,
    })) as {
      refereeConflicts: Array<{ poolNumber: number; refereeId: string; reasons: string[] }>;
    };
    expect(res.refereeConflicts).toEqual([
      { poolNumber: 1, refereeId: neutral.id, reasons: ['busy_elsewhere'] },
      { poolNumber: 2, refereeId: nonNeutral.id, reasons: ['club', 'busy_elsewhere'] },
    ]);
    // Avertissement sans refus : arbitres écrits
    expect(sessionPools(comp.id).map(p => p.referees?.map(x => x.id))).toEqual([
      [neutral.id],
      [nonNeutral.id],
    ]);
  });

  it('arbitre inconnu : referee_not_found, rien d’écrit', async () => {
    const comp = setup();
    const before = sessionPools(comp.id).map(p => p.id);
    await expect(
      invoke(ctx, 'generatePools', {
        competitionId: comp.id,
        composition: composition(comp.id, { 1: ['inconnu'] }),
        replace: true,
      })
    ).rejects.toMatchObject({ code: 'referee_not_found' });
    expect(sessionPools(comp.id).map(p => p.id)).toEqual(before);
  });

  it('sans plafond : trois arbitres acceptés, ordre conservé (P, A, A) (ADR-0053, 0084 §4 amendées)', async () => {
    // maxRefereesPerPool n'est plus lu : 1 ne limite rien
    const comp = setup({ maxRefereesPerPool: 1 });
    const [a, b, c] = ['Y', 'Z', 'W'].map((club, i) => referee(comp.id, `Arb ${i}`, club));
    await invoke(ctx, 'generatePools', {
      competitionId: comp.id,
      composition: composition(comp.id, { 1: [c.id, a.id, b.id] }),
      replace: true,
    });
    const { state } = (await invoke(ctx, 'getCompetitionState', { competitionId: comp.id })) as {
      state: { pools: Array<{ refereeRoles: Array<{ referee: { id: string }; role: string }> }> };
    };
    expect(state.pools[0].refereeRoles.map(r => [r.referee.id, r.role])).toEqual([
      [c.id, 'P'],
      [a.id, 'A'],
      [b.id, 'A'],
    ]);
  });

  it('onze arbitres sur une poule : acceptés, sans plafond', async () => {
    const comp = setup();
    const ids = Array.from({ length: 11 }, (_, i) => referee(comp.id, `Arb ${i}`, `K${i}`).id);
    await invoke(ctx, 'generatePools', {
      competitionId: comp.id,
      composition: composition(comp.id, { 1: ids }),
      replace: true,
    });
    expect(db.refereeAssignments.listByCompetition(comp.id)).toHaveLength(11);
  });

  it('journal inchangé : PoolsGenerated ne porte pas les arbitres', async () => {
    const comp = setup();
    const r = referee(comp.id, 'Jean NEUTRE', 'Z');
    await invoke(ctx, 'generatePools', {
      competitionId: comp.id,
      composition: composition(comp.id, { 1: [r.id] }),
      replace: true,
    });
    const events = db.eventLog.getSince(comp.id) as Array<{ type: string; payload: unknown }>;
    const generated = events.filter(e => e.type === 'PoolsGenerated');
    const last = generated[generated.length - 1];
    const pools = (last.payload as { pools: Array<Record<string, unknown>> }).pools;
    expect(Object.keys(pools[0]).sort()).toEqual(
      ['fencerIds', 'matches', 'number', 'poolId', 'strip'].sort()
    );
    expect(JSON.stringify(last.payload)).not.toContain(r.id);
  });

  it('deux arbitres, le principal passe sur les matchs', async () => {
    const comp = setup();
    const a = referee(comp.id, 'Jean UN', 'Y');
    const b = referee(comp.id, 'Paul DEUX', 'Z');
    await invoke(ctx, 'generatePools', {
      competitionId: comp.id,
      composition: composition(comp.id, { 1: [a.id, b.id] }),
      replace: true,
    });
    // État de session : le principal seul ; rôles lus dans la table (docs/adr/0084)
    const p1 = sessionPools(comp.id)[0];
    expect(p1.referees?.map(x => x.id)).toEqual([a.id]);
    expect(p1.matches.every(m => m.referee?.id === a.id)).toBe(true);
    const { state } = (await invoke(ctx, 'getCompetitionState', { competitionId: comp.id })) as {
      state: { pools: Array<{ referees: { id: string }[]; refereeRoles: unknown[] }> };
    };
    expect(state.pools[0].referees.map(x => x.id)).toEqual([a.id, b.id]);
    expect(state.pools[0].refereeRoles).toEqual([
      expect.objectContaining({ referee: expect.objectContaining({ id: a.id }), role: 'P' }),
      expect.objectContaining({ referee: expect.objectContaining({ id: b.id }), role: 'A' }),
    ]);
  });

  it('composition « referees » avec rôle ; les deux formes refusées ; doublon : referee_already_assigned (docs/adr/0084 §5-6)', async () => {
    const comp = setup({ maxRefereesPerPool: 2 });
    const a = referee(comp.id, 'Jean UN', 'Y');
    const b = referee(comp.id, 'Paul DEUX', 'Z');
    const withRoles = (referees: unknown[], extra: Record<string, unknown> = {}) =>
      composition(comp.id).map(p => (p.number === 1 ? { ...p, referees, ...extra } : p));
    await expect(
      invoke(ctx, 'generatePools', {
        competitionId: comp.id,
        composition: withRoles([{ refereeId: a.id, role: 'P' }], { refereeIds: [a.id] }),
        replace: true,
      })
    ).rejects.toMatchObject({ code: 'invalid_composition' });
    await expect(
      invoke(ctx, 'generatePools', {
        competitionId: comp.id,
        composition: withRoles([
          { refereeId: a.id, role: 'P' },
          { refereeId: a.id, role: 'A' },
        ]),
        replace: true,
      })
    ).rejects.toMatchObject({ code: 'referee_already_assigned' });
    await expect(
      invoke(ctx, 'generatePools', {
        competitionId: comp.id,
        composition: composition(comp.id, { 1: [a.id, a.id] }),
        replace: true,
      })
    ).rejects.toMatchObject({ code: 'referee_already_assigned' });
    await invoke(ctx, 'generatePools', {
      competitionId: comp.id,
      composition: withRoles([
        { refereeId: b.id, role: 'A' },
        { refereeId: a.id, role: 'P' },
      ]),
      replace: true,
    });
    const p1 = sessionPools(comp.id)[0];
    expect(p1.matches.every(m => m.referee?.id === a.id)).toBe(true);
    expect(db.refereeAssignments.listForTarget('pool', p1.id)).toEqual([
      { refereeId: a.id, role: 'P', strip: 0, position: 0 },
      { refereeId: b.id, role: 'A', strip: 0, position: 0 },
    ]);
  });
});

d('assignReferees : aperçu sur des poules provisoires (docs/adr/0053)', () => {
  it('composition sans dryRun : invalid_composition, rien d’écrit', async () => {
    const comp = setup();
    referee(comp.id, 'Jean NEUTRE', 'Z');
    await expect(
      invoke(ctx, 'assignReferees', { competitionId: comp.id, composition: composition(comp.id) })
    ).rejects.toMatchObject({ code: 'invalid_composition' });
    expect(sessionPools(comp.id).every(p => !p.referees?.length)).toBe(true);
  });

  it('aperçu identique au résultat sur les mêmes poules lancées, sans écriture', async () => {
    const comp = setup();
    referee(comp.id, 'Jean UN', 'Y');
    referee(comp.id, 'Paul DEUX', 'Z');
    const draft = (await invoke(ctx, 'assignReferees', {
      competitionId: comp.id,
      composition: composition(comp.id),
      dryRun: true,
    })) as { assignments: unknown[] };
    const launched = (await invoke(ctx, 'assignReferees', {
      competitionId: comp.id,
      dryRun: true,
    })) as { assignments: unknown[] };
    expect(draft.assignments).toHaveLength(2);
    expect(draft.assignments).toEqual(launched.assignments);
    expect(sessionPools(comp.id).every(p => !p.referees?.length)).toBe(true);
  });

  it('poule à arbitre prévu gardée (sauf replace), les autres proposées', async () => {
    const comp = setup();
    const kept = referee(comp.id, 'Jean UN', 'Y');
    referee(comp.id, 'Paul DEUX', 'Z');
    const res = (await invoke(ctx, 'assignReferees', {
      competitionId: comp.id,
      composition: composition(comp.id, { 1: [kept.id] }),
      dryRun: true,
    })) as { assignments: Array<{ poolNumber: number }> };
    expect(res.assignments.map(a => a.poolNumber)).toEqual([2]);
    const replaced = (await invoke(ctx, 'assignReferees', {
      competitionId: comp.id,
      composition: composition(comp.id, { 1: [kept.id] }),
      replace: true,
      dryRun: true,
    })) as { assignments: Array<{ poolNumber: number }> };
    expect(replaced.assignments.map(a => a.poolNumber)).toEqual([1, 2]);
  });

  it('arbitre occupé sur une autre épreuve de la journée : écarté de l’aperçu', async () => {
    const comp = setup();
    const busy = referee(comp.id, 'Jean OCCUPE', 'Y');
    const free = referee(comp.id, 'Paul LIBRE', 'Z');
    vi.spyOn(db.eventDays, 'getCompetitionDayId').mockReturnValue('d1');
    vi.spyOn(db.eventDays, 'getLinks').mockReturnValue({ [busy.id]: 'dr1', [free.id]: 'dr2' });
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
    ]);
    const res = (await invoke(ctx, 'assignReferees', {
      competitionId: comp.id,
      composition: composition(comp.id),
      dryRun: true,
    })) as {
      assignments: Array<{ refereeId: string }>;
      unassigned: Array<{ conflicts: Array<{ reasons: string[] }> }>;
    };
    expect(res.assignments.length).toBeGreaterThan(0);
    expect(res.assignments.every(a => a.refereeId === free.id)).toBe(true);
    // Sortie d'assignReferees : neutralité seule, jamais busy_elsewhere (amendement de l'ADR-0053)
    const reasons = res.unassigned.flatMap(u => u.conflicts.flatMap(c => c.reasons));
    expect(reasons).not.toContain('busy_elsewhere');
    expect(reasons.every(r => ['club', 'nationality', 'region'].includes(r))).toBe(true);
  });
});
