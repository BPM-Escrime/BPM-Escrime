/**
 * Arbitres multiples avec leur rôle (#2428, docs/adr/0084), base SQLite réelle : rôles écrits
 * par assignMatches et assignReferee, relus après rechargement de la base, un seul rôle par
 * arbitre sur une rencontre, poule dédoublée (un P par piste), XML FIE avec P, A et V.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, FencerStatus, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import { flatSettingsOf, formulaOf } from '../../../shared/domain/formula/formulaV2';
import type { CommandContext } from './context';
import { buildBracket, generatePools, listMatches, recordScore } from './sport';
import { competitionResultsXml } from './exportResults';
import { fieXsdErrors } from '../../../shared/utils/__tests__/fieXsd';
import { invoke } from '../api/engine';

/**
 * Base node:sqlite (toujours en mémoire) partagée par chemin : fermer puis rouvrir un
 * DatabaseManager sur le même chemin relit les mêmes données, comme un fichier.
 */
vi.mock('better-sqlite3-multiple-ciphers', async () => {
  const { NodeSqliteDatabase } = await import('../../../database/testing/nodeSqliteDatabase');
  const byPath = new Map<string, InstanceType<typeof NodeSqliteDatabase>>();
  class SharedDatabase {
    constructor(file?: string) {
      const key = file ?? ':memory:';
      const known = byPath.get(key);
      if (known && key !== ':memory:') return known;
      const created = new NodeSqliteDatabase(key);
      created.close = () => {};
      if (key !== ':memory:') byPath.set(key, created);
      return created;
    }
  }
  return { default: SharedDatabase };
});

const d = hasNodeSqlite ? describe : describe.skip;

