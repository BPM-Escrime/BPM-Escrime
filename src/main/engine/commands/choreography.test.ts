/**
 * Bibliothèque de chorégraphies (docs/adr/0027 § 3 à 5) : commandes du contrat sur une vraie base,
 * révision, fichiers .chore / .bpchoreo, club, réseau.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import type { OperationName } from '../../../shared/api/contract';
import type { Choreography } from '../../../shared/domain/choreography';
import { clubWeaponRefusal } from '../../../shared/domain/stations/clubWeapons';
import { invoke } from '../api/engine';
import { CLUB_FILE_OPERATIONS } from '../api/wsAdapter';
import type { CommandContext } from './context';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;

const doc = (title: string): Choreography => ({
  schemaVersion: 1,
  discipline: 'laserChoreography',
  title,
  plot: '',
  club: '',
  duration: '03m:00s',
  opposition: '02m:00s',
  ensemble: false,
  fighters: [],
  assistants: [],
  sequences: [],
});

describe('droits', () => {
  it('fichiers au poste seulement', () => {
    expect(CLUB_FILE_OPERATIONS.has('importChoreography')).toBe(true);
    expect(CLUB_FILE_OPERATIONS.has('exportChoreography')).toBe(true);
  });

  it('portée d’arme : la discipline du document fait l’arme', () => {
    const epee = new Set(['E']);
    const laser = new Set(['L']);
    const input = { document: doc('x') };
    expect(clubWeaponRefusal('createChoreography', input, epee)).toBe(true);
    expect(clubWeaponRefusal('createChoreography', input, laser)).toBe(false);
  });
});

const b64 = (text: string) => Buffer.from(text, 'utf-8').toString('base64');

d('bibliothèque', () => {
  let db: DatabaseManager;
  let ctx: CommandContext;
  beforeEach(async () => {
    db = new DatabaseManager(':memory:');
    await db.open(':memory:');
    ctx = { db };
  });
  afterEach(() => db.close());
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const op = (name: OperationName, input: Record<string, unknown> = {}) =>
    invoke(ctx, name, input) as Promise<any>;

  it('crée, liste, remplace avec la révision attendue, supprime', async () => {
    const c = await op('createChoreography', { clubId: null, document: doc('Duel') });
    expect(c.revision).toBe(1);
    const list = await op('listChoreographies');
    expect(list).toHaveLength(1);
    expect(list[0]).not.toHaveProperty('document');
    const next = await op('updateChoreography', {
      choreographyId: c.id,
      document: doc('Duel 2'),
      expectedRevision: 1,
    });
    expect(next).toMatchObject({ revision: 2, title: 'Duel 2' });
    await expect(
      op('updateChoreography', { choreographyId: c.id, document: doc('x'), expectedRevision: 1 })
    ).rejects.toMatchObject({ code: 'revision_conflict' });
    await op('deleteChoreography', { choreographyId: c.id });
    expect(await op('getChoreography', { choreographyId: c.id })).toBeNull();
  });

  it('refuse un document invalide à chaque écriture', async () => {
    await expect(
      op('createChoreography', { clubId: null, document: { ...doc('x'), schemaVersion: 2 } })
    ).rejects.toMatchObject({ code: 'invalid_input' });
  });

  it.each(['chore', 'bpchoreo'] as const)('exporte puis réimporte en %s', async format => {
    const c = await op('createChoreography', { clubId: null, document: doc('Duel / final') });
    const file = await op('exportChoreography', { choreographyId: c.id, format });
    expect(file.fileName).toBe(`Duel  final.${format}`);
    const back = await op('importChoreography', {
      clubId: null,
      format,
      content: file.content,
    });
    expect(back.document).toEqual(doc('Duel / final'));
  });

  it('fichier illisible : invalid_file', async () => {
    for (const format of ['chore', 'bpchoreo']) {
      await expect(
        op('importChoreography', { clubId: null, format, content: b64('<Autre/>') })
      ).rejects.toMatchObject({ code: 'invalid_file' });
    }
  });

  it('club : sauvegarde, restauration, suppression', async () => {
    const club = await op('createClub', { name: 'Cercle' });
    await op('createChoreography', { clubId: club.id, document: doc('Au club') });
    await op('createChoreography', { clubId: null, document: doc('Libre') });
    const backup = db.clubBackup.exportClub(club.id);
    expect(backup.tables.choreographies).toHaveLength(1);
    await op('deleteClub', { clubId: club.id });
    expect(await op('listChoreographies')).toHaveLength(1);
    db.clubBackup.importClub(backup);
    expect(await op('listChoreographies', { clubId: club.id })).toHaveLength(1);
  });
});
