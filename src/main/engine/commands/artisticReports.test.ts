/**
 * Carton signalé depuis la tablette (docs/adr/0127 § 10) : motifs portés par le barème, signalements
 * du juge rendus avec son bulletin, pour les retirer. Confidentialité : artisticAccounts.test.ts
 * (compte du réseau) et artisticJuryCode.test.ts (code).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, Gender, Weapon } from '../../../shared/types';
import { invoke } from '../api/engine';
import type { CommandContext } from './context';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;
let db: DatabaseManager;
let ctx: CommandContext;
const call = (op: string, input: Record<string, unknown>) =>
  invoke(ctx, op as never, input as never) as Promise<any>;

async function setup(profileId: string) {
  const competitionId = db.createCompetition({
    title: 'Chorégraphie',
    date: new Date('2026-12-18'),
    weapon: Weapon.LASER,
    gender: Gender.MIXED,
    category: Category.SENIOR,
  }).id;
  await call('setArtisticProfile', { competitionId, profileId });
  await call('composeArtisticJury', { competitionId, judgeIds: ['j1', 'j2'] });
  const { performanceId } = await call('registerArtisticPerformance', {
    competitionId,
    title: 'A',
    fencerIds: [],
  });
  return { competitionId, performanceId };
}

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db };
});
afterEach(() => db.close());

d('motifs du barème (ADR-0127 § 10)', () => {
  it('chaque profil porte les motifs que la délibération donne au président', async () => {
    for (const profile of await call('listArtisticProfiles', {})) {
      const at = await setup(profile.id);
      const { reasons } = await call('getArtisticDeliberation', at);
      expect(profile.reasons.length, profile.id).toBeGreaterThan(0);
      expect(profile.reasons, profile.id).toEqual(reasons);
      // Règlement générique : même barème dans l'état
      const { definition } = (await call('getArtisticState', at)).profile;
      if (definition) expect(definition.reasons, profile.id).toEqual(reasons);
    }
  });

  it('règlement personnalisé : `profile.definition` porte ses motifs et ses libellés', async () => {
    const { id } = await call('duplicateRulesProfile', {
      profileId: 'choreo-laser-2026-2027-r2',
      name: 'Copie',
    });
    const at = await setup(id);
    const { definition } = (await call('getArtisticState', at)).profile;
    expect(definition.reasons).toEqual((await call('getArtisticDeliberation', at)).reasons);
    expect(definition.reasons.some((r: any) => r.label)).toBe(true);
  });
});

d('signalements du juge avec son bulletin (ADR-0127 § 10)', () => {
  const report = (at: object, o: object = {}) =>
    call('reportArtisticPenalty', {
      ...at,
      program: 'technique',
      phraseId: 'p2',
      color: 'red',
      reason: 'other',
      authorId: 'j1',
      ...o,
    });

  it('rendus sans bulletin, par programme ; un signalement retiré disparaît', async () => {
    const at = await setup('classical-ffe-v4.1-r2');
    const { reportId } = await report(at);
    await report(at, { program: 'free', phraseId: null });
    await report(at, { authorId: 'j2' });
    const ballot = (program: string) =>
      call('getArtisticBallot', { ...at, program, judgeId: 'j1' });
    expect(await ballot('technique')).toMatchObject({
      ballotVersion: 0,
      reports: [{ reportId, phraseId: 'p2', elapsedMs: null, color: 'red', reason: 'other' }],
    });
    expect((await ballot('free')).reports.map((r: any) => r.phraseId)).toEqual([null]);

    await call('correctArtisticPenaltyReport', {
      ...at,
      reportId,
      authorId: 'j1',
      withdrawn: true,
    });
    expect((await ballot('technique')).reports).toEqual([]);
    expect((await ballot('free')).reports).toHaveLength(1);
  });
});