let db: DatabaseManager;
let ctx: CommandContext;
let dir: string;

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-roles-'));
  db = new DatabaseManager(path.join(dir, 'roles.db'));
  await db.open();
  ctx = { db, emitChange: () => {} };
});
afterEach(() => {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

/** Fermeture puis réouverture de la base (même fichier) */
async function reload() {
  db.close();
  db = new DatabaseManager(path.join(dir, 'roles.db'));
  await db.open();
  ctx = { db, emitChange: () => {} };
}

/** Lecture SQL brute (colonnes que les dépôts ne rendent plus) */
const rawGet = (sql: string, ...params: unknown[]) =>
  (db as unknown as { db: { prepare(s: string): { get(...p: unknown[]): unknown } } }).db
    .prepare(sql)
    .get(...params) as Record<string, unknown> | undefined;
const journalSize = (competitionId: string) => db.eventLog.getSince(competitionId).length;

const call = (op: string, input: Record<string, unknown>) =>
  invoke(ctx, op as never, input as never);

interface Lite {
  id: string;
}
interface StatePool {
  id: string;
  number: number;
  strips?: number[];
  fencers: Lite[];
  referees?: Lite[];
  refereeRoles?: Array<{ referee: Lite; role: string; strip: number }>;
  matches: Array<{
    id: string;
    strip?: number;
    fencerA: Lite;
    fencerB: Lite;
    referee?: Lite;
    refereeRoles?: Array<{ referee: Lite; role: string; strip: number }>;
  }>;
}
const roles = (list?: Array<{ referee: Lite; role: string }>) =>
  (list ?? []).map(r => [r.referee.id, r.role]);

async function state(competitionId: string) {
  const r = (await call('getCompetitionState', { competitionId })) as {
    state: {
      pools: StatePool[];
      tableauMatches: Array<{
        id: string;
        referee?: Lite;
        refereeRoles?: Array<{ referee: Lite; role: string }>;
      }>;
    };
  };
  return r.state;
}

const settingsBase = buildDefaultCompetitionSettings({
  weapon: Weapon.EPEE,
  category: Category.SENIOR,
});

function setup(count: number) {
  const formula = formulaOf({
    weapon: Weapon.EPEE,
    category: Category.SENIOR,
    settings: settingsBase,
  } as never);
  const comp = db.createCompetition({
    title: 'Arbitres multiples',
    date: new Date('2026-12-15'),
    weapon: Weapon.EPEE,
    gender: Gender.MALE,
    category: Category.SENIOR,
    settings: { ...settingsBase, ...flatSettingsOf(formula), formula } as never,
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

function referee(competitionId: string, club: string) {
  db.createReferee(competitionId, { name: `Arbitre ${club}`, club, nationality: 'FRA' } as never);
  const r = db.getRefereesByCompetition(competitionId).find(x => x.club === club)!;
  db.updateReferee(r.id, { status: 'available' } as never);
  return r;
}

function playAll(competitionId: string, kind: 'pool' | 'bracket') {
  for (let guard = 0; guard < 200; guard++) {
    const ready = listMatches(ctx, competitionId, { state: 'ready' }).filter(m => m.kind === kind);
    if (ready.length === 0) return;
    for (const m of ready)
      recordScore(ctx, competitionId, {
        matchId: m.matchId,
        scoreA: kind === 'pool' ? 5 : 15,
        scoreB: 2,
      });
  }
}

d('rôles enregistrés et relus (docs/adr/0084 §2, §5)', () => {
  it('assignMatches : poule P + A, match de tableau P + A + V ; relus après rechargement', async () => {
    const comp = setup(4);
    const [a, b, c, v] = ['RA', 'RB', 'RC', 'RV'].map(k => referee(comp.id, k));
    generatePools(ctx, comp.id, { poolCount: 1 });
    const [pool] = (await state(comp.id)).pools;
    const journalBefore = journalSize(comp.id);
    await call('assignMatches', {
      competitionId: comp.id,
      pools: [
        {
          poolId: pool.id,
          referees: [
            { refereeId: b.id, role: 'A' },
            { refereeId: a.id, role: 'P' },
          ],
        },
      ],
    });
    // Arbitres hors du journal (docs/adr/0084 §7) ; pools.referee_ids plus écrit (§2)
    expect(journalSize(comp.id)).toBe(journalBefore);
    expect(rawGet('SELECT referee_id, referee_ids FROM pools WHERE id = ?', pool.id)).toEqual({
      referee_id: a.id,
      referee_ids: null,
    });
    playAll(comp.id, 'pool');
    buildBracket(ctx, comp.id, { thirdPlaceMatch: false });
    const semi = listMatches(ctx, comp.id, { state: 'ready' }).find(m => m.kind === 'bracket')!;
    const journalBracket = journalSize(comp.id);
    await call('assignMatches', {
      competitionId: comp.id,
      matches: [
        {
          matchId: semi.matchId,
          referees: [
            { refereeId: v.id, role: 'V' },
            { refereeId: c.id, role: 'P' },
            { refereeId: a.id, role: 'A' },
          ],
        },
      ],
    });
    expect(journalSize(comp.id)).toBe(journalBracket);
    // État de session du match de tableau : le principal seul (§2)
    const sessionSemi = (
      db.getSessionState(comp.id) as {
        tableauMatches: Array<{ id: string; referee?: Lite; referees?: Lite[] }>;
      }
    ).tableauMatches.find(x => x.id === semi.matchId)!;
    expect(sessionSemi.referee?.id).toBe(c.id);
    expect((sessionSemi.referees ?? []).map(r => r.id)).toEqual([c.id]);

    await reload();
    const s = await state(comp.id);
    expect(roles(s.pools[0].refereeRoles)).toEqual([
      [a.id, 'P'],
      [b.id, 'A'],
    ]);
    // Compatibilité : principal en tête, puis assistants ; match de poule hérité de sa poule
    expect(s.pools[0].referees?.map(r => r.id)).toEqual([a.id, b.id]);
    expect(s.pools[0].matches.every(m => m.referee?.id === a.id)).toBe(true);
    expect(roles(s.pools[0].matches[0].refereeRoles)).toEqual([
      [a.id, 'P'],
      [b.id, 'A'],
    ]);
    const m = s.tableauMatches.find(x => x.id === semi.matchId)!;
    expect(roles(m.refereeRoles)).toEqual([
      [c.id, 'P'],
      [a.id, 'A'],
      [v.id, 'V'],
    ]);
    expect(m.referee?.id).toBe(c.id);
    // Session : principal seul ; colonne matches.referee_id : le principal
    const session = db.getSessionState(comp.id) as { pools: StatePool[] };
    expect(session.pools[0].referees?.map(r => r.id)).toEqual([a.id]);
    expect(db.getMatch(`${comp.id}-${semi.matchId}`)?.referee?.id).toBe(c.id);

    const history = (await call('listRefereeMatches', { competitionId: comp.id })) as Array<{
      matchId: string;
      refereeId: string | null;
      referees: Array<{ refereeId: string; role: string }>;
    }>;
    const asRoles = (h: (typeof history)[number]) => h.referees.map(r => [r.refereeId, r.role]);
    const poolRows = history.filter(h => h.matchId !== `${comp.id}-${semi.matchId}`);
    expect(poolRows).toHaveLength(6);
    for (const h of poolRows) {
      expect(h.refereeId).toBe(a.id);
      expect(asRoles(h)).toEqual([
        [a.id, 'P'],
        [b.id, 'A'],
      ]);
    }
    const semiRow = history.find(h => h.matchId === `${comp.id}-${semi.matchId}`)!;
    expect(asRoles(semiRow)).toEqual([
      [c.id, 'P'],
      [a.id, 'A'],
      [v.id, 'V'],
    ]);
  });

  it('assignReferee : rôle A et V, déplacement, vidéo déjà posée refusée, poule sans V', async () => {
    const comp = setup(4);
    const [a, b, c] = ['RA', 'RB', 'RC'].map(k => referee(comp.id, k));
    generatePools(ctx, comp.id, { poolCount: 1 });
    const journalBefore = journalSize(comp.id);
    await call('assignReferee', { competitionId: comp.id, poolNumber: 1, refereeId: a.id });
    const out = (await call('assignReferee', {
      competitionId: comp.id,
      poolNumber: 1,
      refereeId: b.id,
      role: 'A',
    })) as { role: string };
    expect(out.role).toBe('A');
    expect(journalSize(comp.id)).toBe(journalBefore);
    await expect(
      call('assignReferee', { competitionId: comp.id, poolNumber: 1, refereeId: c.id, role: 'V' })
    ).rejects.toMatchObject({ code: 'invalid_input' });
    // Assistant promu principal : l'ancien principal quitte la poule
    await call('assignReferee', { competitionId: comp.id, poolNumber: 1, refereeId: b.id });
    expect(roles((await state(comp.id)).pools[0].refereeRoles)).toEqual([[b.id, 'P']]);

    playAll(comp.id, 'pool');
    buildBracket(ctx, comp.id, { thirdPlaceMatch: false });
    const semi = listMatches(ctx, comp.id, { state: 'ready' }).find(m => m.kind === 'bracket')!;
    const on = (refereeId: string | null, role?: string) =>
      call('assignReferee', {
        competitionId: comp.id,
        matchId: semi.matchId,
        refereeId,
        ...(role ? { role } : {}),
      });
    await on(a.id);
    await on(b.id, 'V');
    await expect(on(c.id, 'V')).rejects.toMatchObject({ code: 'referee_already_assigned' });
    // b passe assistant : la vidéo se libère
    await on(b.id, 'A');
    await on(c.id, 'V');
    await reload();
    const m = (await state(comp.id)).tableauMatches.find(x => x.id === semi.matchId)!;
    expect(roles(m.refereeRoles)).toEqual([
      [a.id, 'P'],
      [b.id, 'A'],
      [c.id, 'V'],
    ]);
    await on(null, 'V');
    expect(
      roles((await state(comp.id)).tableauMatches.find(x => x.id === semi.matchId)!.refereeRoles)
    ).toEqual([
      [a.id, 'P'],
      [b.id, 'A'],
    ]);
  });

  it('un arbitre jamais deux rôles sur une rencontre : refus, rien d’écrit', async () => {
    const comp = setup(4);
    const [a, b, c, v] = ['RA', 'RB', 'RC', 'RV'].map(k => referee(comp.id, k));
    generatePools(ctx, comp.id, { poolCount: 1 });
    const [pool] = (await state(comp.id)).pools;
    const assign = (referees: Array<{ refereeId: string; role: string }>) =>
      call('assignMatches', { competitionId: comp.id, pools: [{ poolId: pool.id, referees }] });
    await expect(
      assign([
        { refereeId: a.id, role: 'P' },
        { refereeId: a.id, role: 'A' },
      ])
    ).rejects.toMatchObject({ code: 'referee_already_assigned' });
    await expect(
      assign([
        { refereeId: a.id, role: 'P' },
        { refereeId: b.id, role: 'P' },
      ])
    ).rejects.toMatchObject({ code: 'referee_already_assigned' });
    await expect(assign([{ refereeId: v.id, role: 'V' }])).rejects.toMatchObject({
      code: 'invalid_input',
    });
    // Les deux formes à la fois : refusé
    await expect(
      call('assignMatches', {
        competitionId: comp.id,
        pools: [
          { poolId: pool.id, refereeIds: [a.id], referees: [{ refereeId: a.id, role: 'P' }] },
        ],
      })
    ).rejects.toMatchObject({ code: 'invalid_input' });
    // Compatibilité : un doublon dans refereeIds n'est plus ignoré
    await expect(
      call('assignMatches', {
        competitionId: comp.id,
        pools: [{ poolId: pool.id, refereeIds: [a.id, a.id] }],
      })
    ).rejects.toMatchObject({ code: 'referee_already_assigned' });
    expect(db.refereeAssignments.listForTarget('pool', pool.id)).toEqual([]);

    playAll(comp.id, 'pool');
    buildBracket(ctx, comp.id, { thirdPlaceMatch: false });
    const semi = listMatches(ctx, comp.id, { state: 'ready' }).find(m => m.kind === 'bracket')!;
    const onMatch = (referees: Array<{ refereeId: string; role: string }>) =>
      call('assignMatches', {
        competitionId: comp.id,
        matches: [{ matchId: semi.matchId, referees }],
      });
    await expect(
      onMatch([
        { refereeId: a.id, role: 'P' },
        { refereeId: a.id, role: 'V' },
      ])
    ).rejects.toMatchObject({ code: 'referee_already_assigned' });
    await expect(
      onMatch([
        { refereeId: a.id, role: 'P' },
        { refereeId: b.id, role: 'V' },
        { refereeId: c.id, role: 'V' },
      ])
    ).rejects.toMatchObject({ code: 'referee_already_assigned' });
    expect(db.refereeAssignments.listForTarget('match', `${comp.id}-${semi.matchId}`)).toEqual([]);
  });

  it('match de poule : affectation propre, puis null le ramène aux arbitres de sa poule', async () => {
    const comp = setup(4);
    const [a, b, c] = ['RA', 'RB', 'RC'].map(k => referee(comp.id, k));
    generatePools(ctx, comp.id, { poolCount: 1 });
    const [pool] = (await state(comp.id)).pools;
    await call('assignMatches', {
      competitionId: comp.id,
      pools: [{ poolId: pool.id, refereeIds: [a.id, b.id] }],
    });
    const target = pool.matches[0].id;
    await call('assignReferee', { competitionId: comp.id, matchId: target, refereeId: c.id });
    let s = await state(comp.id);
    const own = s.pools[0].matches.find(m => m.id === target)!;
    expect(roles(own.refereeRoles)).toEqual([
      [c.id, 'P'],
      [b.id, 'A'],
    ]);
    expect(own.referee?.id).toBe(c.id);
    expect(db.getMatch(target)?.referee?.id).toBe(c.id);
    const other = s.pools[0].matches.find(m => m.id !== target)!;
    expect(roles(other.refereeRoles)).toEqual([
      [a.id, 'P'],
      [b.id, 'A'],
    ]);
    await call('assignReferee', { competitionId: comp.id, matchId: target, refereeId: null });
    s = await state(comp.id);
    expect(db.refereeAssignments.listForTarget('match', target)).toEqual([]);
    expect(s.pools[0].matches.find(m => m.id === target)!.referee?.id).toBe(a.id);
  });

  it('nouveau tableau tiré : les arbitres de l’ancien ne restent pas en base', async () => {
    const comp = setup(4);
    const [a, b] = ['RA', 'RB'].map(k => referee(comp.id, k));
    generatePools(ctx, comp.id, { poolCount: 1 });
    playAll(comp.id, 'pool');
    buildBracket(ctx, comp.id, { thirdPlaceMatch: false });
    const semi = listMatches(ctx, comp.id, { state: 'ready' }).find(m => m.kind === 'bracket')!;
    await call('assignMatches', {
      competitionId: comp.id,
      matches: [
        {
          matchId: semi.matchId,
          referees: [
            { refereeId: a.id, role: 'P' },
            { refereeId: b.id, role: 'A' },
          ],
        },
      ],
    });
    expect(db.refereeAssignments.listForTarget('match', `${comp.id}-${semi.matchId}`)).toHaveLength(
      2
    );
    await call('clearTableau', { competitionId: comp.id });
    // Tableau retiré : ses arbitres aussi, jamais relus par une étape close qui partagerait
    // ses identifiants (docs/adr/0084 §8)
    expect(db.refereeAssignments.listForTarget('match', `${comp.id}-${semi.matchId}`)).toEqual([]);
    expect(db.getMatch(`${comp.id}-${semi.matchId}`)?.referee ?? null).toBeNull();
    buildBracket(ctx, comp.id, { thirdPlaceMatch: false });
    expect(db.refereeAssignments.listForTarget('match', `${comp.id}-${semi.matchId}`)).toEqual([]);
    const m = (await state(comp.id)).tableauMatches.find(x => x.id === semi.matchId)!;
    expect(m.refereeRoles ?? []).toEqual([]);
    // Colonne recopiée effacée avec la table ; l'historique ne la relit pas
    expect(db.getMatch(`${comp.id}-${semi.matchId}`)?.referee ?? null).toBeNull();
    const history = (await call('listRefereeMatches', { competitionId: comp.id })) as Array<{
      matchId: string;
      refereeId: string | null;
      referees: unknown[];
    }>;
    const row = history.find(h => h.matchId === `${comp.id}-${semi.matchId}`);
    expect(row?.refereeId ?? null).toBeNull();
    expect(row?.referees ?? []).toEqual([]);
  });

  it('matches[].refereeId (compatibilité) : remplace le principal, garde A et V', async () => {
    const comp = setup(4);
    const [a, b, c, d2] = ['RA', 'RB', 'RC', 'RD'].map(k => referee(comp.id, k));
    generatePools(ctx, comp.id, { poolCount: 1 });
    playAll(comp.id, 'pool');
    buildBracket(ctx, comp.id, { thirdPlaceMatch: false });
    const semi = listMatches(ctx, comp.id, { state: 'ready' }).find(m => m.kind === 'bracket')!;
    await call('assignMatches', {
      competitionId: comp.id,
      matches: [
        {
          matchId: semi.matchId,
          referees: [
            { refereeId: a.id, role: 'P' },
            { refereeId: b.id, role: 'A' },
            { refereeId: c.id, role: 'V' },
          ],
        },
      ],
    });
    await call('assignMatches', {
      competitionId: comp.id,
      matches: [{ matchId: semi.matchId, refereeId: d2.id }],
    });
    const m = (await state(comp.id)).tableauMatches.find(x => x.id === semi.matchId)!;
    expect(roles(m.refereeRoles)).toEqual([
      [d2.id, 'P'],
      [b.id, 'A'],
      [c.id, 'V'],
    ]);
    expect(db.getMatch(`${comp.id}-${semi.matchId}`)?.referee?.id).toBe(d2.id);
  });
});

d('poule dédoublée : un principal par piste (docs/adr/0074 §5, 0084 §3)', () => {
  async function splitPool() {
    const comp = setup(8);
    generatePools(ctx, comp.id, { poolCount: 1 } as never);
    const [p] = (await state(comp.id)).pools;
    await call('generatePools', {
      competitionId: comp.id,
      composition: [
        {
          poolId: p.id,
          number: p.number,
          fencerIds: p.fencers.map(f => f.id),
          matches: p.matches.map(m => ({
            matchId: m.id,
            fencerAId: m.fencerA.id,
            fencerBId: m.fencerB.id,
          })),
          strips: [4, 5],
        },
      ],
      replace: true,
    });
    return comp;
  }

  it('sur chaque piste son P puis ses A, relus après rechargement ; chaque match a ceux de sa piste ; XML (ADR-0084 §1, §8 amendés)', async () => {
    const comp = await splitPool();
    const [a, b, c, e, f] = ['RA', 'RB', 'RC', 'RE', 'RF'].map(k => referee(comp.id, k));
    const [p] = (await state(comp.id)).pools;
    const pool = (referees: unknown[]) =>
      call('assignMatches', {
        competitionId: comp.id,
        pools: [{ poolId: p.id, referees }],
      });
    // Deux P sur une piste, un arbitre sur deux pistes, V en poule : refusés
    await expect(
      pool([
        { refereeId: a.id, role: 'P', strip: 0 },
        { refereeId: b.id, role: 'P', strip: 0 },
      ])
    ).rejects.toMatchObject({ code: 'referee_already_assigned' });
    await expect(
      pool([
        { refereeId: a.id, role: 'P', strip: 0 },
        { refereeId: b.id, role: 'P', strip: 1 },
        { refereeId: a.id, role: 'A', strip: 1 },
      ])
    ).rejects.toMatchObject({ code: 'referee_already_assigned' });
    await expect(
      pool([
        { refereeId: a.id, role: 'P', strip: 0 },
        { refereeId: c.id, role: 'V' },
      ])
    ).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(
      call('assignReferee', {
        competitionId: comp.id,
        poolNumber: 1,
        strip: 6,
        refereeId: c.id,
        role: 'A',
      })
    ).rejects.toMatchObject({ code: 'invalid_input' });
    await pool([
      { refereeId: b.id, role: 'P', strip: 1 },
      { refereeId: a.id, role: 'P', strip: 0 },
      { refereeId: c.id, role: 'A', strip: 0 },
    ]);
    // assignReferee : assistant posé sur la piste désignée (5 = rang 1)
    await call('assignReferee', {
      competitionId: comp.id,
      poolNumber: 1,
      strip: 5,
      refereeId: e.id,
      role: 'A',
    });
    // Un arbitre de la piste 4 ne passe pas sur la piste 5
    await expect(
      call('assignReferee', {
        competitionId: comp.id,
        poolNumber: 1,
        strip: 5,
        refereeId: c.id,
        role: 'A',
      })
    ).rejects.toMatchObject({ code: 'referee_already_assigned' });
    await call('assignReferee', {
      competitionId: comp.id,
      poolNumber: 1,
      strip: 5,
      refereeId: f.id,
      role: 'A',
    });
    await reload();
    const [done] = (await state(comp.id)).pools;
    expect(done.refereeRoles?.map(r => [r.referee.id, r.role, r.strip])).toEqual([
      [a.id, 'P', 0],
      [b.id, 'P', 1],
      [c.id, 'A', 0],
      [e.id, 'A', 1],
      [f.id, 'A', 1],
    ]);
    expect(done.matches.every(m => m.referee?.id === (m.strip === 4 ? a.id : b.id))).toBe(true);
    for (const m of done.matches)
      expect(roles(m.refereeRoles)).toEqual(
        m.strip === 4
          ? [
              [a.id, 'P'],
              [c.id, 'A'],
            ]
          : [
              [b.id, 'P'],
              [e.id, 'A'],
              [f.id, 'A'],
            ]
      );
    // XML : la poule liste ses P (ordre des pistes) puis ses A ; chaque match, ceux de sa piste
    playAll(comp.id, 'pool');
    const xml = competitionResultsXml(ctx, comp.id);
    const refOf = (club: string) =>
      xml.match(new RegExp(`<Arbitre ID="(\\d+)"[^>]*Club="${club}"`))?.[1];
    const [ra, rb, rc, re, rf] = ['RA', 'RB', 'RC', 'RE', 'RF'].map(refOf);
    expect(ra && rb && rc && re && rf).toBeTruthy();
    const tag = (ref: string | undefined, role: string) => `<Arbitre REF="${ref}" Role="${role}"/>`;
    const poule = xml.split('<Poule ')[1].split('</Poule>')[0];
    const head = poule.split('<Match ')[0];
    expect(head.match(/<Arbitre REF="\d+" Role="\w"\/>/g)).toEqual([
      tag(ra, 'P'),
      tag(rb, 'P'),
      tag(rc, 'A'),
      tag(re, 'A'),
      tag(rf, 'A'),
    ]);
    const inMatches = poule
      .split('<Match ')
      .slice(1)
      .map(m => (m.match(/<Arbitre REF="\d+" Role="\w"\/>/g) ?? []).join(''));
    expect(inMatches).toHaveLength(done.matches.length);
    expect(inMatches.filter(x => x === tag(ra, 'P') + tag(rc, 'A'))).toHaveLength(
      done.matches.filter(m => m.strip === 4).length
    );
    expect(inMatches.filter(x => x === tag(rb, 'P') + tag(re, 'A') + tag(rf, 'A'))).toHaveLength(
      done.matches.filter(m => m.strip === 5).length
    );
    // Profil FIE valide contre le schéma : plusieurs P et A dans une <Poule>
    buildBracket(ctx, comp.id, { thirdPlaceMatch: false });
    playAll(comp.id, 'bracket');
    const fie = competitionResultsXml(ctx, comp.id, { profile: 'fie' });
    expect(await fieXsdErrors(fie)).toEqual([]);
    expect(fie).toContain(tag(rc, 'A'));
  });
});

d('generatePools : poule dédoublée, P puis A sur chaque piste (ADR-0053, 0084 §1 amendées)', () => {
  it('referees [P s0, A s0, P s1, A s1] relus par piste ; un arbitre sur deux pistes refusé', async () => {
    const comp = setup(8);
    const [a, b, c, e] = ['RA', 'RB', 'RC', 'RE'].map(k => referee(comp.id, k));
    generatePools(ctx, comp.id, { poolCount: 1 } as never);
    const [p] = (await state(comp.id)).pools;
    const compose = (referees: unknown[]) =>
      call('generatePools', {
        competitionId: comp.id,
        composition: [
          {
            poolId: p.id,
            number: p.number,
            fencerIds: p.fencers.map(f => f.id),
            matches: p.matches.map(m => ({
              matchId: m.id,
              fencerAId: m.fencerA.id,
              fencerBId: m.fencerB.id,
            })),
            strips: [4, 5],
            referees,
          },
        ],
        replace: true,
      });
    await expect(
      compose([
        { refereeId: a.id, role: 'P', strip: 0 },
        { refereeId: b.id, role: 'P', strip: 1 },
        { refereeId: a.id, role: 'A', strip: 1 },
      ])
    ).rejects.toMatchObject({ code: 'referee_already_assigned' });
    // Trou de principaux (ADR-0074 §5) : pas de P sur la piste 0, ou un A sur une piste sans P
    await expect(compose([{ refereeId: b.id, role: 'P', strip: 1 }])).rejects.toMatchObject({
      code: 'invalid_input',
    });
    await expect(
      compose([
        { refereeId: a.id, role: 'P', strip: 0 },
        { refereeId: e.id, role: 'A', strip: 1 },
      ])
    ).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(
      call('assignMatches', {
        competitionId: comp.id,
        pools: [{ poolId: p.id, referees: [{ refereeId: b.id, role: 'P', strip: 1 }] }],
      })
    ).rejects.toMatchObject({ code: 'invalid_input' });
    await compose([
      { refereeId: a.id, role: 'P', strip: 0 },
      { refereeId: c.id, role: 'A', strip: 0 },
      { refereeId: b.id, role: 'P', strip: 1 },
      { refereeId: e.id, role: 'A', strip: 1 },
    ]);
    await reload();
    const [done] = (await state(comp.id)).pools;
    expect(done.refereeRoles?.map(r => [r.referee.id, r.role, r.strip])).toEqual([
      [a.id, 'P', 0],
      [b.id, 'P', 1],
      [c.id, 'A', 0],
      [e.id, 'A', 1],
    ]);
    for (const m of done.matches)
      expect(roles(m.refereeRoles)).toEqual(
        m.strip === 4
          ? [
              [a.id, 'P'],
              [c.id, 'A'],
            ]
          : [
              [b.id, 'P'],
              [e.id, 'A'],
            ]
      );
  });
});

d('XML FIE : P, A et V, valide contre le schéma (docs/adr/0076, 0084 §8)', () => {
  it('rôles enregistrés dans l’ordre P, A, V ; match de poule hérité de sa poule', async () => {
    const comp = setup(8);
    const [a, b, c, v] = ['RA', 'RB', 'RC', 'RV'].map(k => referee(comp.id, k));
    generatePools(ctx, comp.id, { poolCount: 1 });
    const [pool] = (await state(comp.id)).pools;
    await call('assignMatches', {
      competitionId: comp.id,
      pools: [
        {
          poolId: pool.id,
          referees: [
            { refereeId: a.id, role: 'P' },
            { refereeId: b.id, role: 'A' },
          ],
        },
      ],
    });
    playAll(comp.id, 'pool');
    buildBracket(ctx, comp.id, { thirdPlaceMatch: false });
    const ready = listMatches(ctx, comp.id, { state: 'ready' }).find(m => m.kind === 'bracket')!;
    await call('assignMatches', {
      competitionId: comp.id,
      matches: [
        {
          matchId: ready.matchId,
          referees: [
            { refereeId: v.id, role: 'V' },
            { refereeId: b.id, role: 'A' },
            { refereeId: c.id, role: 'P' },
          ],
        },
      ],
    });
    playAll(comp.id, 'bracket');
    const fie = competitionResultsXml(ctx, comp.id, { profile: 'fie' });
    expect(await fieXsdErrors(fie)).toEqual([]);
    const refOf = (club: string) =>
      fie.match(new RegExp(`<Arbitre ID="(\\d+)"[^>]*Club="${club}"`))?.[1];
    const [ra, rb, rc, rv] = ['RA', 'RB', 'RC', 'RV'].map(refOf);
    expect([ra, rb, rc, rv].every(Boolean)).toBe(true);
    const poule = fie.split('<Poule ')[1].split('</Poule>')[0];
    expect(fie).toMatch(
      new RegExp(
        `<Arbitre REF="${rc}" Role="P"/>\\s*<Arbitre REF="${rb}" Role="A"/>\\s*<Arbitre REF="${rv}" Role="V"/>`
      )
    );
    expect(poule).toMatch(
      new RegExp(`<Arbitre REF="${ra}" Role="P"/>\\s*<Arbitre REF="${rb}" Role="A"/>`)
    );
    // Chaque match de poule hérite P + A de sa poule
    const matchesXml = poule.split('<Match ').slice(1);
    expect(matchesXml.length).toBeGreaterThan(0);
    for (const m of matchesXml)
      expect(m.match(/<Arbitre REF="\d+" Role="\w"\/>/g)).toEqual([
        `<Arbitre REF="${ra}" Role="P"/>`,
        `<Arbitre REF="${rb}" Role="A"/>`,
      ]);
  });
});
