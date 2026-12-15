/**
 * Poule dédoublée par le moteur (#2714, docs/adr/0074), base SQLite réelle : tirage avec la
 * composition ou la formule, journal, piste de chaque match en base, autres pistes après le
 * tirage, arbitres un par piste (à la main, par assignMatches, par le moteur d'affectation),
 * lectures de la journée.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, FencerStatus, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import {
  flatSettingsOf,
  formulaOf,
  type FormulaV2,
} from '../../../shared/domain/formula/formulaV2';
import { projectCompetition } from '../../../shared/domain/journal/projectCompetition';
import type { CommandContext } from './context';
import { generatePools } from './sport';
import { readJournal } from './eventLog';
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
  strip?: number;
  strips?: number[];
  fencers: { id: string }[];
  referees?: { id: string }[];
  matches: {
    id: string;
    number: number;
    strip?: number;
    fencerA: { id: string };
    fencerB: { id: string };
    referee?: { id: string };
  }[];
}

const sessionPools = (competitionId: string) =>
  (db.getSessionState(competitionId) as { pools: SessionPool[] }).pools;
const call = (op: string, input: Record<string, unknown>) =>
  invoke(ctx, op as never, input as never);

const settingsBase = buildDefaultCompetitionSettings({
  weapon: Weapon.EPEE,
  category: Category.SENIOR,
});

/** `count` tireurs pointés de clubs distincts ; formule à `stripsPerPool` pistes par poule */
function setup(count: number, stripsPerPool?: number, pool: Record<string, unknown> = {}) {
  const ctxF = { weapon: Weapon.EPEE, category: Category.SENIOR, settings: settingsBase };
  const base = formulaOf(ctxF as never);
  const f: FormulaV2 = {
    ...base,
    phases: base.phases.map(p =>
      p.kind === 'pool' ? { ...p, ...(stripsPerPool ? { stripsPerPool } : {}), ...pool } : p
    ),
  };
  const comp = db.createCompetition({
    title: 'Poule dédoublée',
    date: new Date('2026-12-12'),
    weapon: Weapon.EPEE,
    gender: Gender.MALE,
    category: Category.SENIOR,
    settings: { ...settingsBase, ...flatSettingsOf(f), formula: f } as never,
  });
  for (let i = 0; i < count; i++) {
    db.addFencer(comp.id, {
      lastName: `NOM${i}`,
      firstName: `P${i}`,
      club: `C${i}`,
      nationality: 'FRA',
      ranking: i + 1,
      status: FencerStatus.CHECKED_IN,
    });
  }
  return comp;
}

/** Composition de l'écran à partir des poules tirées, pistes par numéro de poule */
function composition(competitionId: string, strips: Record<number, number[]> = {}) {
  return sessionPools(competitionId).map(p => ({
    poolId: p.id,
    number: p.number,
    fencerIds: p.fencers.map(f => f.id),
    matches: p.matches.map(m => ({
      matchId: m.id,
      fencerAId: m.fencerA.id,
      fencerBId: m.fencerB.id,
    })),
    ...(strips[p.number] ? { strips: strips[p.number] } : {}),
  }));
}

function referee(competitionId: string, club: string) {
  db.createReferee(competitionId, { name: `Arbitre ${club}`, club, nationality: 'FRA' } as never);
  const r = db.getRefereesByCompetition(competitionId).find(x => x.club === club)!;
  db.updateReferee(r.id, { status: 'available' } as never);
  return r;
}

let lastGenerate: unknown;

/** Poule de 8 (cas du CD44) tirée par la composition sur les pistes 4 et 5 */
async function cd44() {
  const comp = setup(8);
  generatePools(ctx, comp.id, { poolCount: 1 } as never);
  lastGenerate = await call('generatePools', {
    competitionId: comp.id,
    composition: composition(comp.id, { 1: [4, 5] }),
    replace: true,
  });
  return comp;
}

