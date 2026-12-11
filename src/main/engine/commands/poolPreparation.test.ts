/**
 * Préparation des poules figée au lancement (docs/adr/0066), base SQLite réelle : réglages de la
 * préparation enregistrés avec les poules (journal, état), rejeu d'un tirage antérieur.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, FencerStatus, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import type { PoolPreparation } from '../../../shared/api/events';
import { projectCompetition } from '../../../shared/domain/journal/projectCompetition';
import type { CommandContext } from './context';
import { readJournal } from './eventLog';
import { skipPools } from './ranking';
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
  matches: { id: string; fencerA: { id: string }; fencerB: { id: string } }[];
}

const session = (competitionId: string) =>
  db.getSessionState(competitionId) as { pools: SessionPool[]; poolPreparation?: PoolPreparation };

function setup() {
  const comp = db.createCompetition({
    title: 'Préparation figée',
    date: new Date('2026-12-11'),
    weapon: Weapon.EPEE,
    gender: Gender.MALE,
    category: Category.SENIOR,
    settings: buildDefaultCompetitionSettings({
      weapon: Weapon.EPEE,
      category: Category.SENIOR,
    }) as never,
  });
  for (let i = 0; i < 10; i++) {
    db.addFencer(comp.id, {
      lastName: `NOM${i}`,
      firstName: `P${i}`,
      club: i % 2 ? 'A' : 'B',
      nationality: 'FRA',
      ranking: i + 1,
      status: FencerStatus.CHECKED_IN,
    });
  }
  return comp;
}

/** Composition de l'écran (usePoolsLaunch) à partir des poules lancées */
const composition = (competitionId: string) =>
  session(competitionId).pools.map(p => ({
    poolId: p.id,
    number: p.number,
    fencerIds: p.fencers.map(f => f.id),
    matches: p.matches.map(m => ({
      matchId: m.id,
      fencerAId: m.fencerA.id,
      fencerBId: m.fencerB.id,
    })),
  }));

const PREP: PoolPreparation = {
  poolCount: 2,
  minPerPool: 4,
  maxPerPool: 6,
  separation: [
    { key: 'byRanking', enabled: true },
    { key: 'byNation', enabled: true },
    { key: 'byClub', enabled: false },
    { key: 'byRegion', enabled: true },
  ],
};

/** Dernier PoolsGenerated du journal */
const lastPoolsGenerated = (competitionId: string) => {
  const all = readJournal(ctx, competitionId).filter(e => e.type === 'PoolsGenerated');
  return all[all.length - 1];
};

const state = async (competitionId: string) =>
  (
    (await invoke(ctx, 'getCompetitionState', { competitionId })) as {
      state: { poolPreparation?: PoolPreparation };
    }
  ).state;

