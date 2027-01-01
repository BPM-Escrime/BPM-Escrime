/**
 * Départage du jury par le moteur (docs/adr/0127 § 12) sur une base SQLite réelle : refus, fait au
 * journal, classement, remplacement, décision sans effet après une correction.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, Gender, Weapon } from '../../../shared/types';
import { ARTISTIC_EVENT } from '../../../shared/domain/artistic';
import { artisticOperations } from '../../../shared/api/contractArtistic';
import { GROUPE_COMPETITION } from '../../../shared/api/contractDef';
import { JournalEventBodySchema } from '../../../shared/api/events';
import { invoke } from '../api/engine';
import type { CommandContext } from './context';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;
const STEPS = ['called', 'ready', 'running', 'finished', 'deliberating', 'validated'];

d('decideArtisticTie', () => {
  let db: DatabaseManager;
  let ctx: CommandContext;
  let competitionId: string;

  const call = (op: string, input: Record<string, unknown>) =>
    invoke(ctx, op as never, { competitionId, ...input } as never) as Promise<any>;
  const ballot = (performanceId: string, mark: number) =>
    call('submitArtisticBallot', {
      performanceId,
      program: 'single',
      judgeId: 'J1',
      phrases: [{ phraseId: 'p1', difficulty: 'simple', mark }],
      criteria: { story: 8, scenography: 8, space: 8, harmony: 8, interpretation: 8 },
    });
  const status = (performanceId: string, s: string) =>
    call('changeArtisticPerformanceStatus', { performanceId, status: s });
  const add = async (title: string, mark = 5, steps = STEPS): Promise<string> => {
    const { performanceId } = await call('registerArtisticPerformance', { title, fencerIds: [] });
    await ballot(performanceId, mark);
    for (const s of steps) await status(performanceId, s);
    return performanceId;
  };
  const decide = (performanceIds: string[], over: object = {}) =>
    call('decideArtisticTie', { performanceIds, authorityId: 'dt', ...over });
  const ranking = async () =>
    (await call('getArtisticState', {})).ranking.map((r: any) => [
      r.id,
      r.rank,
      r.tieReason,
      r.juryRequired,
    ]);
  const facts = () =>
    db.eventLog.getSince(competitionId).filter(e => e.type === ARTISTIC_EVENT.tieDecided);
  const refused = { code: 'artistic_tie_invalid' };

  beforeEach(async () => {
    db = new DatabaseManager(':memory:');
    await db.open(':memory:');
    ctx = { db };
    competitionId = db.createCompetition({
      title: 'Chorégraphie',
      date: new Date('2027-01-01'),
      location: 'Gymnase',
      weapon: Weapon.LASER,
      gender: Gender.MIXED,
      category: Category.SENIOR,
    }).id;
    await call('setArtisticProfile', { profileId: 'laser-asl-ffe-2026-2027' });
    await call('composeArtisticJury', { judgeIds: ['J1'] });
  });
  afterEach(() => db.close());

  it('droit de composer l’épreuve (`competition:write`)', () => {
    expect(artisticOperations.decideArtisticTie.permissions).toEqual([GROUPE_COMPETITION]);
  });

  it('un fait au journal, identifiants seulement ; classement dans l’ordre du jury', async () => {
    const a = await add('A');
    const b = await add('B');
    expect((await ranking()).map((r: any) => r[3])).toEqual([true, true]);
    expect(await decide([b, a], { dryRun: true })).toMatchObject({ dryRun: true });
    expect(facts()).toHaveLength(0);
    await decide([b, a], { note: 'texte libre' });
    expect(facts().map(e => e.payload)).toEqual([{ performanceIds: [b, a], authorityId: 'dt' }]);
    expect(JournalEventBodySchema.safeParse(facts()[0]).success).toBe(true);
    expect(await ranking()).toEqual([
      [b, 1, undefined, false],
      [a, 2, 'jury', false],
    ]);
  });

  it('refus : liste incomplète, trop large, inconnue, en double ou sans égalité', async () => {
    const a = await add('A');
    const b = await add('B');
    const c = await add('C');
    const other = await add('D', 9);
    for (const ids of [[], [a], [a, b], [a, b, c, other], [a, b, 'x'], [a, b, c, a], [other]]) {
      await expect(decide(ids)).rejects.toMatchObject(refused);
    }
    expect(facts()).toHaveLength(0);
    await expect(decide([c, a, b])).resolves.toBeTruthy();
  });

  it('refus : une prestation pas encore validée, ou déjà publiée', async () => {
    const a = await add('A');
    const b = await add('B', 5, STEPS.slice(0, -1));
    await expect(decide([a, b])).rejects.toMatchObject(refused);
    await status(b, 'validated');
    await decide([a, b]);
    await status(a, 'published');
    await expect(decide([b, a])).rejects.toMatchObject(refused);
  });

  it('une décision remplace la précédente qui partage une prestation', async () => {
    const a = await add('A');
    const b = await add('B');
    await decide([a, b]);
    await decide([b, a]);
    expect((await ranking()).map((r: any) => r[0])).toEqual([b, a]);
    // Nouvel ex aequo : la décision à deux ne vaut plus, celle à trois la remplace
    const c = await add('C');
    expect((await ranking()).map((r: any) => [r[1], r[3]])).toEqual([
      [1, true],
      [1, true],
      [1, true],
    ]);
    await decide([c, a, b]);
    expect((await ranking()).map((r: any) => r[0])).toEqual([c, a, b]);
  });

  it('note corrigée : la décision est sans effet, sans erreur', async () => {
    const a = await add('A');
    const b = await add('B');
    await decide([b, a]);
    await call('reopenArtisticPerformance', {
      performanceId: a,
      reasonCode: 'judge_error',
      authorityId: 'dt',
    });
    await ballot(a, 9);
    expect(await ranking()).toEqual([
      [a, 1, undefined, false],
      [b, 2, undefined, false],
    ]);
  });
});
