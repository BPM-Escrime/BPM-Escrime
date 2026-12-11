/**
 * Avancement des épreuves pour la carte d'accueil (#2533, docs/adr/0062) : requête du contrat
 * listCompetitionProgress sur une base SQLite réelle. Épreuve jamais ouverte. Le cas avec poules est couvert par le domaine (competitionProgress.test.ts).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import type { CommandContext } from './context';
import { invoke } from '../api/engine';
import { progressInputOf } from './competitionProgress';
import * as projection from './competitionState';
import { writeSession } from './sport';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;

// Compte les projections d'état : la lecture doit s'en passer tant que la révision ne bouge pas
vi.mock('./competitionState', async orig => {
  const real = await orig<typeof import('./competitionState')>();
  return { ...real, competitionState: vi.fn(real.competitionState) };
});

let db: DatabaseManager;
let ctx: CommandContext;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db, emitChange: () => {} };
});
afterEach(() => db.close());

const list = () => invoke(ctx, 'listCompetitionProgress' as never, {} as never) as Promise<any[]>;

d('listCompetitionProgress', () => {
  it('base vide : aucune ligne', async () => {
    expect(await list()).toEqual([]);
  });

  it('épreuve jamais ouverte : non commencée, sans compte', async () => {
    const comp = db.createCompetition({
      title: 'Test',
      date: new Date('2026-12-10'),
      weapon: Weapon.EPEE,
      gender: Gender.MALE,
      category: Category.SENIOR,
      settings: buildDefaultCompetitionSettings({
        weapon: Weapon.EPEE,
        category: Category.SENIOR,
      }) as never,
    });
    const rows = await list();
    expect(rows).toEqual([
      {
        competitionId: comp.id,
        phase: { kind: 'not_started' },
        matchesEntered: null,
        matchesTotal: null,
      },
    ]);
  });

  it('une écriture de l’état de session est relue : la phase suit (cache invalidé)', async () => {
    const comp = db.createCompetition({
      title: 'Test',
      date: new Date('2026-12-10'),
      weapon: Weapon.EPEE,
      gender: Gender.MALE,
      category: Category.SENIOR,
      settings: buildDefaultCompetitionSettings({
        weapon: Weapon.EPEE,
        category: Category.SENIOR,
      }) as never,
    });
    expect((await list())[0].phase.kind).toBe('not_started');
    writeSession(ctx, comp.id, { currentPhase: 6 });
    expect((await list())[0].phase.kind).toBe('finished');
  });
});

describe('progressInputOf — entrée de la règle tirée de l’état projeté', () => {
  const m = (status: string) => ({ status }) as never;
  it('tableaux de groupe et consolantes de groupe lus, équipes transmises', () => {
    const input = progressInputOf({
      currentPhase: 5,
      currentPoolRound: 1,
      pools: [],
      barrages: [],
      tableauMatches: [],
      finalResults: [],
      consolationBrackets: [{ matches: [{ round: 2 }] }],
      groupTableaux: {
        A: { tableauMatches: [{ round: 4 }], consolationBrackets: [{ matches: [{ round: 2 }] }] },
      },
      teams: { poolMatches: [m('finished')], tableauMatches: [m('not_started')] },
    } as never);
    expect(input?.tableaux).toEqual([[{ round: 4 }]]);
    expect(input?.consolations).toEqual([[{ round: 2 }], [{ round: 2 }]]);
    expect(input?.teams).toEqual({ pool: [m('finished')], tableau: [m('not_started')] });
  });

  it('pas d’état : entrée absente', () => {
    expect(progressInputOf(null)).toBeNull();
  });

  it('révision inchangée : pas de nouvelle projection de l’état (cache)', async () => {
    db.createCompetition({
      title: 'Cache',
      date: new Date('2026-12-10'),
      weapon: Weapon.EPEE,
      gender: Gender.MALE,
      category: Category.SENIOR,
      settings: buildDefaultCompetitionSettings({
        weapon: Weapon.EPEE,
        category: Category.SENIOR,
      }) as never,
    });
    const spy = vi.mocked(projection.competitionState);
    spy.mockClear();
    await list();
    await list();
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
