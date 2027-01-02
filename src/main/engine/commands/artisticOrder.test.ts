/**
 * Ordre de passage par le moteur (docs/adr/0127 § 5) sur une base SQLite réelle : refus, fait
 * unique au journal, numéros partagés, tirage au hasard injecté.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, Gender, Weapon } from '../../../shared/types';
import { ARTISTIC_EVENT } from '../../../shared/domain/artistic';
import { artisticOperations } from '../../../shared/api/contractArtistic';
import { GROUPE_COMPETITION } from '../../../shared/api/contractDef';
import { ERRORS } from '../../../shared/api/errors';
import { JournalEventBodySchema } from '../../../shared/api/events';
import { invoke } from '../api/engine';
import { drawArtisticRunningOrder } from './artisticOrder';
import type { CommandContext } from './context';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;

d('setArtisticRunningOrder et drawArtisticRunningOrder', () => {
  let db: DatabaseManager;
  let ctx: CommandContext;
  let competitionId: string;
  let a: string, b: string, c: string;

  const call = (op: string, input: Record<string, unknown> = {}) =>
    invoke(ctx, op as never, { competitionId, ...input } as never) as Promise<any>;
  const add = async (title: string): Promise<string> =>
    (await call('registerArtisticPerformance', { title, fencerIds: [] })).performanceId;
  const status = (performanceId: string, s: string) =>
    call('changeArtisticPerformanceStatus', { performanceId, status: s });
  const set = (performanceIds: string[], over: object = {}) =>
    call('setArtisticRunningOrder', { performanceIds, ...over });
  const order = async () =>
    (await call('getArtisticState')).performances.map((p: any) => [p.performanceId, p.order]);
  const facts = () =>
    db.eventLog.getSince(competitionId).filter(e => e.type === ARTISTIC_EVENT.runningOrderSet);
  const refused = { code: 'artistic_order_invalid' };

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
    a = await add('A');
    b = await add('B');
    c = await add('C');
  });
  afterEach(() => {
    vi.restoreAllMocks();
    db.close();
  });

  it('droit de composer l’épreuve ; refus au catalogue', () => {
    expect(artisticOperations.setArtisticRunningOrder.permissions).toEqual([GROUPE_COMPETITION]);
    expect(artisticOperations.drawArtisticRunningOrder.permissions).toEqual([GROUPE_COMPETITION]);
    expect(ERRORS.artistic_order_invalid.category).toBe('rule');
  });

  it('un fait au journal, identifiants seulement ; numéros partagés dans l’ordre de la liste', async () => {
    expect(await set([c, a, b], { dryRun: true })).toMatchObject({ dryRun: true });
    expect(facts()).toHaveLength(0);
    expect(await set([c, a, b], { note: 'texte libre' })).toMatchObject({ dryRun: false });
    expect(facts().map(e => e.payload)).toEqual([{ performanceIds: [c, a, b] }]);
    expect(JournalEventBodySchema.safeParse(facts()[0]).success).toBe(true);
    expect(await order()).toEqual([
      [c, 1],
      [a, 2],
      [b, 3],
    ]);
  });

  it('une prestation appelée garde son numéro et ne se nomme plus', async () => {
    await status(b, 'called');
    await expect(set([c, b, a])).rejects.toMatchObject(refused);
    await set([c, a]);
    expect(await order()).toEqual([
      [c, 1],
      [b, 2],
      [a, 3],
    ]);
  });

  it('refus : liste vide, incomplète, inconnue, en double ou prestation sortie', async () => {
    for (const ids of [[], [a, b], [a, b, 'x'], [a, b, b], [a, b, c, a], [a, b, c, 'x']]) {
      await expect(set(ids)).rejects.toMatchObject(refused);
    }
    await status(c, 'withdrawn');
    await expect(set([a, b, c])).rejects.toMatchObject(refused);
    expect(facts()).toHaveLength(0);
  });

  it('tirage : hasard injecté, même événement, ordre obtenu au journal', async () => {
    await status(a, 'called');
    const out = drawArtisticRunningOrder(ctx, { competitionId }, () => 0);
    expect(out).toEqual({ dryRun: false, performanceIds: [c, b] });
    expect(facts().map(e => e.payload)).toEqual([{ performanceIds: [c, b] }]);
    expect(await order()).toEqual([
      [a, 1],
      [c, 2],
      [b, 3],
    ]);
  });

  it('tirage par le contrat : hasard du moteur, jamais retiré à la lecture', async () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    expect(await call('drawArtisticRunningOrder', { dryRun: true })).toMatchObject({
      dryRun: true,
      performanceIds: null,
    });
    expect(facts()).toHaveLength(0);
    const { performanceIds } = await call('drawArtisticRunningOrder');
    expect(performanceIds).toEqual([b, c, a]);
    random.mockClear();
    expect((await order()).map((x: any) => x[0])).toEqual(performanceIds);
    expect(random).not.toHaveBeenCalled();
  });

  it('tirage sans prestation prévue : refusé', async () => {
    for (const id of [a, b, c]) await status(id, 'called');
    await expect(call('drawArtisticRunningOrder')).rejects.toMatchObject(refused);
  });

  it('rapport « order » : ordre fixé, état du moment, participants nommés, ni carton tranché ; jamais un fichier (docs/adr/0128 § 6)', async () => {
    const fencerId = db.addFencer(competitionId, {
      lastName: 'Dupont',
      firstName: 'Léa',
      gender: Gender.FEMALE,
    } as never).id;
    const { performanceId: e } = await call('registerArtisticPerformance', {
      title: 'E',
      fencerIds: [fencerId],
    });
    await set([e, c, a, b]);
    await status(b, 'withdrawn');
    await call('composeArtisticJury', { judgeIds: ['j1'], presidentId: 'j1' });
    await status(c, 'called');
    const { incidentId } = await call('reportArtisticPenalty', {
      performanceId: c,
      program: 'single',
      phraseId: null,
      color: 'yellow',
      reason: 'other',
      authorId: 'j1',
    });
    await call('decideArtisticIncident', {
      performanceId: c,
      incidentId,
      accepted: true,
      points: 1,
      authorityId: 'dt',
    });
    const report = await call('getArtisticReport', { scope: 'order' });
    expect(artisticOperations.getArtisticReport.output.safeParse(report).success).toBe(true);
    expect(report).toMatchObject({ scope: 'order', provisional: false });
    expect(
      report.rows.map((r: any) => [r.order, r.performanceId, r.status, r.participants, r.incidents])
    ).toEqual([
      [1, e, 'planned', ['Léa Dupont'], []],
      [2, c, 'called', [], []],
      [3, a, 'planned', [], []],
    ]);
    // Le défaut reste « validated » ; un fichier de résultats n'a pas cette portée
    expect((await call('getArtisticReport')).scope).toBe('validated');
    await expect(
      call('getArtisticResultsFile', { format: 'csv', scope: 'order' })
    ).rejects.toMatchObject({ code: 'invalid_input' });
  });
});
