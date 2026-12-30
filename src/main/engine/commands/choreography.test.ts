/**
 * Bibliothèque de chorégraphies (docs/adr/0027 § 3 à 5) : commandes du contrat sur une vraie base,
 * révision, fichiers .chore / .bpchoreo, club, réseau.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import type { OperationName } from '../../../shared/api/contract';
import { emptyChoreography, type Choreography } from '../../../shared/domain/choreography';
import { clubWeaponRefusal, filterClubData } from '../../../shared/domain/stations/clubWeapons';
import type { StationAccountV2 } from '../../../shared/domain/stations/accountsV2';
import { choreographyBackupReader } from '../../../shared/api/choreographySchema';
import { invoke } from '../api/engine';
import { wsAccountRefusal } from '../api/wsAdapter';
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
  it('export : commande en lecture, servie avec club:read seul à un compte limité à des armes', () => {
    const reader = {
      id: 'x',
      login: 'maitre',
      role: 'custom',
      competitionIds: [],
      roleIds: ['lecteur'],
      scopes: [{ type: 'weapon', id: 'L' }],
      customPermissions: ['club:read'],
    } as unknown as StationAccountV2;
    expect(
      wsAccountRefusal('exportChoreography', { choreographyId: 'h', format: 'chore' }, reader, 's')
    ).toBeNull();
    expect(
      wsAccountRefusal('deleteChoreography', { choreographyId: 'h' }, reader, 's')
    ).not.toBeNull();
  });

  it('import de fichier : refusé à un compte limité à des armes (arme dans le contenu)', () => {
    expect(clubWeaponRefusal('importChoreography', { content: '' }, new Set(['L']))).toBe(true);
  });

  it('vocabulaire : catalogue du club, écriture refusée à un compte limité à des armes', () => {
    const laser = new Set(['L']);
    expect(clubWeaponRefusal('updateChoreographyVocabulary', { clubId: 'c' }, laser)).toBe(true);
    expect(clubWeaponRefusal('importChoreographyVocabulary', { clubId: 'c' }, laser)).toBe(true);
    expect(clubWeaponRefusal('getChoreographyVocabulary', { clubId: 'c' }, laser)).toBe(false);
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
    ).rejects.toMatchObject({ code: 'revision_conflict', data: { revision: 2, missing: [] } });
    await op('deleteChoreography', { choreographyId: c.id });
    expect(await op('getChoreography', { choreographyId: c.id })).toBeNull();
  });

  it('refuse un document invalide à chaque écriture', async () => {
    const bad = { ...doc('x'), schemaVersion: 2 };
    await expect(op('createChoreography', { clubId: null, document: bad })).rejects.toMatchObject({
      code: 'invalid_input',
    });
    const c = await op('createChoreography', { clubId: null, document: doc('ok') });
    await expect(
      op('updateChoreography', { choreographyId: c.id, document: bad, expectedRevision: 1 })
    ).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(
      op('importChoreography', {
        clubId: null,
        format: 'bpchoreo',
        content: b64(JSON.stringify(bad)),
      })
    ).rejects.toMatchObject({ code: 'invalid_file' });
    expect(await op('listChoreographies')).toHaveLength(1);
  });

  it('révision lue et écrite dans la même transaction (ADR-0006)', async () => {
    const c = await op('createChoreography', { clubId: null, document: doc('a') });
    let inside = false;
    const steps: boolean[] = [];
    const real = db.transaction.bind(db);
    vi.spyOn(db, 'transaction').mockImplementation(fn => {
      inside = true;
      try {
        return real(fn);
      } finally {
        inside = false;
      }
    });
    const get = db.choreographies.get.bind(db.choreographies);
    const replace = db.choreographies.replace.bind(db.choreographies);
    vi.spyOn(db.choreographies, 'get').mockImplementation(id => {
      steps.push(inside);
      return get(id);
    });
    vi.spyOn(db.choreographies, 'replace').mockImplementation((id, d) => {
      steps.push(inside);
      return replace(id, d);
    });
    await op('updateChoreography', {
      choreographyId: c.id,
      document: doc('b'),
      expectedRevision: 1,
    });
    expect(steps.length).toBeGreaterThanOrEqual(2);
    expect(steps).not.toContain(false);
  });

  it('restauration .bpclub : document invalide refusé, rien n’est écrit', async () => {
    const club = await op('createClub', { name: 'Cercle' });
    await op('createChoreography', { clubId: club.id, document: doc('Au club') });
    const backup = db.clubBackup.exportClub(club.id);
    backup.tables.choreographies![0].document = '{"schemaVersion":2}';
    await op('deleteClub', { clubId: club.id });
    expect(() => db.clubBackup.importClub(backup, false, choreographyBackupReader)).toThrow(
      'chorégraphie illisible'
    );
    // Sans validateur : refus aussi
    expect(() => db.clubBackup.importClub(backup)).toThrow('chorégraphie illisible');
    expect(await op('getClub', { clubId: club.id })).toBeNull();
  });

  it('portée d’arme : les lectures ne montrent que les armes du compte', async () => {
    const laser = await op('createChoreography', { clubId: null, document: doc('Laser') });
    const art = await op('createChoreography', {
      clubId: null,
      document: { ...doc('Art'), discipline: 'artistic' },
    });
    const only = new Set(['A']);
    const list = await op('listChoreographies');
    expect(
      (filterClubData('listChoreographies', list, only) as { id: string }[]).map(x => x.id)
    ).toEqual([art.id]);
    const one = await op('getChoreography', { choreographyId: laser.id });
    expect(filterClubData('getChoreography', one, only)).toBeNull();
  });

  it('aucune écriture au journal (ADR-0022)', async () => {
    const append = vi.spyOn(db.eventLog, 'append');
    const c = await op('createChoreography', { clubId: null, document: doc('a') });
    const file = await op('exportChoreography', { choreographyId: c.id, format: 'chore' });
    await op('importChoreography', { clubId: null, format: 'chore', content: file.content });
    await op('updateChoreography', {
      choreographyId: c.id,
      document: doc('b'),
      expectedRevision: 1,
    });
    await op('deleteChoreography', { choreographyId: c.id });
    expect(append).not.toHaveBeenCalled();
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

  const artistic = (title: string): Choreography => ({
    ...doc(title),
    discipline: 'artistic',
    fighters: [{ id: 1, lastName: 'Martin', firstName: 'Léa', license: '12', captain: false }],
    sequences: [
      {
        type: 'phrase',
        description: 'ouverture',
        actions: [
          {
            moves: [
              {
                fighterId: 1,
                rightHand: { technique: 'Parade cape', zone: '', target: 0 },
                leftHand: { technique: '', zone: '', target: 0 },
                footwork: 'Marche',
                force: 'f',
                comment: 'commentaire',
                speech: 'réplique',
                level: 'simple',
                imposed: { form: '1', brick: '2', pass: '3' },
                position: { xCm: 1, yCm: 2, facingDeg: 3 },
                line: 9,
                lineHeight: 'low',
              },
            ],
          },
        ],
      },
    ],
  });

  it('exporte puis réimporte en xlsx : noms et colonnes FFE gardés, le reste perdu', async () => {
    const c = await op('createChoreography', { clubId: null, document: artistic('Solo') });
    const file = await op('exportChoreography', { choreographyId: c.id, format: 'xlsx' });
    expect(file.fileName).toBe('Solo.xlsx');
    const back = await op('importChoreography', {
      clubId: null,
      format: 'xlsx',
      content: file.content,
      title: 'Relu',
    });
    expect(back.document).toMatchObject({ discipline: 'artistic', title: 'Relu' });
    expect(back.document.fighters).toEqual([
      { id: 1, lastName: 'Martin', firstName: 'Léa', license: '', captain: false },
    ]);
    expect(back.document.sequences).toEqual([
      {
        type: 'phrase',
        description: '',
        actions: [
          {
            moves: [
              {
                fighterId: 1,
                rightHand: { technique: 'Parade cape', zone: '', target: 0 },
                leftHand: { technique: '', zone: '', target: 0 },
                footwork: 'Marche',
                force: '',
                comment: '',
                line: 9,
                lineHeight: 'low',
              },
            ],
          },
        ],
      },
    ]);
  });

  it('xlsx : escrime artistique seulement', async () => {
    const c = await op('createChoreography', { clubId: null, document: doc('Sabre') });
    await expect(
      op('exportChoreography', { choreographyId: c.id, format: 'xlsx' })
    ).rejects.toMatchObject({ code: 'club_refused' });
  });

  it('classeur illisible : invalid_file, rien d’écrit', async () => {
    await expect(
      op('importChoreography', { clubId: null, format: 'xlsx', content: b64('pas un zip') })
    ).rejects.toMatchObject({ code: 'invalid_file' });
    expect(await op('listChoreographies')).toHaveLength(0);
  });

  it('position de parade : de 1 à 9', async () => {
    for (const line of [0, 10]) {
      const bad = artistic('x');
      bad.sequences[0].actions[0].moves[0].line = line;
      await expect(op('createChoreography', { clubId: null, document: bad })).rejects.toMatchObject(
        { code: 'invalid_input' }
      );
    }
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
    db.clubBackup.importClub(backup, false, choreographyBackupReader);
    expect(await op('listChoreographies', { clubId: club.id })).toHaveLength(1);
  });

  it('vocabulaire du club : révision, import CSV, sauvegarde et suppression', async () => {
    const club = await op('createClub', { name: 'Cercle' });
    const clubId = club.id;
    expect(await op('getChoreographyVocabulary', { clubId })).toEqual({
      clubId,
      terms: [],
      revision: 0,
    });
    const terms = [{ kind: 'technique', label: ' Estoc ', level: 'advanced' }];
    await op('updateChoreographyVocabulary', { clubId, terms, expectedRevision: 0 });
    await expect(
      op('updateChoreographyVocabulary', { clubId, terms: [], expectedRevision: 0 })
    ).rejects.toMatchObject({ code: 'revision_conflict', data: { revision: 1, missing: [] } });
    const merged = await op('importChoreographyVocabulary', {
      clubId,
      content: b64('Main;Deplacement;Zone\nestoc;Appel;\n'),
    });
    expect(merged.terms).toEqual([
      { kind: 'technique', label: 'Estoc', level: 'advanced' },
      { kind: 'footwork', label: 'Appel' },
    ]);
    await expect(
      op('importChoreographyVocabulary', { clubId, content: b64('n’importe quoi') })
    ).rejects.toMatchObject({ code: 'invalid_file' });
    await expect(op('getChoreographyVocabulary', { clubId: 'inconnu' })).rejects.toMatchObject({
      code: 'club_refused',
    });
    const backup = db.clubBackup.exportClub(clubId);
    await op('deleteClub', { clubId });
    db.clubBackup.importClub(backup, false, choreographyBackupReader);
    expect((await op('getChoreographyVocabulary', { clubId })).terms).toHaveLength(2);
    await op('deleteClub', { clubId });
    db.clubBackup.importClub({ ...backup, tables: { clubs: backup.tables.clubs } });
    expect((await op('getChoreographyVocabulary', { clubId })).revision).toBe(0);
  });

  it('hors club : vocabulaire du poste, distinct du club et absent de sa sauvegarde', async () => {
    const { id: clubId } = await op('createClub', { name: 'Cercle' });
    const terms = [{ kind: 'technique', label: 'Botte du poste' }];
    await op('updateChoreographyVocabulary', { clubId: null, terms, expectedRevision: 0 });
    expect(await op('getChoreographyVocabulary', { clubId: null })).toEqual({
      clubId: null,
      terms,
      revision: 1,
    });
    // Même table que celle des clubs, sous une clé vide (ADR-0027 § 3)
    const raw = db as unknown as { db: { prepare(sql: string): { all(): unknown[] } } };
    const rows = raw.db.prepare('SELECT club_id FROM choreography_vocabularies').all();
    expect(rows).toEqual([expect.objectContaining({ club_id: '' })]);
    const merged = await op('importChoreographyVocabulary', {
      clubId: null,
      content: b64('Main;Deplacement;Zone\n;Appel;\n'),
    });
    expect(merged.terms).toHaveLength(2);
    expect((await op('getChoreographyVocabulary', { clubId })).terms).toEqual([]);
    expect(JSON.stringify(db.clubBackup.exportClub(clubId))).not.toContain('Botte du poste');
    // Sans filtre : toute la bibliothèque, chorégraphies de club comprises
    await op('createChoreography', { clubId, document: emptyChoreography('Du club') });
    await op('createChoreography', { clubId: null, document: emptyChoreography('Libre') });
    expect((await op('listChoreographies')).map((c: { title: string }) => c.title)).toEqual([
      'Du club',
      'Libre',
    ]);
  });

  it('vocabulaire : aucune écriture au journal, révision lue et écrite dans la transaction', async () => {
    const { id: clubId } = await op('createClub', { name: 'Cercle' });
    const append = vi.spyOn(db.eventLog, 'append');
    let inside = false;
    const steps: boolean[] = [];
    const real = db.transaction.bind(db);
    vi.spyOn(db, 'transaction').mockImplementation(fn => {
      inside = true;
      try {
        return real(fn);
      } finally {
        inside = false;
      }
    });
    const read = db.choreographies.vocabulary.bind(db.choreographies);
    const save = db.choreographies.saveVocabulary.bind(db.choreographies);
    let reads = 0;
    vi.spyOn(db.choreographies, 'vocabulary').mockImplementation(id => {
      // La première lecture est le contrôle de révision
      if (reads++ === 0) steps.push(inside);
      return read(id);
    });
    vi.spyOn(db.choreographies, 'saveVocabulary').mockImplementation((id, terms) => {
      steps.push(inside);
      return save(id, terms);
    });
    await op('updateChoreographyVocabulary', { clubId, terms: [], expectedRevision: 0 });
    expect(steps).toEqual([true, true]);
    await op('importChoreographyVocabulary', {
      clubId,
      content: b64('Main;Deplacement;Zone\nA;;\n'),
    });
    expect(append).not.toHaveBeenCalled();
  });

  it('vocabulaire : remplacement d’un club présent, document illisible refusé', async () => {
    const { id: clubId } = await op('createClub', { name: 'Cercle' });
    const terms = [{ kind: 'technique', label: 'Estoc' }];
    await op('updateChoreographyVocabulary', { clubId, terms, expectedRevision: 0 });
    const backup = db.clubBackup.exportClub(clubId);
    db.clubBackup.importClub(backup, true, choreographyBackupReader);
    expect((await op('getChoreographyVocabulary', { clubId })).terms).toEqual(terms);
    const bad = {
      ...backup,
      tables: {
        ...backup.tables,
        choreography_vocabularies: [
          { ...backup.tables.choreography_vocabularies![0], document: '{"kind":1}' },
        ],
      },
    };
    expect(() => db.clubBackup.importClub(bad, true, choreographyBackupReader)).toThrow(
      'vocabulaire illisible'
    );
    // Sauvegarde sans vocabulaire : l'ancien ne survit pas au remplacement
    const { choreography_vocabularies: _, ...tables } = backup.tables;
    db.clubBackup.importClub({ ...backup, tables }, true, choreographyBackupReader);
    expect((await op('getChoreographyVocabulary', { clubId })).terms).toEqual([]);
  });
});