d('generatePools : réglages de la préparation (docs/adr/0066)', () => {
  it('avec composition : réglages de l’écran au journal et dans l’état, tels quels', async () => {
    const comp = setup();
    await invoke(ctx, 'generatePools', { competitionId: comp.id, poolCount: 2 });
    const comp1 = composition(comp.id);
    await invoke(ctx, 'generatePools', {
      competitionId: comp.id,
      composition: comp1,
      preparation: PREP,
      replace: true,
    });
    const last = lastPoolsGenerated(comp.id);
    expect((last.payload as { preparation?: PoolPreparation }).preparation).toEqual(PREP);
    expect(session(comp.id).poolPreparation).toEqual(PREP);
    expect((await state(comp.id)).poolPreparation).toEqual(PREP);
    // Composition intacte : mêmes poules, mêmes tireurs
    expect(composition(comp.id).map(p => p.fencerIds)).toEqual(comp1.map(p => p.fencerIds));
  });

  it('sans composition : réglages du tirage du moteur enregistrés', async () => {
    const comp = setup();
    await invoke(ctx, 'generatePools', {
      competitionId: comp.id,
      poolCount: 2,
      minPerPool: 4,
      maxPerPool: 6,
      separation: ['byRanking', 'byNation'],
    });
    expect(session(comp.id).poolPreparation).toEqual({
      poolCount: 2,
      minPerPool: 4,
      maxPerPool: 6,
      separation: [
        { key: 'byRanking', enabled: true },
        { key: 'byNation', enabled: true },
        { key: 'byClub', enabled: false },
        { key: 'byRegion', enabled: false },
      ],
    });
    const last = lastPoolsGenerated(comp.id);
    expect((last.payload as { preparation?: PoolPreparation }).preparation?.poolCount).toBe(2);
  });

  it('sans composition ni critères : critères par défaut du tirage enregistrés', async () => {
    const comp = setup();
    await invoke(ctx, 'generatePools', { competitionId: comp.id, poolCount: 2 });
    expect(session(comp.id).poolPreparation).toEqual({
      poolCount: 2,
      minPerPool: 5,
      maxPerPool: 7,
      separation: [
        { key: 'byRanking', enabled: true },
        { key: 'byClub', enabled: true },
        { key: 'byRegion', enabled: true },
        { key: 'byNation', enabled: false },
      ],
    });
  });

  it('composition sans réglages : rien d’enregistré (réglages inconnus)', async () => {
    const comp = setup();
    await invoke(ctx, 'generatePools', { competitionId: comp.id, poolCount: 2 });
    await invoke(ctx, 'generatePools', {
      competitionId: comp.id,
      composition: composition(comp.id),
      replace: true,
    });
    expect(session(comp.id).poolPreparation).toBeUndefined();
    expect('preparation' in lastPoolsGenerated(comp.id).payload).toBe(false);
    expect((await state(comp.id)).poolPreparation).toBeUndefined();
  });

  it('relance : les réglages du tour sont remplacés', async () => {
    const comp = setup();
    await invoke(ctx, 'generatePools', { competitionId: comp.id, poolCount: 2 });
    await invoke(ctx, 'generatePools', {
      competitionId: comp.id,
      composition: composition(comp.id),
      preparation: PREP,
      replace: true,
    });
    const next = { ...PREP, minPerPool: 5, separation: [{ key: 'byRanking', enabled: true }] };
    await invoke(ctx, 'generatePools', {
      competitionId: comp.id,
      composition: composition(comp.id),
      preparation: next,
      replace: true,
    });
    expect(session(comp.id).poolPreparation).toEqual(next);
    const rounds = projectCompetition(readJournal(ctx, comp.id)).rounds;
    expect(rounds).toHaveLength(1);
    expect(rounds[0].preparation).toEqual(next);
  });

  it('poules sautées : plus de préparation figée', async () => {
    const comp = setup();
    await invoke(ctx, 'generatePools', { competitionId: comp.id, poolCount: 2 });
    skipPools(ctx, { competitionId: comp.id });
    expect(session(comp.id).poolPreparation).toBeUndefined();
  });
});

describe('projectCompetition : PoolsGenerated sans réglages (docs/adr/0066)', () => {
  const payload = {
    round: 1,
    pools: [
      {
        poolId: 'p1',
        number: 1,
        strip: null,
        fencerIds: ['a', 'b', 'c'],
        matches: [{ matchId: 'm1', fencerAId: 'a', fencerBId: 'b' }],
      },
    ],
  };
  const event = (p: object) => ({ type: 'PoolsGenerated', schemaVersion: 1, payload: p }) as never;

  it('ancien événement rejoué sans écart : tour identique, réglages absents', () => {
    const before = projectCompetition([event(payload)]);
    const after = projectCompetition([event({ ...payload, preparation: PREP })]);
    expect(before.rounds[0].preparation).toBeUndefined();
    expect(after.rounds[0].preparation).toEqual(PREP);
    const { preparation: _p, ...rest } = after.rounds[0];
    expect(rest).toEqual(before.rounds[0]);
  });
});
