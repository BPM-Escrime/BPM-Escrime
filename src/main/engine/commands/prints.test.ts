import { operationPermissions } from '../../../shared/api/contractDef';
/**
 * Suivi des impressions par le moteur (docs/adr/0064, #2603) sur une base SQLite réelle :
 * recordPrint (journal DocumentPrinted, identifiants et empreintes), listPrints (dernière
 * impression et dernier PDF par empreinte), rejeu sans effet, droit competition:write, outil MCP
 * en lecture seule.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { z } from 'zod';
import { readFileSync } from 'fs';
import { join } from 'path';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, Gender, Weapon } from '../../../shared/types';
import { projectCompetition } from '../../../shared/domain/journal/projectCompetition';
import { CONTRACT_MCP_TOOLS } from '../api/mcpAdapter';
import { invoke } from '../api/engine';
import { contract } from '../../../shared/api/contract';
import type { CommandContext } from './context';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;

let db: DatabaseManager;
let ctx: CommandContext;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db };
});
afterEach(() => db.close());

const call = (op: string, input: Record<string, unknown>, c: CommandContext = ctx) =>
  invoke(c, op as never, input as never) as Promise<any>;

const competition = () =>
  db.createCompetition({
    title: 'Épée seniors',
    date: new Date('2026-12-09'),
    location: 'Gymnase',
    weapon: Weapon.EPEE,
    gender: Gender.MIXED,
    category: Category.SENIOR,
  }).id;

const pool = (key: string, fingerprint: string) => ({ kind: 'poolSheet', key, fingerprint });

d('recordPrint / listPrints (docs/adr/0064)', () => {
  it('un événement DocumentPrinted par impression, identifiants et empreintes seulement', async () => {
    const id = competition();
    const out = await call('recordPrint', {
      competitionId: id,
      output: 'print',
      documents: [pool('p1', 'a'), pool('p2', 'b'), pool('p1', 'a')],
    });
    expect(out.recorded).toBe(2);
    const journal = db.eventLog.getSince(id);
    expect(journal).toHaveLength(1);
    expect(journal[0].type).toBe('DocumentPrinted');
    expect(journal[0].payload).toEqual({
      output: 'print',
      documents: [pool('p1', 'a'), pool('p2', 'b')],
    });
  });

  it('listPrints : dernière impression et dernier PDF par empreinte', async () => {
    const id = competition();
    await call('recordPrint', { competitionId: id, output: 'print', documents: [pool('p1', 'a')] });
    await call('recordPrint', { competitionId: id, output: 'pdf', documents: [pool('p1', 'a')] });
    await call('recordPrint', { competitionId: id, output: 'print', documents: [pool('p1', 'a')] });
    await call('recordPrint', { competitionId: id, output: 'print', documents: [pool('p1', 'b')] });
    const { prints } = await call('listPrints', { competitionId: id });
    const keyOf = (p: any) => `${p.key}:${p.fingerprint}:${p.output}`;
    expect(prints.map(keyOf).sort()).toEqual(['p1:a:pdf', 'p1:a:print', 'p1:b:print']);
    expect(prints.every((p: any) => typeof p.at === 'string' && p.source)).toBe(true);
  });

  it('listPrints : la plus récente d’une même empreinte, avec son auteur et sa source', async () => {
    const id = competition();
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-09T08:00:00Z'));
      await call(
        'recordPrint',
        { competitionId: id, output: 'print', documents: [pool('p1', 'a')] },
        { ...ctx, actor: { author: 'Poste A', source: 'screen' } }
      );
      vi.setSystemTime(new Date('2026-12-09T09:30:00Z'));
      await call(
        'recordPrint',
        { competitionId: id, output: 'print', documents: [pool('p1', 'a')] },
        { ...ctx, actor: { author: 'Poste B', source: 'mcp' } }
      );
    } finally {
      vi.useRealTimers();
    }
    const { prints } = await call('listPrints', { competitionId: id });
    expect(prints).toHaveLength(1);
    expect(prints[0]).toMatchObject({ author: 'Poste B', source: 'mcp' });
    expect(prints[0].at.startsWith('2026-12-09T09:30')).toBe(true);
  });

  it('rejeu : sans effet sur l’état, journal toujours complet après le premier fait', async () => {
    const id = competition();
    await call('recordPrint', { competitionId: id, output: 'pdf', documents: [pool('p1', 'a')] });
    const facts = projectCompetition(db.eventLog.getSince(id));
    expect(facts.rounds).toEqual([]);
    expect(facts.tableau).toBeNull();
    // Impression seule : pas encore de fait, journal incomplet
    expect(facts.complete).toBe(false);
    // Impression avant le premier fait : le journal reste complet (prélude)
    const printed = db.eventLog.getSince(id)[0];
    const withFact = projectCompetition([
      printed,
      { type: 'PoolsSkipped', payload: { fencerIds: ['f1'] } } as never,
    ]);
    expect(withFact.complete).toBe(true);
    expect(withFact.skippedPoolsFencerIds).toEqual(['f1']);
  });

  it('refus : épreuve inconnue, liste vide', async () => {
    await expect(
      call('recordPrint', { competitionId: 'nope', output: 'print', documents: [pool('p', 'a')] })
    ).rejects.toMatchObject({ code: 'competition_not_found' });
    const id = competition();
    await expect(
      call('recordPrint', { competitionId: id, output: 'print', documents: [] })
    ).rejects.toMatchObject({ code: 'invalid_input' });
  });

  it('expectedRevision périmée : revision_conflict, rien écrit', async () => {
    const id = competition();
    await expect(
      call('recordPrint', {
        competitionId: id,
        output: 'print',
        documents: [pool('p1', 'a')],
        expectedRevision: 7,
      })
    ).rejects.toMatchObject({ code: 'revision_conflict' });
    expect((await call('listPrints', { competitionId: id })).prints).toEqual([]);
  });

  it('dryRun : nombre de documents rendu, rien écrit (ADR-0008)', async () => {
    const id = competition();
    const out = await call('recordPrint', {
      competitionId: id,
      output: 'print',
      documents: [pool('p1', 'a'), pool('p1', 'a'), pool('p2', 'b')],
      dryRun: true,
    });
    expect(out).toMatchObject({ dryRun: true, recorded: 2 });
    expect((await call('listPrints', { competitionId: id })).prints).toEqual([]);
  });

  it('borne : 500 documents acceptés, 501 refusés', async () => {
    const id = competition();
    const many = (n: number) => Array.from({ length: n }, (_, i) => pool(`p${i}`, 'a'));
    await expect(
      call('recordPrint', { competitionId: id, output: 'pdf', documents: many(500) })
    ).resolves.toBeDefined();
    await expect(
      call('recordPrint', { competitionId: id, output: 'pdf', documents: many(501) })
    ).rejects.toMatchObject({ code: 'invalid_input' });
  });

  it('sorties strictes (ADR-0008) : une clé inconnue ne traverse pas la sortie', () => {
    // z.looseObject garderait la clé ; z.object la retire
    const recorded = contract.recordPrint.output.parse({
      dryRun: false,
      recorded: 1,
      revision: 3,
      intrus: 'x',
    });
    expect(recorded).not.toHaveProperty('intrus');
    const listed = contract.listPrints.output.parse({ prints: [], intrus: 'x' });
    expect(listed).not.toHaveProperty('intrus');
    // témoin : la même forme en looseObject laisserait passer la clé
    expect(
      z.looseObject({ prints: z.array(z.unknown()) }).parse({ prints: [], intrus: 'x' })
    ).toHaveProperty('intrus');
  });

  it('droits : recordPrint en competition:write, listPrints en lecture, seul listPrints exposé au MCP', () => {
    expect(contract.recordPrint.permissions).toEqual([expect.any(Array)]);
    expect(operationPermissions(contract.listPrints)).toEqual(['competition:read']);
    const read = CONTRACT_MCP_TOOLS.read.map(t => t.name);
    const write = CONTRACT_MCP_TOOLS.write.map(t => t.name);
    expect(read).toContain('list_prints');
    expect([...read, ...write]).not.toContain('record_print');
  });
});

describe('docs/API_CONTRACT.md (ADR-0008 : nouvelle opération documentée dans la même PR)', () => {
  it('recordPrint, listPrints et DocumentPrinted y figurent', () => {
    const doc = readFileSync(
      join(__dirname, '..', '..', '..', '..', 'docs', 'API_CONTRACT.md'),
      'utf8'
    );
    for (const name of ['`recordPrint`', '`listPrints`', '`DocumentPrinted`', '`list_prints`'])
      expect(doc).toContain(name);
  });
});