d('generatePools : poule dédoublée (docs/adr/0074 §1-3)', () => {
  it('composition « strips » : ordre en créneaux, piste de chaque match en session et en base', async () => {
    const comp = await cd44();
    const [p] = sessionPools(comp.id);
    expect(p.strips).toEqual([4, 5]);
    expect(p.strip).toBe(4);
    // Sortie de la commande : pistes de chaque poule (docs/adr/0074 §9)
    expect((lastGenerate as { pools: { strips?: number[] }[] }).pools[0].strips).toEqual([4, 5]);
    const ordered = [...p.matches].sort((a, b) => a.number - b.number);
    expect(ordered).toHaveLength(28);
    ordered.forEach((m, k) => expect(m.strip).toBe(k % 2 ? 5 : 4));
    // Créneaux de 2 matchs sans tireur commun
    for (let k = 0; k < 28; k += 2) {
      const ids = [ordered[k], ordered[k + 1]].flatMap(m => [m.fencerA.id, m.fencerB.id]);
      expect(new Set(ids).size).toBe(4);
    }
    expect(ordered.every(m => db.getMatch(m.id)?.strip === m.strip)).toBe(true);
  });

  it('journal : PoolsGenerated porte « strips », rejoué à l’identique', async () => {
    const comp = await cd44();
    const events = readJournal(ctx, comp.id).filter(e => e.type === 'PoolsGenerated');
    const last = events[events.length - 1] as unknown as {
      payload: { pools: Array<{ strips?: number[] }> };
    };
    expect(last.payload.pools[0].strips).toEqual([4, 5]);
    const facts = projectCompetition(db.eventLog.getSince(comp.id));
    expect(JSON.stringify(facts)).toContain('"strips":[4,5]');
  });

  it('refus : plus de ⌊n ÷ 2⌋ pistes, pistes en double, plus de 4 pistes', async () => {
    const comp = setup(6);
    generatePools(ctx, comp.id, { poolCount: 1 } as never);
    const launch = (strips: number[]) =>
      call('generatePools', {
        competitionId: comp.id,
        composition: composition(comp.id, { 1: strips }),
        replace: true,
      });
    await expect(launch([1, 2, 3, 4])).rejects.toMatchObject({ code: 'invalid_composition' });
    await expect(launch([4, 4])).rejects.toMatchObject({ code: 'invalid_composition' });
    // Contrat : 4 pistes au plus
    await expect(launch([1, 2, 3, 4, 5])).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(launch([1, 2, 3])).resolves.toBeTruthy();
  });

  it('composition « refereeIds » : un arbitre par piste, au plus le nombre de pistes (ADR-0053 amendée)', async () => {
    const comp = setup(8);
    generatePools(ctx, comp.id, { poolCount: 1 } as never);
    const ra = referee(comp.id, 'RA');
    const rb = referee(comp.id, 'RB');
    const rc = referee(comp.id, 'RD');
    const withRefs = (ids: string[]) =>
      composition(comp.id, { 1: [4, 5] }).map(c => ({ ...c, refereeIds: ids }));
    await expect(
      call('generatePools', {
        competitionId: comp.id,
        composition: withRefs([ra.id, rb.id, rc.id]),
        replace: true,
      })
    ).rejects.toMatchObject({ code: 'invalid_composition' });
    await call('generatePools', {
      competitionId: comp.id,
      composition: withRefs([ra.id, rb.id]),
      replace: true,
    });
    const [p] = sessionPools(comp.id);
    expect(p.referees?.map(r => r.id)).toEqual([ra.id, rb.id]);
    expect(p.matches.filter(m => m.strip === 4).every(m => m.referee?.id === ra.id)).toBe(true);
    expect(p.matches.filter(m => m.strip === 5).every(m => m.referee?.id === rb.id)).toBe(true);
  });

  it('tour en vagues : poule dédoublée refusée au tirage (docs/adr/0074 §1)', async () => {
    const comp = setup(8, undefined, { boutOrder: 'waves', sizeMin: 4, sizeMax: 8 });
    generatePools(ctx, comp.id, { poolCount: 1 } as never);
    await expect(
      call('generatePools', {
        competitionId: comp.id,
        composition: composition(comp.id, { 1: [4, 5] }),
        replace: true,
      })
    ).rejects.toMatchObject({ code: 'invalid_composition' });
  });

  it('tirage du moteur : pistes par poule de la formule, consécutives, poule après poule', () => {
    const comp = setup(16, 2);
    generatePools(ctx, comp.id, { poolCount: 2 } as never);
    const pools = sessionPools(comp.id);
    expect(pools.map(p => p.strips)).toEqual([
      [1, 2],
      [3, 4],
    ]);
  });
});

