/**
 * Jury de la création et participants par le moteur (docs/adr/0127 § 2, § 3), sur base réelle :
 * opérations existantes seulement, aucune suppression.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, Gender, Weapon } from '../../../shared/types';
import { juryOfCount, PERFORMANCE_EXITS } from '../../../shared/domain/artistic';
import { invoke } from '../api/engine';
import type { CommandContext } from './context';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;

let db: DatabaseManager;
let ctx: CommandContext;
let id: string;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db };
  id = db.createCompetition({
    title: 'Chorégraphie',
    date: new Date('2027-01-01'),
    location: 'Gymnase',
    weapon: Weapon.LASER,
    gender: Gender.MIXED,
    category: Category.SENIOR,
  }).id;
});
afterEach(() => db.close());

const op = (name: string, input: Record<string, unknown> = {}) =>
  invoke(ctx, name as never, { competitionId: id, ...input } as never) as Promise<any>;

const state = () => op('getArtisticState');
const profile = () => op('setArtisticProfile', { profileId: 'choreo-laser-2026-2027-r2' });

d('participants artistiques (docs/adr/0127)', () => {
  it('jury au président non noteur accepté tel quel, hors de judgeIds', async () => {
    await profile();
    await op('composeArtisticJury', juryOfCount(3, false));
    const { jury } = await state();
    expect(jury).toMatchObject({ judgeIds: ['J1', 'J2', 'J3'], presidentId: 'P' });
  });

  it('tireurs inscrits, modifiés et listés par les opérations existantes', async () => {
    await profile();
    await op('registerFencers', { fencers: [{ lastName: 'Martin', firstName: 'Lou' }] });
    const [f] = await op('listFencers');
    await op('updateFencerDetails', { fencerId: f.id, details: { club: 'Club A' } });
    expect((await op('listFencers'))[0].club).toBe('Club A');
  });

  it('effectif hors bornes : inscription acceptée, bornes rendues à l’écran', async () => {
    await profile();
    const { profile: p } = await state();
    const duel = p.definition.categories.find((c: any) => c.id === 'duel');
    expect([duel.minFighters, duel.maxFighters]).toEqual([2, 2]);
    await op('registerArtisticPerformance', { title: 'Seul', fencerIds: [], category: 'duel' });
    expect((await state()).performances).toHaveLength(1);
  });

  it('sorties : la prestation reste au journal et à l’état', async () => {
    await profile();
    for (const exit of PERFORMANCE_EXITS) {
      const { performanceId } = await op('registerArtisticPerformance', {
        title: exit.reason,
        fencerIds: [],
      });
      await op('changeArtisticPerformanceStatus', { performanceId, status: exit.status });
    }
    expect((await state()).performances.map((p: any) => p.status)).toEqual([
      'withdrawn',
      'excluded',
      'cancelled',
    ]);
    expect(
      db.eventLog.getSince(id).filter(e => e.type === 'ArtisticPerformanceRegistered')
    ).toHaveLength(3);
  });

  it('import .chore : aucun tireur créé', async () => {
    await profile();
    const content = Buffer.from(
      '<ProjetChoregraphique><Titre>Mêlée</Titre><Duree>03m:00s</Duree><ListeCombattants>' +
        '<Combattant><ID>1</ID><NumeroLicence>L1</NumeroLicence></Combattant>' +
        '</ListeCombattants></ProjetChoregraphique>'
    ).toString('base64');
    const out = await op('importArtisticChoreography', { content });
    expect(out.unmatchedFighters).toBe(1);
    expect(await op('listFencers')).toEqual([]);
  });
});
