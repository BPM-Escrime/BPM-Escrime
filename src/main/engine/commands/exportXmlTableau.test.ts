/**
 * Export XML FIE 3.3, tableau (#1957, lot 2) : statuts abandon / forfait / exclusion des matchs
 * et câblage de ScoreMax / Date / Heure depuis l'épreuve (moteur : publication, export, MCP).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, FencerStatus, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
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

/** Huit tireurs, une poule jouée, tableau tiré avec le score cible demandé */
async function bracketReady(maxScore?: number) {
  const weapon = Weapon.EPEE;
  const comp = db.createCompetition({
    title: 'Tableau FIE',
    date: new Date('2026-12-06'),
    weapon,
    gender: Gender.MALE,
    category: Category.SENIOR,
    settings: buildDefaultCompetitionSettings({ weapon, category: Category.SENIOR }) as never,
  });
  for (let i = 0; i < 8; i++) {
    db.addFencer(comp.id, {
      lastName: `NOM${i}`,
      firstName: `P${i}`,
      gender: Gender.MALE,
      club: 'Paris',
      ranking: i + 1,
      status: FencerStatus.CHECKED_IN,
    });
  }
  await call('generatePools', { competitionId: comp.id, poolCount: 1 });
  for (const [i, m] of listMatches(ctx, comp.id, { state: 'ready' }).entries())
    await call('recordScore', {
      competitionId: comp.id,
      matchId: m.matchId,
      scoreA: 5,
      scoreB: i % 4,
    });
  if (maxScore !== undefined) {
    await call('updateCompetitionFormula', {
      competitionId: comp.id,
      operations: [{ op: 'setPhase', phase: 'tableau', settings: { maxScore } }],
    });
  }
  await call('generateTableau', { competitionId: comp.id });
  return comp;
}

const xmlOf = (competitionId: string) =>
  resultsXml(resultsData(ctx, competitionId), db.getTableauMatchMeta(competitionId));

/** Section XML de la phase de tableaux */
const tableauSection = (xml: string) =>
  /<PhaseDeTableaux[\s\S]*<\/PhaseDeTableaux>/.exec(xml)?.[0] ?? '';

d('export XML FIE 3.3 : tableau (#1957, lot 2)', () => {
  it.each([
    ['abandon', 'A'],
    ['forfait', 'F'],
    ['exclusion', 'E'],
  ] as const)('statut %s : perdant « %s », adversaire « V »', async (status, code) => {
    const comp = await bracketReady();
    const first = listMatches(ctx, comp.id, { state: 'ready' }).find(m => m.kind === 'bracket')!;
    await call('recordScore', {
      competitionId: comp.id,
      matchId: first.matchId,
      scoreA: 3,
      scoreB: 5,
      winner: 'B',
      specialStatus: status,
    });
    const played = (session(comp.id).tableauMatches as Array<Record<string, any>>).find(
      m => m.id === first.matchId
    )!;
    const xml = tableauSection(xmlOf(comp.id));
    expect(xml).toContain(`<Tireur REF="${played.fencerA.ref}" Score="3" Statut="${code}"/>`);
    expect(xml).toContain(`<Tireur REF="${played.fencerB.ref}" Score="5" Statut="V"/>`);
  });

  it('victoire normale : V / D selon le score, sans statut spécial', async () => {
    const comp = await bracketReady();
    const first = listMatches(ctx, comp.id, { state: 'ready' }).find(m => m.kind === 'bracket')!;
    await call('recordScore', {
      competitionId: comp.id,
      matchId: first.matchId,
      scoreA: 15,
      scoreB: 7,
    });
    const played = (session(comp.id).tableauMatches as Array<Record<string, any>>).find(
      m => m.id === first.matchId
    )!;
    const xml = tableauSection(xmlOf(comp.id));
    expect(xml).toContain(`<Tireur REF="${played.fencerA.ref}" Score="15" Statut="V"/>`);
    expect(xml).toContain(`<Tireur REF="${played.fencerB.ref}" Score="7" Statut="D"/>`);
  });

  it('ScoreMax : le score cible de l’épreuve (10), pas le 15 par défaut', async () => {
    const comp = await bracketReady(10);
    const xml = xmlOf(comp.id);
    expect(xml).toContain('<PhaseDeTableaux PhaseID="3" ScoreMax="10">');
  });

  it('Date et Heure : l’heure de début enregistrée du match de tableau', async () => {
    const comp = await bracketReady();
    const first = listMatches(ctx, comp.id, { state: 'ready' }).find(m => m.kind === 'bracket')!;
    const start = new Date(2026, 11, 6, 10, 30);
    db.updateMatchTiming(`${comp.id}-${first.matchId}`, start.toISOString(), null, null);
    const xml = tableauSection(xmlOf(comp.id));
    expect(xml).toContain('Date="06.12.2026" Heure="10:30"');
  });
});