d('assignMatches : autres pistes, même nombre (docs/adr/0074 §4)', () => {
  it('les matchs suivent leur série ; un autre nombre est refusé (« Repréparer »)', async () => {
    const comp = await cd44();
    const [p] = sessionPools(comp.id);
    await call('assignMatches', {
      competitionId: comp.id,
      pools: [{ poolId: p.id, strips: [7, 8] }],
    });
    const [moved] = sessionPools(comp.id);
    expect(moved.strips).toEqual([7, 8]);
    // Pas d'événement (docs/adr/0074 §4) : le dernier reste le tirage
    const journal = readJournal(ctx, comp.id);
    expect(journal[journal.length - 1].type).toBe('PoolsGenerated');
    for (const m of moved.matches) {
      const before = p.matches.find(x => x.id === m.id)!;
      expect(m.strip).toBe(before.strip === 4 ? 7 : 8);
      expect(db.getMatch(m.id)?.strip).toBe(m.strip);
    }
    await expect(
      call('assignMatches', { competitionId: comp.id, pools: [{ poolId: p.id, strips: [7] }] })
    ).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(
      call('assignMatches', { competitionId: comp.id, pools: [{ poolId: p.id, strip: 9 }] })
    ).rejects.toMatchObject({ code: 'invalid_input' });
  });

  it('arbitres : un par piste, dans l’ordre des pistes ; plus que de pistes refusé', async () => {
    const comp = await cd44();
    const a = referee(comp.id, 'RA');
    const b = referee(comp.id, 'RB');
    const c = referee(comp.id, 'RC');
    const [p] = sessionPools(comp.id);
    await call('assignMatches', {
      competitionId: comp.id,
      pools: [{ poolId: p.id, refereeIds: [a.id, b.id] }],
    });
    const [done] = sessionPools(comp.id);
    expect(done.referees?.map(r => r.id)).toEqual([a.id, b.id]);
    expect(done.matches.every(m => m.referee?.id === (m.strip === 4 ? a.id : b.id))).toBe(true);
    await expect(
      call('assignMatches', {
        competitionId: comp.id,
        pools: [{ poolId: p.id, refereeIds: [a.id, b.id, c.id] }],
      })
    ).rejects.toMatchObject({ code: 'invalid_input' });
    // Le même arbitre sur deux pistes : refusé, comme par la composition et assignReferee
    // (un seul rôle par rencontre, docs/adr/0084 §6)
    await expect(
      call('assignMatches', {
        competitionId: comp.id,
        pools: [{ poolId: p.id, refereeIds: [a.id, a.id] }],
      })
    ).rejects.toMatchObject({ code: 'referee_already_assigned' });
  });
});

d('assignReferee : arbitre d’une piste (docs/adr/0074 §5)', () => {
  it('piste exigée ; arbitre de sa série ; même arbitre sur deux pistes refusé ; pas de trou', async () => {
    const comp = await cd44();
    const a = referee(comp.id, 'RA');
    const b = referee(comp.id, 'RB');
    await expect(
      call('assignReferee', { competitionId: comp.id, poolNumber: 1, refereeId: a.id })
    ).rejects.toMatchObject({ code: 'invalid_input' });
    // Piste 5 avant la piste 4 : trou refusé
    await expect(
      call('assignReferee', { competitionId: comp.id, poolNumber: 1, strip: 5, refereeId: b.id })
    ).rejects.toMatchObject({ code: 'invalid_input' });
    await call('assignReferee', {
      competitionId: comp.id,
      poolNumber: 1,
      strip: 4,
      refereeId: a.id,
    });
    await expect(
      call('assignReferee', { competitionId: comp.id, poolNumber: 1, strip: 5, refereeId: a.id })
    ).rejects.toMatchObject({ code: 'referee_already_assigned' });
    await call('assignReferee', {
      competitionId: comp.id,
      poolNumber: 1,
      strip: 5,
      refereeId: b.id,
    });
    const [p] = sessionPools(comp.id);
    expect(p.referees?.map(r => r.id)).toEqual([a.id, b.id]);
    expect(p.matches.filter(m => m.strip === 5).every(m => m.referee?.id === b.id)).toBe(true);
    expect(p.matches.filter(m => m.strip === 4).every(m => m.referee?.id === a.id)).toBe(true);
    // Retrait en partant de la dernière piste
    await expect(
      call('assignReferee', { competitionId: comp.id, poolNumber: 1, strip: 4, refereeId: null })
    ).rejects.toMatchObject({ code: 'invalid_input' });
    await call('assignReferee', {
      competitionId: comp.id,
      poolNumber: 1,
      strip: 5,
      refereeId: null,
    });
    await call('assignReferee', {
      competitionId: comp.id,
      poolNumber: 1,
      strip: 4,
      refereeId: null,
    });
    expect(sessionPools(comp.id)[0].referees ?? []).toEqual([]);
  });
});

