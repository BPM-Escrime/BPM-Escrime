/**
 * Tableau provisoire pendant les poules (#1966, docs/adr/0125) : taille figée, journal, refus,
 * rejeu. Base SQLite réelle.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, CompetitionSettings, FencerStatus, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/domain/formula/defaults';
import { flatSettingsOf, formulaOf } from '../../../shared/domain/formula/formulaV2';
import type { CommandContext } from './context';
import { invoke } from '../api/engine';
import { readSession } from './sessionView';
import { writeSession } from './sport';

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
  invoke(ctx, op as never, input as never) as Promise<any>;

const weapon = Weapon.EPEE;
const base = buildDefaultCompetitionSettings({
  weapon,
  category: Category.SENIOR,
}) as CompetitionSettings;

/** Formule par défaut, 80 % qualifiés au tour de poules */
function competition(count = 34, team = false) {
  const f = formulaOf({ weapon, category: Category.SENIOR, settings: base });
  const formula = {
    ...f,
    phases: f.phases.map(p =>
      p.kind === 'pool' ? { ...p, qualification: { mode: 'percentage', percentage: 80 } } : p
    ),
  } as typeof f;
  const comp = db.createCompetition({
    title: 'Tableau provisoire',
    date: new Date('2026-12-31'),
    location: 'Gymnase',
    weapon,
    gender: Gender.MIXED,
    category: Category.SENIOR,
    isTeamEvent: team,
    settings: { ...base, ...flatSettingsOf(formula), formula } as never,
  });
  for (let i = 0; i < count; i++) {
    db.addFencer(comp.id, {
      lastName: `NOM${i + 1}`,
      firstName: `P${i + 1}`,
      gender: Gender.MALE,
      ranking: i + 1,
      status: FencerStatus.CHECKED_IN,
    });
  }
  return comp;
}

const state = async (competitionId: string) =>
  (await call('getCompetitionState', { competitionId })).state;
const journal = async (competitionId: string) =>
  (await call('getCompetitionEvents', { competitionId })).events.filter((e: any) =>
    e.type.startsWith('TableauSkeleton')
  );

d('tableau provisoire (ADR-0125)', () => {
  it('34 pointés, 80 % qualifiés : 27 (26 à 29), 32 sûr, 5 exempts, 11 matchs', async () => {
    const { id } = competition();
    expect(await state(id)).toBeNull();
    expect((await call('createTableauSkeleton', { competitionId: id })).size).toBe(32);
    const skeleton = (await state(id)).tableauSkeleton;
    expect(skeleton.estimate).toEqual({ expected: 27, min: 26, max: 29 });
    expect(skeleton).toMatchObject({ size: 32, sizeIsCertain: true, expectedSize: 32 });
    const byes = skeleton.slots.filter((s: any) => s.byeIfQualifiedBelow > 27);
    expect([byes.length, skeleton.slots.length - byes.length]).toEqual([5, 11]);
    // Seule la taille est écrite, aux deux endroits
    expect(readSession(ctx, id).tableauSkeleton).toEqual({ size: 32 });
    expect((await journal(id)).map((e: any) => [e.type, e.payload])).toEqual([
      ['TableauSkeletonCreated', { size: 32 }],
    ]);
  });

  it('taille figée quand l’effectif tombe ; relancer la remplace ; suppression', async () => {
    const { id } = competition();
    await call('createTableauSkeleton', { competitionId: id });
    for (const f of db.getFencersByCompetition(id).slice(0, 16)) {
      db.updateFencer(f.id, { status: FencerStatus.ABANDONED });
    }
    expect((await state(id)).tableauSkeleton).toMatchObject({ size: 32, expectedSize: 16 });
    expect((await call('createTableauSkeleton', { competitionId: id })).size).toBe(16);
    expect((await call('deleteTableauSkeleton', { competitionId: id })).deleted).toBe(true);
    expect((await state(id)).tableauSkeleton).toBeUndefined();
    expect((await call('deleteTableauSkeleton', { competitionId: id })).deleted).toBe(false);
    expect((await journal(id)).map((e: any) => e.type)).toEqual([
      'TableauSkeletonCreated',
      'TableauSkeletonCreated',
      'TableauSkeletonDeleted',
    ]);
  });

  it('rejeu : la demande perdue de l’état est reprise du journal', async () => {
    const { id } = competition();
    await call('createTableauSkeleton', { competitionId: id });
    writeSession(ctx, id, { tableauSkeleton: null });
    const report = await call('rebuildCompetitionState', { competitionId: id });
    expect(report.repaired.map((r: any) => r.kind)).toContain('tableau_skeleton');
    expect(readSession(ctx, id).tableauSkeleton).toEqual({ size: 32 });
  });

  it('tableau construit : le squelette n’est plus servi, la création est refusée', async () => {
    const { id } = competition();
    await call('createTableauSkeleton', { competitionId: id });
    writeSession(ctx, id, { tableauMatches: [{ id: '32-0' }] });
    expect((await state(id)).tableauSkeleton).toBeUndefined();
    await expect(call('createTableauSkeleton', { competitionId: id })).rejects.toMatchObject({
      code: 'bracket_exists',
    });
  });

  it('refus : équipes, aucun pointé, tableaux séparés', async () => {
    await expect(
      call('createTableauSkeleton', { competitionId: competition(0, true).id })
    ).rejects.toMatchObject({ code: 'unsupported_format' });
    await expect(
      call('createTableauSkeleton', { competitionId: competition(0).id })
    ).rejects.toMatchObject({ code: 'invalid_settings' });
    const split = competition(8).id;
    writeSession(ctx, split, { groupTableaux: {} });
    await expect(call('createTableauSkeleton', { competitionId: split })).rejects.toMatchObject({
      code: 'unsupported_format',
    });
  });
});
