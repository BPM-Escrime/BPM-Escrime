/**
 * Outils MCP de l'épreuve, des inscriptions et des statistiques (#2689, lot 1) : opérations du
 * contrat exposées par `mcp:` (ADR-0008 : nom de l'opération en snake_case), sur une base
 * SQLite réelle. Les opérations écartées par une ADR ou par choix restent sans outil.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../database';
import { hasNodeSqlite } from '../../database/testing/nodeSqliteDatabase';
import { Category, Gender, Weapon } from '../../shared/types';
import { buildDefaultCompetitionSettings } from '../../shared/utils/defaultCompetitionSettings';
import { CONTRACT_MCP_TOOLS } from '../engine/api/mcpAdapter';
import { invoke } from '../engine/api/engine';
import type { McpWriteDeps } from './mcpWriteTools';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;

const WRITE = [
  'update_competition_details',
  'include_in_season',
  'exclude_from_season',
  'update_fencer_details',
  'set_fencer_rankings',
  'unregister_fencers',
  'register_team',
  'unregister_team',
  'assign_team_fencer',
  'unassign_team_fencer',
  'update_referee_details',
  'set_referee_availability',
  'unregister_referee',
  'add_referee_comment',
];
const READ = [
  'get_competition_state',
  'get_competition_stats',
  'get_competition_timeline',
  'get_match_timeline',
  'get_match_history',
  'list_score_audit',
  'list_match_timings',
  'list_remote_events',
  'get_season_ranking',
  'list_fencer_stats',
  'get_fencer_stats',
  'get_fencer_history',
  'list_referee_stats',
  'list_referee_matches',
  'list_referee_comments',
  'get_match_cards',
  'get_cards_by_match_ids',
];
/** Sans outil : ADR-0033 (formule), ADR-0025 (plan de salle), ADR-0022 (mot de passe), choix #2689 */
const NOT_EXPOSED = [
  'update_competition_settings',
  'save_arena_plan',
  'get_arena_plan',
  'configure_dt_view',
  'get_dt_view_status',
  'reset_season',
  'register_fencers',
  'register_referees',
  'sign_pool_sheet',
  'sign_match_sheet',
  'record_match_events',
  'replace_simulated_match_events',
  'get_pool_signatures',
  'get_tableau_signatures',
];

describe('assistant de premier démarrage du serveur (docs/adr/0099 § 6)', () => {
  it('aucun outil MCP pour getFirstSetup ni completeFirstSetup', () => {
    const names = [...readNames(), ...writeNames()];
    expect(names).not.toContain('get_first_setup');
    expect(names).not.toContain('complete_first_setup');
  });
});

const readNames = () => CONTRACT_MCP_TOOLS.read.map(t => t.name);
const writeNames = () => CONTRACT_MCP_TOOLS.write.map(t => t.name);

describe('outils MCP du lot 1 (#2689)', () => {
  it('commandes en écriture, requêtes en lecture', () => {
    expect(writeNames()).toEqual(expect.arrayContaining(WRITE));
    expect(readNames()).toEqual(expect.arrayContaining(READ));
  });

  it('désinscriptions signalées destructives à l’agent', () => {
    const destructive = CONTRACT_MCP_TOOLS.write
      .filter(t => t.annotations?.destructiveHint)
      .map(t => t.name);
    expect(destructive).toEqual(
      expect.arrayContaining(['unregister_fencers', 'unregister_team', 'unregister_referee'])
    );
  });

  it('opérations écartées : aucun outil', () => {
    const all = [...readNames(), ...writeNames()];
    for (const name of NOT_EXPOSED) expect(all).not.toContain(name);
  });
});

let db: DatabaseManager;
let competitionId: string;
const notify = vi.fn();
const deps = () =>
  ({ db, notify, remoteServers: () => [], cyranoStatus: () => null }) as McpWriteDeps;

const tool = (name: string) =>
  [...CONTRACT_MCP_TOOLS.read, ...CONTRACT_MCP_TOOLS.write].find(t => t.name === name)!;
const run = async (name: string, args: Record<string, unknown>) =>
  (await tool(name).run(deps(), { competitionId, ...args })) as any;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  notify.mockClear();
  competitionId = db.createCompetition({
    title: 'Épée seniors',
    date: new Date('2026-12-11'),
    weapon: Weapon.EPEE,
    gender: Gender.MALE,
    category: Category.SENIOR,
    settings: buildDefaultCompetitionSettings({
      weapon: Weapon.EPEE,
      category: Category.SENIOR,
    }) as never,
  }).id;
});
afterEach(() => db.close());

d('outils MCP du lot 1 sur base réelle (#2689)', () => {
  it('update_competition_details : modifie l’épreuve, prévient l’écran, rien au journal', async () => {
    const before = db.eventLog.getRevision(competitionId);
    const r = await run('update_competition_details', { details: { title: 'Épée seniors H' } });
    expect(r.changed).toEqual(['title']);
    expect(db.getCompetition(competitionId)?.title).toBe('Épée seniors H');
    expect(notify).toHaveBeenCalledWith('competitions:changed', competitionId);
    expect(db.eventLog.getRevision(competitionId)).toBe(before);
  });

  it('tireurs : identité par l’agent, auteur « agent » ; lecture de l’état et des statistiques', async () => {
    const ctx = { db };
    const [f] = (
      (await invoke(ctx, 'registerFencers', {
        competitionId,
        fencers: [{ lastName: 'Dupont', firstName: 'Ana', club: 'Paris' }],
      })) as any
    ).fencers;
    const r = await run('update_fencer_details', {
      fencerId: f.id,
      details: { club: 'Lyon' },
    });
    expect(r.fencer).toMatchObject({ club: 'Lyon' });
    const state = await run('get_competition_state', {});
    expect(state).toHaveProperty('revision');
    const stats = await run('list_fencer_stats', {});
    expect(Array.isArray(stats)).toBe(true);
  });

  it('arbitres : pointage, commentaire du formateur relu', async () => {
    const [a] = (
      (await invoke({ db }, 'registerReferees', {
        competitionId,
        referees: [{ firstName: 'Léa', lastName: 'Martin' }],
      })) as any
    ).referees;
    const r = await run('set_referee_availability', { refereeIds: [a.id], available: true });
    expect(r).toMatchObject({ status: 'available', updated: 1 });
    await run('add_referee_comment', { refereeId: a.id, comment: 'Bon placement', author: 'F1' });
    const comments = await run('list_referee_comments', {});
    expect(JSON.stringify(comments)).toContain('Bon placement');
  });

  it('erreur métier rendue à l’agent avec son code', async () => {
    await expect(
      run('update_fencer_details', { fencerId: 'inconnu', details: { club: 'X' } })
    ).rejects.toThrow(/fencer_not_found/);
  });
});