d('assignReferees : une poule dédoublée vaut N créneaux (ADR-0014 amendée, ADR-0074 §5)', () => {
  it('deux arbitres distincts, chacun sur sa piste', async () => {
    const comp = await cd44();
    referee(comp.id, 'RA');
    referee(comp.id, 'RB');
    const res = (await call('assignReferees', { competitionId: comp.id })) as {
      assignments: Array<{ refereeId: string }>;
    };
    expect(res.assignments).toHaveLength(2);
    const [p] = sessionPools(comp.id);
    const [r4, r5] = p.referees!.map(r => r.id);
    expect(r4).not.toBe(r5);
    expect(p.matches.every(m => m.referee?.id === (m.strip === 4 ? r4 : r5))).toBe(true);
  });

  it('aperçu de la préparation (composition « strips », dryRun) : N créneaux, identique au résultat après le lancement (ADR-0053)', async () => {
    const comp = setup(8);
    generatePools(ctx, comp.id, { poolCount: 1 } as never);
    referee(comp.id, 'RA');
    referee(comp.id, 'RB');
    const draft = composition(comp.id, { 1: [4, 5] });
    const preview = (await call('assignReferees', {
      competitionId: comp.id,
      composition: draft,
      dryRun: true,
    })) as { assignments: Array<{ poolNumber: number; refereeId: string }> };
    expect(preview.assignments).toHaveLength(2);
    expect(new Set(preview.assignments.map(a => a.refereeId)).size).toBe(2);
    // Rien n'est écrit par l'aperçu
    expect(sessionPools(comp.id)[0].referees ?? []).toEqual([]);
    await call('generatePools', { competitionId: comp.id, composition: draft, replace: true });
    const done = (await call('assignReferees', { competitionId: comp.id })) as {
      assignments: Array<{ poolNumber: number; refereeId: string }>;
    };
    expect(done.assignments).toEqual(preview.assignments);
  });

  it('neutralité sur tous les tireurs de la poule, pas seulement ceux d’une piste', async () => {
    const comp = await cd44();
    // Club C0 : celui d'un tireur de la poule, quelle que soit sa série
    const club = referee(comp.id, 'C0');
    const neutral = referee(comp.id, 'RB');
    const res = (await call('assignReferees', { competitionId: comp.id })) as {
      warnings: string[];
    };
    const [p] = sessionPools(comp.id);
    expect(p.referees?.map(r => r.id)).toEqual([neutral.id]);
    expect(p.referees?.some(r => r.id === club.id)).toBe(false);
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('un seul arbitre : la première piste, avertissement pour l’autre', async () => {
    const comp = await cd44();
    const a = referee(comp.id, 'RA');
    const res = (await call('assignReferees', { competitionId: comp.id })) as {
      warnings: string[];
    };
    const [p] = sessionPools(comp.id);
    expect(p.referees?.map(r => r.id)).toEqual([a.id]);
    expect(res.warnings.join(' ')).toContain('piste 5');
  });
});

d('journée : pistes et arbitres d’une poule dédoublée (docs/adr/0074 §3)', () => {
  it('occupation des pistes 4 et 5 ; chaque arbitre sur sa piste', async () => {
    const day = db.eventDays.createDay({ name: 'Samedi', date: '2026-12-12', stripCount: 6 });
    const comp = setup(8);
    db.eventDays.setCompetitionDay(comp.id, day.id);
    generatePools(ctx, comp.id, { poolCount: 1 } as never);
    await call('generatePools', {
      competitionId: comp.id,
      composition: composition(comp.id, { 1: [4, 5] }),
      replace: true,
    });
    for (const n of ['Anne', 'Paul'])
      db.eventDays.createReferee(day.id, { firstName: n, lastName: 'NEUTRE', club: 'Z' });
    db.eventDays.syncCompetition(comp.id);
    const [ra, rb] = db.getRefereesByCompetition(comp.id);
    const [p] = sessionPools(comp.id);
    await call('assignMatches', {
      competitionId: comp.id,
      pools: [{ poolId: p.id, refereeIds: [ra.id, rb.id] }],
    });
    const occupied = db.eventDays
      .getStripOccupation(day.id)
      .filter(s => !s.free)
      .map(s => s.strip);
    expect(occupied).toEqual([4, 5]);
    const strips = Object.fromEntries(
      db.eventDays.getAssignments(day.id).map(a => [a.refereeId, a.strip])
    );
    expect(strips).toEqual({ [ra.id]: 4, [rb.id]: 5 });
  });
});
