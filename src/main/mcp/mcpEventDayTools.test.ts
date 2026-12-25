/** Journées et arbitres de journée par l'agent (docs/adr/0121) */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { DatabaseManager } from '../../database';
import { CONTRACT_MCP_TOOLS } from '../engine/api/mcpAdapter';
import type { McpWriteDeps } from './mcpWriteTools';

let db: DatabaseManager;
let deps: McpWriteDeps;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  deps = { db, notify: () => {}, remoteServers: () => [] } as unknown as McpWriteDeps;
});
afterEach(() => db.close());

const run = async (name: string, args: Record<string, unknown>) => {
  const tool = [...CONTRACT_MCP_TOOLS.read, ...CONTRACT_MCP_TOOLS.write].find(
    t => t.name === name
  )!;
  return (await tool.run(deps, args)) as any;
};

describe('journée préparée par l’agent', () => {
  it('journée, arbitre, pointage et réservation ; aucune licence rendue', async () => {
    const day = await run('create_event_day', { name: 'Open', date: '2026-12-26', stripCount: 4 });
    const ref = await run('register_event_day_referee', {
      dayId: day.id,
      details: { firstName: 'Ana', lastName: 'Roux', license: '999999' },
    });
    await run('set_day_referee_check_in', { dayRefereeId: ref.id, present: true });
    const list = await run('list_event_day_referees', { dayId: day.id });
    expect(list).toHaveLength(1);
    expect(list[0].lastName).toMatch(/roux/i);
    expect(JSON.stringify([ref, list])).not.toContain('999999');
    await run('set_day_strip_rule', { dayId: day.id, strip: 1, rule: null });
  });

  it('suppressions et pilotage en direct sans outil', () => {
    const names = CONTRACT_MCP_TOOLS.write.map(t => t.name);
    for (const n of ['delete_event_day', 'remove_event_day_referee', 'assign_day_strip']) {
      expect(names).not.toContain(n);
    }
  });

  it('les écritures qui remplacent sont marquées destructives', () => {
    for (const n of [
      'assign_competition_to_day',
      'set_day_referee_competitions',
      'assign_event_day_referees',
      'sync_event_day_referees',
    ]) {
      const tool = CONTRACT_MCP_TOOLS.write.find(t => t.name === n)!;
      expect(tool.annotations.destructiveHint, n).toBe(true);
    }
  });

  it('refus : journée inconnue sans écriture partielle, nom vide, date libre', async () => {
    const competitionId = db.createCompetition({
      title: 'Épée',
      date: new Date('2026-12-26'),
      weapon: 'E',
      gender: 'M',
      category: 'SEN',
    } as never).id;
    await expect(
      run('assign_competition_to_day', { competitionId, dayId: 'inconnue' })
    ).rejects.toThrow(/introuvable/);
    expect(db.eventDays.getCompetitionDayId(competitionId)).toBeNull();
    await expect(run('create_event_day', { name: ' ', date: '2026-12-26' })).rejects.toThrow();
    await expect(run('create_event_day', { name: 'Open', date: 'demain' })).rejects.toThrow();
  });

  it('rattacher une épreuve garde licence et club de sa fiche', async () => {
    const competitionId = db.createCompetition({
      title: 'Épée',
      date: new Date('2026-12-26'),
      weapon: 'E',
      gender: 'M',
      category: 'SEN',
    } as never).id;
    db.createReferee(competitionId, {
      name: 'Ana Roux',
      license: '123',
      club: 'CE',
    } as never);
    const day = await run('create_event_day', { name: 'Open', date: '2026-12-26' });
    await run('register_event_day_referee', {
      dayId: day.id,
      details: { firstName: 'Ana', lastName: 'Roux' },
    });
    await run('assign_competition_to_day', { competitionId, dayId: day.id });
    expect(db.getRefereesByCompetition(competitionId)).toMatchObject([
      { license: '123', club: 'CE' },
    ]);
  });
});
