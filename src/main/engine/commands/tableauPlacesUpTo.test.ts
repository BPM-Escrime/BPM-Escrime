/**
 * Places tirées en individuel par le moteur (docs/adr/0046) : borne `placesUpTo` de la formule
 * lue par settleBracket (tableaux de classement créés jusqu'à la borne), classement complet,
 * rejeu sans écart, verrou S6 (ADR-0041 amendée le 2026-11-28). Base SQLite réelle.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, FencerStatus, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import { projectCompetition } from '../../../shared/domain/journal/projectCompetition';
import { compareWithState, stateView } from '../../../shared/domain/journal/compareWithState';
import type { CommandContext } from './context';
import { listMatches, resultsData } from './sport';
import { resultsXml } from './exportResults';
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

type Session = Record<string, any>;
const session = (id: string) => (db.getSessionState(id) ?? {}) as Session;
const call = (op: string, input: Record<string, unknown>) =>
  invoke(ctx, op as never, input as never) as Promise<any>;
const events = (id: string) => db.eventLog.getSince(id);
const lastOf = (id: string, type: string) =>
  events(id)
    .filter(e => e.type === type)
    .slice(-1)[0] as any;

function setup(
  count: number,
  ranking: (i: number) => number | undefined = i => i + 1,
  split = false
) {
  const weapon = Weapon.EPEE;
  const comp = db.createCompetition({
    title: 'Tirage',
    date: new Date('2026-12-06'),
    weapon,
    gender: split ? Gender.MIXED : Gender.MALE,
    category: Category.SENIOR,
    settings: {
      ...buildDefaultCompetitionSettings({ weapon, category: Category.SENIOR }),
      ...(split ? { postPoolSplitCriteria: 'gender' } : {}),
    } as never,
  });
  for (let i = 0; i < count; i++) {
    const r = ranking(i);
    db.addFencer(comp.id, {
      lastName: `NOM${String(i).padStart(2, '0')}`,
      firstName: `P${i}`,
      gender: split ? (i % 2 === 0 ? Gender.FEMALE : Gender.MALE) : Gender.MALE,
      club: ['Paris', 'Lyon', 'Nice', 'Lille'][i % 4],
      ...(r !== undefined ? { ranking: r } : {}),
      status: FencerStatus.CHECKED_IN,
    });
  }
  return comp;
}

async function setTableau(competitionId: string, settings: Record<string, unknown>) {
  await call('updateCompetitionFormula', {
    competitionId,
    operations: [{ op: 'setPhase', phase: 'tableau', settings }],
  });
}

async function playAll(competitionId: string, kind: 'pool' | 'bracket') {
  for (let guard = 0; guard < 400; guard++) {
    const ready = listMatches(ctx, competitionId, { state: 'ready' }).filter(m => m.kind === kind);
    if (ready.length === 0) return;
    for (const [i, m] of ready.entries())
      await call('recordScore', {
        competitionId,
        matchId: m.matchId,
        scoreA: kind === 'pool' ? 5 : 15,
        scoreB: i % 4,
      });
  }
}

function divergences(competitionId: string) {
  const facts = projectCompetition(events(competitionId));
  const statuses = Object.fromEntries(
    db.getFencersByCompetition(competitionId).map(f => [f.id, f.status as string])
  );
  return compareWithState(facts, stateView(session(competitionId)), statuses);
}

d('settleBracket : places tirées jusqu’à placesUpTo (ADR-0046)', () => {
  it('32 tireurs, places jusqu’à 8 : tableau 5-8 seul, classement complet par tour puis rang d’entrée', async () => {
    const comp = setup(32);
    await call('generatePools', { competitionId: comp.id, poolCount: 4 });
    await playAll(comp.id, 'pool');
    await setTableau(comp.id, { allPlaces: true, placesUpTo: 8 });
    await call('generateTableau', { competitionId: comp.id });
    await playAll(comp.id, 'bracket');
    const s = session(comp.id);
    expect((s.consolationBrackets as Array<{ firstPlace: number }>).map(b => b.firstPlace)).toEqual(
      [5]
    );
    expect(s.currentPhase).toBe(6);
    const ranks = (s.finalResults as Array<{ rank: number }>).map(r => r.rank);
    expect(ranks).toEqual(Array.from({ length: 32 }, (_, i) => i + 1));
    expect(divergences(comp.id)).toEqual([]);
    // Export XML (docs/adr/0046) : une suite par tableau tiré, ni 9-16 ni 17-32
    const xml = resultsXml(resultsData(ctx, comp.id));
    expect(xml).toContain('Titre="Tableau pour la 5e place"');
    expect(xml).toContain('Titre="Match pour la 7e place"');
    expect(xml).toContain('Titre="Match pour la 3e place"');
    expect(xml).not.toContain('pour la 9e place');
    expect(xml).not.toContain('ID="A3"');
  });

  it('sans borne : tous les tableaux de classement (épreuve existante rejouée à l’identique)', async () => {
    const comp = setup(16);
    await call('generatePools', { competitionId: comp.id, poolCount: 2 });
    await playAll(comp.id, 'pool');
    await setTableau(comp.id, { allPlaces: true });
    await call('generateTableau', { competitionId: comp.id });
    await playAll(comp.id, 'bracket');
    const s = session(comp.id);
    expect(
      (s.consolationBrackets as Array<{ firstPlace: number }>).map(b => b.firstPlace).sort()
    ).toEqual([13, 5, 9]);
    expect(s.currentPhase).toBe(6);
  });

  it('S6 : placesUpTo verrouillé une fois le tableau tiré ; refus invalid_settings des valeurs', async () => {
    const comp = setup(8);
    await call('generatePools', { competitionId: comp.id, poolCount: 1 });
    await playAll(comp.id, 'pool');
    await expect(setTableau(comp.id, { allPlaces: false, placesUpTo: 8 })).rejects.toMatchObject({
      code: 'invalid_settings',
    });
    await expect(setTableau(comp.id, { allPlaces: true, placesUpTo: 6 })).rejects.toMatchObject({
      code: 'invalid_settings',
    });
    await setTableau(comp.id, { allPlaces: true, placesUpTo: 4 });
    await setTableau(comp.id, { placesUpTo: null });
    await call('generateTableau', { competitionId: comp.id });
    await expect(setTableau(comp.id, { placesUpTo: 4 })).rejects.toMatchObject({
      code: 'invalid_settings',
      message: expect.stringContaining('sa borne'),
    });
  });
});
