/**
 * Export des résultats d'une formule sans tableau (poules seules) : le classement final est celui
 * du dernier tour de poules une fois tous ses matchs réglés, comme à l'écran (ResultsView) et à
 * l'onglet Salle (ADR-0067 §4, amendement du 2026-12-13). Base SQLite réelle, par le contrat.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import {
  Category,
  FencerStatus,
  Gender,
  Weapon,
  type CompetitionSettings,
  type Pool,
} from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import {
  flatSettingsOf,
  formulaOf,
  type FormulaV2,
} from '../../../shared/domain/formula/formulaV2';
import { applyOperationsV2 } from '../../../shared/domain/formula/formulaV2Operations';
import type { CommandContext } from './context';
import { invoke } from '../api/engine';
import { exportResults, type ResultsFormat } from './exportResults';
import { resultsData } from './sport';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;

let db: DatabaseManager;
let ctx: CommandContext;
let dir: string;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db, emitChange: () => {} };
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-pools-only-'));
});
afterEach(() => {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const call = (op: string, input: Record<string, unknown>) =>
  invoke(ctx, op as never, input as never) as Promise<any>;
const session = (id: string) => db.getSessionState(id) as Record<string, any>;

const weapon = Weapon.EPEE;
const base = buildDefaultCompetitionSettings({
  weapon,
  category: Category.U11,
}) as CompetitionSettings;
const fctx = { weapon, category: Category.U11, settings: base };
let n = 0;
const newId = () => `ph-${++n}`;

/** Deux tours de poules, sans tableau (CD44 n°2, FM11) */
const twoRoundsNoTableau = (): FormulaV2 => {
  const f = applyOperationsV2(fctx, [{ op: 'insertPhase', brick: 'pool', at: 1 }], newId);
  return { ...f, phases: f.phases.filter(p => p.kind === 'pool') };
};

function competition(f: FormulaV2, count: number) {
  const comp = db.createCompetition({
    title: 'FM11',
    date: new Date('2026-12-13'),
    weapon,
    gender: Gender.MIXED,
    category: Category.U11,
    settings: { ...base, ...flatSettingsOf(f), formula: f } as never,
  });
  for (let i = 0; i < count; i++) {
    db.addFencer(comp.id, {
      lastName: `NOM${String(i + 1).padStart(2, '0')}`,
      firstName: `P${i + 1}`,
      gender: i % 2 === 0 ? Gender.MALE : Gender.FEMALE,
      club: `Club${i}`,
      ranking: i + 1,
      status: FencerStatus.CHECKED_IN,
    });
  }
  return comp;
}

/** Joue les matchs du tour courant (le mieux classé à l'entrée gagne) ; `limit` : les premiers seulement */
async function playPools(competitionId: string, limit = Infinity) {
  let played = 0;
  for (const pool of session(competitionId).pools as Pool[]) {
    for (const m of pool.matches) {
      if (played++ >= limit) return;
      const a = Number(db.getFencer(m.fencerA!.id)!.lastName.slice(3));
      const b = Number(db.getFencer(m.fencerB!.id)!.lastName.slice(3));
      await call('recordScore', {
        competitionId,
        matchId: m.id,
        scoreA: a < b ? m.maxScore : (a + b) % m.maxScore,
        scoreB: a < b ? (a + b) % m.maxScore : m.maxScore,
      });
    }
  }
}

const exportAs = (competitionId: string, format: ResultsFormat) =>
  exportResults(ctx, competitionId, {
    format,
    outputPath: path.join(dir, `r-${format}.${format}`),
    overwrite: true,
  });

d('export des résultats d’une formule sans tableau', () => {
  it('deux tours de poules : refusé avant la fin du dernier tour, puis fff et html', async () => {
    const comp = competition(twoRoundsNoTableau(), 10);
    expect(formulaOf({ ...fctx, settings: db.getCompetition(comp.id)!.settings }).phases).toEqual(
      expect.not.arrayContaining([expect.objectContaining({ kind: 'tableau' })])
    );
    await call('generatePools', { competitionId: comp.id, poolCount: 2 });
    await playPools(comp.id);
    // Tour 1 réglé, mais un tour suit : pas de classement final
    await expect(exportAs(comp.id, 'fff')).rejects.toMatchObject({ code: 'no_final_results' });

    await call('closePoolRound', { competitionId: comp.id });
    await call('generatePools', { competitionId: comp.id });
    expect(session(comp.id).currentPoolRound).toBe(2);
    await playPools(comp.id, 1);
    // Dernier tour en cours : toujours refusé
    for (const format of ['fff', 'html', 'pdf'] as const) {
      await expect(exportAs(comp.id, format)).rejects.toMatchObject({ code: 'no_final_results' });
    }

    await playPools(comp.id);
    const data = resultsData(ctx, comp.id);
    expect(data.finalResults).toHaveLength(0);
    expect(data.finalRanking.length).toBeGreaterThan(0);

    const fff = await exportAs(comp.id, 'fff');
    const lines = fs.readFileSync(fff.path, 'latin1').split(/\r?\n/);
    const ranked = lines.filter(l => /^NOM\d\d,/.test(l)).map(l => l.slice(0, 5));
    // Classement final de l'écran : l'ordre de finalRanking, sans les exclus
    expect(ranked).toEqual(
      data.finalRanking
        .filter(r => r.fencer.status !== FencerStatus.EXCLUDED)
        .map(r => r.fencer.lastName)
    );
    const html = await exportAs(comp.id, 'html');
    expect(fs.readFileSync(html.path, 'utf8')).toContain('NOM01');
    // PDF : garde franchie, rendu absent du test
    await expect(exportAs(comp.id, 'pdf')).rejects.toMatchObject({ code: 'pdf_unavailable' });
  });

  it('formule avec tableau : poules terminées, tableau non tiré → toujours refusé', async () => {
    const comp = competition(formulaOf(fctx), 8);
    await call('generatePools', { competitionId: comp.id, poolCount: 2 });
    await playPools(comp.id);
    await expect(exportAs(comp.id, 'fff')).rejects.toMatchObject({ code: 'no_final_results' });
    await expect(exportAs(comp.id, 'html')).rejects.toMatchObject({ code: 'no_final_results' });
    // CSV (classement après poules) : disponible
    await expect(exportAs(comp.id, 'csv')).resolves.toMatchObject({ format: 'csv' });
  });
});
