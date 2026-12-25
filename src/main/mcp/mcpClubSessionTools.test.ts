/** Séances du club et chorégraphies par l'agent (docs/adr/0122) */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { DatabaseManager } from '../../database';
import { emptyChoreography } from '../../shared/domain/choreography/edit';
import { CONTRACT_MCP_TOOLS } from '../engine/api/mcpAdapter';
import type { McpWriteDeps } from './mcpWriteTools';

let db: DatabaseManager;
let clubId: string;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  clubId = db.club.createClub({ name: 'Cercle' }).id;
});
afterEach(() => db.close());

const tools = () => [...CONTRACT_MCP_TOOLS.read, ...CONTRACT_MCP_TOOLS.write];
const run = async (name: string, args: Record<string, unknown>) => {
  const deps = { db, notify: () => {}, remoteServers: () => [] } as unknown as McpWriteDeps;
  return (await tools()
    .find(t => t.name === name)!
    .run(deps, args)) as any;
};

describe('séances du club par l’agent', () => {
  it('série, archivage, annulation ; aucune remarque par tireur', async () => {
    const series = await run('plan_club_session_series', {
      clubId,
      details: { date: '2027-01-05' },
      recurrence: { everyDays: 7, count: 3 },
    });
    expect(series).toHaveLength(3);
    expect(series[0]).not.toHaveProperty('memberFeedback');
    const archived = await run('archive_club_session', { sessionId: series[0].id });
    expect(archived).not.toHaveProperty('memberFeedback');
    await run('unarchive_club_session', { sessionId: series[0].id });
    const cancelled = await run('cancel_planned_club_sessions', {
      clubId,
      periods: [{ from: '2027-01-01', until: '2027-01-31' }],
    });
    expect(cancelled).toBe(3);
  });

  it('fiche et chorégraphies lisibles ; aucune écriture de chorégraphie', async () => {
    expect(await run('get_club', { clubId })).toMatchObject({ name: 'Cercle' });
    expect(await run('list_choreographies', {})).toEqual([]);
    const names = tools().map(t => t.name);
    for (const n of ['create_choreography', 'update_choreography', 'delete_club']) {
      expect(names).not.toContain(n);
    }
    expect(
      CONTRACT_MCP_TOOLS.write.find(t => t.name === 'cancel_planned_club_sessions')!.annotations
        .destructiveHint
    ).toBe(true);
  });

  it('chorégraphie lue sans licence', async () => {
    const document = {
      ...emptyChoreography('Duel'),
      fighters: [{ id: 1, lastName: 'Roux', firstName: 'Ana', license: '999999', captain: false }],
      assistants: [{ lastName: 'Petit', firstName: 'Luc', license: '888888', role: 'assistant' }],
    };
    const record = db.choreographies.create(document, clubId);
    const out = JSON.stringify(await run('get_choreography', { choreographyId: record.id }));
    expect(out).toContain('Roux');
    expect(out).not.toMatch(/999999|888888/);
  });
});
