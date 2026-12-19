// @vitest-environment node
/**
 * Import d'un .bpm de compétition dans le Mode Club (docs/adr/0100) par le contrat, sur des bases
 * SQLite réelles : aperçu sans écriture, import idempotent, archive chiffrée, fichier invalide,
 * annulation. Contenu base64, jamais de chemin.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DatabaseManager } from '../../../database';
import { Category, Gender, Weapon } from '../../../shared/types';
import type { CommandContext } from './context';
import { invoke } from '../api/engine';
import { ApiError } from '../../../shared/api/client';
import { encryptBpmBuffer } from '../../bpmCrypto';

let dir: string;
let db: DatabaseManager;
let ctx: CommandContext;
let clubId: string;
let lea: string;
const run = (op: string, input: Record<string, unknown>) =>
  invoke(ctx, op as never, input as never) as Promise<any>;
const leftovers = () => fs.readdirSync(dir).filter(f => f.startsWith('.'));
const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return null;
  } catch (e) {
    return e instanceof ApiError ? e.code : String(e);
  }
};

/** Un .bpm minimal : une épreuve d'épée, trois tireurs, une poule, trois matchs */
async function makeBpm(twice = false): Promise<Buffer> {
  const file = path.join(dir, 'source.bpm');
  const src = new DatabaseManager(file);
  await src.open();
  for (let k = 0; k < (twice ? 2 : 1); k++) {
    const pre = k === 0 ? 'm' : 'k';
    const comp = src.createCompetition({
      title: k === 0 ? 'Open de Noël' : 'Open du Nouvel An',
      date: new Date(k === 0 ? '2026-12-06' : '2027-01-10'),
      weapon: Weapon.EPEE,
      gender: Gender.MALE,
      category: Category.SENIOR,
    } as never);
    const mk = (last: string, first: string, license?: string) =>
      src.addFencer(comp.id, {
        lastName: last,
        firstName: first,
        license,
        gender: Gender.MALE,
      } as never).id;
    const f1 = mk('Dupont', 'Léa', '111');
    const f2 = mk('Autre', 'Zoé');
    const f3 = mk('Martin', 'Paul');
    const raw = (src as unknown as { db: { exec(s: string): void; prepare(s: string): any } }).db;
    const t = '2026-12-06T10:00:00.000Z';
    raw.exec(
      `INSERT INTO phases (id, competition_id, name, type, order_index, created_at, updated_at)
       VALUES ('ph${k}', '${comp.id}', 'Poules', 'pool', 0, '${t}', '${t}');
       INSERT INTO pools (id, phase_id, number, created_at, updated_at) VALUES ('p${k}', 'ph${k}', 1, '${t}', '${t}')`
    );
    const score = (v: number) => JSON.stringify({ value: v, isVictory: false });
    const match = (id: string, num: number, a: string, b: string | null, sa: number, sb: number) =>
      raw
        .prepare(
          `INSERT INTO matches (id, number, pool_id, fencer_a_id, fencer_b_id, score_a, score_b,
             max_score, status, created_at, updated_at) VALUES (?, ?, 'p${k}', ?, ?, ?, ?, 5, 'finished', ?, ?)`
        )
        .run(id, num, a, b, b ? score(sa) : null, b ? score(sb) : null, t, t);
    match(`${pre}1`, 1, f1, f2, 5, 3);
    match(`${pre}2`, 2, f3, f1, 2, 5);
    match(`${pre}3`, 3, f2, null, 0, 0);
  }
  src.close();
  const buf = fs.readFileSync(file);
  fs.rmSync(file, { force: true });
  for (const s of ['-wal', '-shm']) fs.rmSync(file + s, { force: true });
  return buf;
}

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-clubimport-'));
  db = new DatabaseManager(path.join(dir, 'bellepoule.db'));
  await db.open();
  ctx = { db, emitChange: () => undefined };
  clubId = db.club.createClub({ name: 'Club' }).id;
  lea = db.club.createMember(clubId, { firstName: 'Léa', lastName: 'Dupont', license: '111' }).id;
  db.club.createMember(clubId, { firstName: 'Paul', lastName: 'Martin' });
});
afterEach(() => {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('getClubCompetitionImportPreview / importClubCompetition (ADR-0100)', () => {
  it('aperçu : épreuves, tireurs rapprochés, combats retenus ; rien n’est écrit', async () => {
    const content = (await makeBpm()).toString('base64');
    const p = await run('getClubCompetitionImportPreview', { clubId, content });
    expect(p.alreadyImported).toBe(false);
    expect(p.competitions).toHaveLength(1);
    const c = p.competitions[0];
    expect(c).toMatchObject({ title: 'Open de Noël', date: '2026-12-06', weapon: 'E', bouts: 2 });
    expect(c.skipped.bye).toBe(1);
    expect(c.fencers.map((f: any) => [f.name, f.status])).toEqual([
      ['Dupont Léa', 'matched'],
      ['Autre Zoé', 'unknown'],
      ['Martin Paul', 'matched'],
    ]);
    expect(db.club.listBouts({ clubId })).toEqual([]);
    expect(db.getAllCompetitions().map(x => x.title)).not.toContain('Open de Noël');
    expect(leftovers()).toEqual([]);
  });

  it('import : combats, palmarès, mémorisation ; ré-import du même fichier sans effet', async () => {
    const content = (await makeBpm()).toString('base64');
    const preview = await run('getClubCompetitionImportPreview', { clubId, content });
    const ref = preview.competitions[0].ref;
    const zoe = preview.competitions[0].fencers.find((f: any) => f.name === 'Autre Zoé').key;
    const r = await run('importClubCompetition', {
      clubId,
      content,
      competitions: [ref],
      mappings: { [zoe]: null },
      fileName: 'noel.bpm',
    });
    expect(r.alreadyImported).toBe(false);
    expect(r.import).toMatchObject({ bouts: 2, members: 2, skipped: 1, fileName: 'noel.bpm' });
    const bouts = db.club.listBouts({ clubId });
    expect(bouts.map(b => b.source)).toEqual(['competition', 'competition']);
    expect(bouts.find(b => b.sourceMatchId === 'm1')).toMatchObject({
      memberAId: lea,
      memberBId: null,
      opponent: { name: 'Autre Zoé' },
    });
    expect(await run('listClubCompetitionImports', { clubId })).toHaveLength(1);
    const [listed] = await run('listClubCompetitionImports', { clubId });
    expect(listed.results.filter((r: any) => r.memberId === lea)).toHaveLength(1);
    // Ré-import : même empreinte
    const again = await run('importClubCompetition', {
      clubId,
      content,
      competitions: [ref],
      mappings: {},
    });
    expect(again.alreadyImported).toBe(true);
    expect(db.club.listBouts({ clubId })).toHaveLength(2);
    // L'aperçu suivant le sait ; un tireur ignoré (hors club) n'est pas gardé : aucun nom hors combat
    const next = await run('getClubCompetitionImportPreview', { clubId, content });
    expect(next.alreadyImported).toBe(true);
    expect(next.competitions[0]).toMatchObject({ alreadyImported: true, duplicates: 2 });
    expect(next.competitions[0].fencers.find((f: any) => f.key === zoe).ignored).toBeFalsy();
    expect(db.clubCompetition.getMappings(clubId)).not.toHaveProperty(zoe);
    expect(leftovers()).toEqual([]);
  });

  it('membre créé avec l’import : même transaction, rien d’écrit si l’import échoue', async () => {
    const content = (await makeBpm()).toString('base64');
    const preview = await run('getClubCompetitionImportPreview', { clubId, content });
    const zoe = preview.competitions[0].fencers.find((f: any) => f.name === 'Autre Zoé').key;
    const membersBefore = db.club.listMembers(clubId, true).length;
    // Échec : aucune épreuve choisie → le membre à créer n'existe pas non plus
    await expect(
      run('importClubCompetition', {
        clubId,
        content,
        competitions: ['inconnue'],
        mappings: {},
        newMembers: [{ key: zoe, firstName: 'Zoé', lastName: 'Autre' }],
      })
    ).rejects.toMatchObject({ code: 'club_refused' });
    expect(db.club.listMembers(clubId, true)).toHaveLength(membersBefore);
    // Succès : membre créé et combats rattachés
    const ref = preview.competitions[0].ref;
    await run('importClubCompetition', {
      clubId,
      content,
      competitions: [ref],
      mappings: {},
      newMembers: [{ key: zoe, firstName: 'Zoé', lastName: 'Autre' }],
    });
    expect(db.club.listMembers(clubId, true)).toHaveLength(membersBefore + 1);
    expect(db.club.listBouts({ clubId }).every(b => b.memberAId && b.memberBId)).toBe(true);
  });

  it('cas ambigu : refusé sans choix explicite, accepté avec (ADR-0100)', async () => {
    // Deux membres de même nom : le tireur « Autre Zoé » devient ambigu
    const z1 = db.club.createMember(clubId, { firstName: 'Zoé', lastName: 'Autre' }).id;
    db.club.createMember(clubId, { firstName: 'Zoé', lastName: 'Autre' });
    const content = (await makeBpm()).toString('base64');
    const preview = await run('getClubCompetitionImportPreview', { clubId, content });
    const c = preview.competitions[0];
    const zoe = c.fencers.find((f: any) => f.name === 'Autre Zoé');
    expect(zoe.status).toBe('ambiguous');
    await expect(
      run('importClubCompetition', { clubId, content, competitions: [c.ref], mappings: {} })
    ).rejects.toMatchObject({ code: 'club_refused' });
    expect(db.club.listBouts({ clubId })).toEqual([]);
    const ok = await run('importClubCompetition', {
      clubId,
      content,
      competitions: [c.ref],
      mappings: { [zoe.key]: z1 },
    });
    expect(ok.alreadyImported).toBe(false);
  });

  it('classement du club : le coefficient enregistré pondère les combats de compétition', async () => {
    const content = (await makeBpm()).toString('base64');
    const preview = await run('getClubCompetitionImportPreview', { clubId, content });
    await run('importClubCompetition', {
      clubId,
      content,
      competitions: [preview.competitions[0].ref],
      mappings: {},
    });
    const plain = await run('getClubLeaderboard', { clubId });
    db.club.updateClub(clubId, { competitionWeight: 3 });
    const weighted = await run('getClubLeaderboard', { clubId });
    expect(plain.find((m: any) => m.memberId === lea).weightedWinRate).toBeUndefined();
    expect(weighted.find((m: any) => m.memberId === lea).weightedWinRate).toBeDefined();
  });

  it('un choix vaut pour toutes les épreuves du fichier (ADR-0100)', async () => {
    db.club.createMember(clubId, { firstName: 'Zoé', lastName: 'Autre' });
    db.club.createMember(clubId, { firstName: 'Zoé', lastName: 'Autre' });
    const content = (await makeBpm(true)).toString('base64');
    const preview = await run('getClubCompetitionImportPreview', { clubId, content });
    expect(preview.competitions).toHaveLength(2);
    const zoe = preview.competitions[0].fencers.find((f: any) => f.name === 'Autre Zoé');
    const choice = zoe.candidateIds[0];
    // Un seul choix pour la clé du tireur, deux épreuves : aucune ne reste ambiguë
    const r = await run('importClubCompetition', {
      clubId,
      content,
      competitions: preview.competitions.map((c: any) => c.ref),
      mappings: { [zoe.key]: choice },
    });
    expect(r.import.competitions).toHaveLength(2);
    expect(r.import.bouts).toBe(4);
  });

  it('opérations du contrat de l’import : aucun outil MCP (ADR-0100)', async () => {
    const { contract } = await import('../../../shared/api/contract');
    for (const n of [
      'getClubCompetitionImportPreview',
      'importClubCompetition',
      'listClubCompetitionImports',
      'deleteClubCompetitionImport',
    ] as const) {
      expect((contract[n] as { mcp?: unknown }).mcp).toBeUndefined();
    }
  });

  it('annulation par deleteClubCompetitionImport', async () => {
    const content = (await makeBpm()).toString('base64');
    const preview = await run('getClubCompetitionImportPreview', { clubId, content });
    const { import: imp } = await run('importClubCompetition', {
      clubId,
      content,
      competitions: [preview.competitions[0].ref],
      mappings: {},
    });
    expect(await run('deleteClubCompetitionImport', { importId: imp.id })).toEqual({
      deleted: true,
    });
    expect(db.club.listBouts({ clubId })).toEqual([]);
    expect(await run('deleteClubCompetitionImport', { importId: imp.id })).toEqual({
      deleted: false,
    });
  });

  it('archive chiffrée : mot de passe requis, faux, puis bon', async () => {
    const enc = await encryptBpmBuffer(await makeBpm(), 'motdepasse');
    const content = enc.toString('base64');
    expect(await code(run('getClubCompetitionImportPreview', { clubId, content }))).toBe(
      'password_required'
    );
    expect(
      await code(
        run('getClubCompetitionImportPreview', { clubId, content, password: 'mauvaismdp' })
      )
    ).toBe('wrong_password');
    const p = await run('getClubCompetitionImportPreview', {
      clubId,
      content,
      password: 'motdepasse',
    });
    expect(p.competitions).toHaveLength(1);
  });

  it('fichier invalide, aucune épreuve choisie, club inconnu : refusés', async () => {
    const junk = Buffer.from('ce nest pas une base de donnees').toString('base64');
    expect(await code(run('getClubCompetitionImportPreview', { clubId, content: junk }))).toBe(
      'invalid_file'
    );
    const content = (await makeBpm()).toString('base64');
    expect(
      await code(run('importClubCompetition', { clubId, content, competitions: [], mappings: {} }))
    ).toBe('club_refused');
    const preview = await run('getClubCompetitionImportPreview', { clubId, content });
    expect(
      await code(
        run('importClubCompetition', {
          clubId: 'inconnu',
          content,
          competitions: [preview.competitions[0].ref],
          mappings: {},
        })
      )
    ).toBe('club_refused');
    expect(leftovers()).toEqual([]);
  });
});
