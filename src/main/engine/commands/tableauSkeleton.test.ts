/**
 * Tableau provisoire pendant les poules (#1966, docs/adr/0126) : taille figée, journal, refus,
 * rejeu. Base SQLite réelle.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, CompetitionSettings, FencerStatus, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/domain/formula/defaults';
import { createDefaultCustomFormula } from '../../../shared/domain/formula/defaultCustomFormula';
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

type Phase = Record<string, unknown> & { kind: string };

/** Formule par défaut, 80 % qualifiés au tour de poules ; `edit` : phases modifiées */
function competition(count = 34, team = false, edit: (p: Phase[]) => Phase[] = p => p) {
  const f = formulaOf({ weapon, category: Category.SENIOR, settings: base });
  const phases = (f.phases as unknown as Phase[]).map(p =>
    p.kind === 'pool' ? { ...p, qualification: { mode: 'percentage', percentage: 80 } } : p
  );
  const formula = { ...f, phases: edit(phases) } as unknown as typeof f;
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

d('tableau provisoire (ADR-0126)', () => {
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

  it('rejeu de la suppression : le squelette revenu dans l’état est retiré', async () => {
    const { id } = competition();
    await call('createTableauSkeleton', { competitionId: id });
    await call('deleteTableauSkeleton', { competitionId: id });
    writeSession(ctx, id, { tableauSkeleton: { size: 32 } });
    await call('rebuildCompetitionState', { competitionId: id });
    expect(readSession(ctx, id).tableauSkeleton).toBeNull();
  });

  it('effectif qui dépasse la taille figée : taille gardée, taille attendue signalée', async () => {
    const { id } = competition(20);
    await call('createTableauSkeleton', { competitionId: id });
    for (let i = 0; i < 24; i++) {
      db.addFencer(id, {
        lastName: `PLUS${i}`,
        firstName: 'P',
        gender: Gender.MALE,
        status: FencerStatus.CHECKED_IN,
      });
    }
    expect((await state(id)).tableauSkeleton).toMatchObject({ size: 16, expectedSize: 64 });
  });

  it('plusieurs tours enchaînés : 34, puis 80 %, puis 50 %', async () => {
    const { id } = competition(34, false, phases => {
      const at = phases.findIndex(p => p.kind === 'pool');
      const second = { ...phases[at], qualification: { mode: 'percentage', percentage: 50 } };
      return [...phases.slice(0, at + 1), second, ...phases.slice(at + 1)];
    });
    await call('createTableauSkeleton', { competitionId: id });
    expect((await state(id)).tableauSkeleton.estimate.expected).toBe(14);
  });

  it('ex aequo départagés : pas de marge haute', async () => {
    const { id } = competition(34, false, phases =>
      phases.map(p =>
        p.kind === 'pool'
          ? { ...p, qualification: { mode: 'percentage', percentage: 80, ties: 'draw' } }
          : p
      )
    );
    await call('createTableauSkeleton', { competitionId: id });
    expect((await state(id)).tableauSkeleton.estimate).toEqual({ expected: 27, min: 26, max: 27 });
  });

  it('dernier tour clos : effectif réel du classement, min = max', async () => {
    const { id } = competition(10);
    await call('createTableauSkeleton', { competitionId: id });
    const overallRanking = db
      .getFencersByCompetition(id)
      .map((fencer, i) => ({ rank: i + 1, fencer }));
    writeSession(ctx, id, { skipPoolPhase: true, overallRanking });
    const { estimate } = (await state(id)).tableauSkeleton;
    expect(estimate).toEqual({ expected: 8, min: 8, max: 8 });
  });

  it('refus : entrées directes, effectif cible, vainqueurs de poule, sans élimination', async () => {
    const tableau = (patch: Record<string, unknown>) => (phases: Phase[]) =>
      phases.map(p => (p.kind === 'tableau' ? { ...p, ...patch } : p));
    const cases: Array<[(p: Phase[]) => Phase[], string]> = [
      [tableau({ entries: [{ from: 'initial', count: 4 }] }), 'unsupported_format'],
      [tableau({ target: 8 }), 'unsupported_format'],
      [
        phases =>
          phases.map(p =>
            p.kind === 'pool' ? { ...p, qualification: { mode: 'pool_winner' } } : p
          ),
        'unsupported_format',
      ],
      [phases => phases.filter(p => p.kind !== 'tableau'), 'invalid_settings'],
    ];
    for (const [edit, code] of cases) {
      const { id } = competition(12, false, edit);
      await expect(call('createTableauSkeleton', { competitionId: id })).rejects.toMatchObject({
        code,
      });
    }
  });

  it('non pointés exclus de l’estimation', async () => {
    const { id } = competition(10);
    for (let i = 0; i < 20; i++) {
      db.addFencer(id, {
        lastName: `ABSENT${i}`,
        firstName: 'P',
        gender: Gender.MALE,
        status: FencerStatus.NOT_CHECKED_IN,
      });
    }
    await call('createTableauSkeleton', { competitionId: id });
    expect((await state(id)).tableauSkeleton.estimate.expected).toBe(8);
  });

  it('dernière poule close : effectif réel ; poule en cours : fourchette', async () => {
    const { id } = competition(6);
    await call('createTableauSkeleton', { competitionId: id });
    const ids = db.getFencersByCompetition(id).map(f => f.id);
    const groups = [ids.slice(0, 3), ids.slice(3)];
    const composition = groups.map((g, p) => ({
      poolId: `${id}-p${p + 1}`,
      number: p + 1,
      fencerIds: g,
      matches: [
        [g[0], g[1]],
        [g[0], g[2]],
        [g[1], g[2]],
      ].map(([a, b], m) => ({ matchId: `${id}-p${p + 1}-m${m}`, fencerAId: a, fencerBId: b })),
    }));
    await call('generatePools', { competitionId: id, composition });
    const bouts = composition.flatMap(p => p.matches);
    const play = (matchId: string) =>
      call('recordScore', { competitionId: id, matchId, scoreA: 5, scoreB: 1 });
    for (const m of bouts.slice(1)) await play(m.matchId);
    // Après le tirage des poules : la relance reste possible
    expect((await call('createTableauSkeleton', { competitionId: id })).size).toBe(8);
    const open = (await state(id)).tableauSkeleton.estimate;
    expect(open.min).toBeLessThan(open.max);
    await play(bouts[0].matchId);
    const closed = (await state(id)).tableauSkeleton.estimate;
    expect([closed.min, closed.max]).toEqual([closed.expected, closed.expected]);
  });

  it('demandé avant les poules : le journal reste complet (ADR-0017)', async () => {
    const { id } = competition(6);
    await call('createTableauSkeleton', { competitionId: id });
    await call('skipPools', { competitionId: id });
    const report = await call('rebuildCompetitionState', { competitionId: id, dryRun: true });
    expect(report.complete).toBe(true);
  });

  it('refus : tableaux séparés réglés ou prévus par la formule', async () => {
    const byPhase = competition(8, false, phases => [...phases, { kind: 'split', branches: [] }]);
    const bySetting = competition(8);
    db.updateCompetition(bySetting.id, {
      settings: { ...bySetting.settings, postPoolSplitCriteria: 'gender' } as never,
    });
    for (const { id } of [byPhase, bySetting]) {
      await expect(call('createTableauSkeleton', { competitionId: id })).rejects.toMatchObject({
        code: 'unsupported_format',
      });
    }
  });

  it('arme « Autre » sans formule enregistrée : la qualification ancienne est appliquée', async () => {
    const { id, settings } = competition(34);
    const { formula: _stored, ...flat } = settings as unknown as Record<string, any>;
    const v1 = createDefaultCustomFormula();
    const customFormula = {
      ...v1,
      phases: v1.phases.map(node =>
        node.type === 'pool_round'
          ? {
              ...node,
              config: { ...node.config, advancementRule: { mode: 'percentage', percentage: 50 } },
            }
          : node
      ),
    };
    db.updateCompetition(id, {
      weapon: Weapon.CUSTOM,
      settings: { ...flat, customFormula } as never,
    });
    await call('createTableauSkeleton', { competitionId: id });
    expect((await state(id)).tableauSkeleton.estimate.expected).toBe(17);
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
    writeSession(ctx, split, { groupTableaux: { M: {} } });
    await expect(call('createTableauSkeleton', { competitionId: split })).rejects.toMatchObject({
      code: 'unsupported_format',
    });
  });
});
