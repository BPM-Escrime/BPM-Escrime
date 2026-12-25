/**
 * Outils MCP des exercices et du matériel du club (#2689, lot 2), sur une base SQLite réelle
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../database';
import { hasNodeSqlite } from '../../database/testing/nodeSqliteDatabase';
import { CONTRACT_MCP_TOOLS, withoutDataUrls } from '../engine/api/mcpAdapter';
import type { McpWriteDeps } from './mcpWriteTools';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;
const tools = () => [...CONTRACT_MCP_TOOLS.read, ...CONTRACT_MCP_TOOLS.write];

describe('outils MCP du lot 2 (#2689)', () => {
  it('verrou d’inventaire et imports : aucun outil', () => {
    const names = tools().map(t => t.name);
    for (const n of ['set_club_inventory_lock', 'import_club_items', 'import_club_exercises']) {
      expect(names).not.toContain(n);
    }
  });

  it('suppressions signalées destructives', () => {
    const destructive = CONTRACT_MCP_TOOLS.write
      .filter(t => t.annotations?.destructiveHint)
      .map(t => t.name);
    expect(destructive).toEqual(
      expect.arrayContaining([
        'delete_club_exercise',
        'remove_club_item',
        'delete_club_loan',
        'delete_club_category',
        'delete_club_brand',
      ])
    );
  });

  it('fichiers intégrés retirés des résultats, le reste intact', () => {
    const when = new Date('2026-12-25');
    expect(
      withoutDataUrls([{ name: 'a', image: 'data:image/png;base64,AA', images: ['data:x'], when }])
    ).toEqual([{ name: 'a', when }]);
    expect(withoutDataUrls({ images: [] })).toEqual({ images: [] });
  });
});

let db: DatabaseManager;
let clubId: string;
const deps = () =>
  ({ db, notify: vi.fn(), remoteServers: () => [], cyranoStatus: () => null }) as McpWriteDeps;
const run = async (name: string, args: Record<string, unknown>) =>
  (await tools()
    .find(t => t.name === name)!
    .run(deps(), args)) as any;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  clubId = db.club.createClub({ name: 'Cercle' }).id;
});
afterEach(() => db.close());

d('matériel par l’agent sur base réelle (#2689)', () => {
  it('ajout puis lecture, sans la facture', async () => {
    const added = await run('add_club_item', {
      clubId,
      details: {
        name: 'Veste',
        category: 'jacket',
        invoicePdf: 'data:application/pdf;base64,AA==',
      },
    });
    expect(added).not.toHaveProperty('invoicePdf');
    const items = await run('list_club_items', { clubId });
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe('Veste');
    expect(items[0]).not.toHaveProperty('invoicePdf');
  });

  it('prêts : le nom de l’emprunteur, ni licence ni date de naissance ni photo', async () => {
    const member = db.club.createMember(clubId, {
      firstName: 'Ana',
      lastName: 'Dupont',
      license: '123456',
      birthDate: '2012-03-04',
    });
    const item = await run('add_club_item', {
      clubId,
      details: { name: 'Masque', category: 'mask' },
    });
    await run('lend_club_item', { itemId: item.id, memberId: member.id });
    const [loan] = await run('list_club_loans', { clubId });
    expect(loan.memberName).toContain('Dupont');
    expect(JSON.stringify(loan)).not.toMatch(/123456|2012-03-04|photo|license|birth/i);
  });

  it('inventaire verrouillé : écriture refusée', async () => {
    db.clubInventory.setInventoryLock(clubId, true);
    await expect(
      run('add_club_item', { clubId, details: { name: 'Masque', category: 'mask' } })
    ).rejects.toThrow(/verrouillé/);
  });
});
