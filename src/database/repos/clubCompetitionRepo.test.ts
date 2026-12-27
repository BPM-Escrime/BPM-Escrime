/**
 * Mode Club, import d'une compétition (docs/adr/0100) : lecture d'un .bpm, écriture idempotente,
 * séance fictive, palmarès, annulation, purge d'un membre. SQLite réel (node:sqlite en mémoire).
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { ClubRepo } from './clubRepo';
import { ClubCompetitionRepo } from './clubCompetitionRepo';
import { CompetitionSourceRepo } from './competitionSourceRepo';
import type { SqlExecutor } from './sqlExecutor';
import { ALL_MIGRATIONS } from '../migrations/migrations';
import { Weapon } from '../../shared/types';
import { PrivacyRepo } from './privacyRepo';
import { ClubBackupRepo } from './clubBackupRepo';
import { decodeClubBackup, encodeClubBackup } from '../../main/clubBackupFile';
import { planCompetition } from '../../shared/domain/club/competitionPlan';

let DatabaseSync: (new (path: string) => SqliteDb) | null = null;
try {
  DatabaseSync = require('node:sqlite').DatabaseSync;
} catch {
  DatabaseSync = null;
}

interface SqliteStmt {
  run(...p: unknown[]): unknown;
  get(...p: unknown[]): unknown;
  all(...p: unknown[]): unknown[];
}
interface SqliteDb {
  exec(sql: string): void;
  prepare(sql: string): SqliteStmt;
}

function makeSql(db: SqliteDb): SqlExecutor {
  return {
    db: db as unknown as SqlExecutor['db'],
    run: (sql, params = []) => db.prepare(sql).run(...params) as never,
    queryOne: <T>(sql: string, params: unknown[] = []) =>
      (db.prepare(sql).get(...params) as T | undefined) ?? null,
    queryAll: <T>(sql: string, params: unknown[] = []) => db.prepare(sql).all(...params) as T[],
    transaction: fn => fn(),
  };
}

const migrated = () => {
  const db = new DatabaseSync!(':memory:');
  for (const m of ALL_MIGRATIONS) m.up({ run: (s: string) => db.exec(s) });
  return db;
};

const score = (value: number, extra = {}) => JSON.stringify({ value, isVictory: false, ...extra });

/** Un .bpm minimal : poule de 3 tireurs, un match de tableau, un forfait, un bye */
function seedSource(db: SqliteDb): void {
  const t = '2026-12-06T10:00:00.000Z';
  const run = (sql: string, ...p: unknown[]) => db.prepare(sql).run(...p);
  run(
    `INSERT INTO competitions (id, title, date, weapon, gender, category, created_at, updated_at)
     VALUES ('e1', 'Tournoi de Noël', '2026-12-06T00:00:00.000Z', 'L', 'M', 'SENIOR', ?, ?)`,
    t,
    t
  );
  run(
    `INSERT INTO phases (id, competition_id, name, type, order_index, created_at, updated_at)
     VALUES ('ph1', 'e1', 'Poules', 'pool', 0, ?, ?)`,
    t,
    t
  );
  run(
    `INSERT INTO pools (id, phase_id, number, created_at, updated_at) VALUES ('p1', 'ph1', 1, ?, ?)`,
    t,
    t
  );
  const fencer = (id: string, ref: number, last: string, first: string, rank: number | null) =>
    run(
      `INSERT INTO fencers (id, competition_id, ref, last_name, first_name, birth_date, gender, club,
         license, final_ranking, created_at, updated_at)
       VALUES (?, 'e1', ?, ?, ?, '2008-03-02T00:00:00.000Z', 'M', 'Autre club', ?, ?, ?, ?)`,
      id,
      ref,
      last,
      first,
      id === 'f1' ? '111' : null,
      rank,
      t,
      t
    );
  fencer('f1', 1, 'Dupont', 'Léa', 2);
  fencer('f2', 2, 'Martin', 'Paul', 1);
  fencer('f3', 3, 'Autre', 'Zoé', 3);
  const match = (
    id: string,
    num: number,
    a: string | null,
    b: string | null,
    sa: string | null,
    sb: string | null,
    pool: string | null,
    round: number | null,
    status = 'finished'
  ) =>
    run(
      `INSERT INTO matches (id, number, pool_id, table_id, fencer_a_id, fencer_b_id, score_a, score_b,
         max_score, status, round, duration, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 5, ?, ?, 90, ?, ?)`,
      id,
      num,
      pool,
      pool ? null : 'e1',
      a,
      b,
      sa,
      sb,
      status,
      round,
      t,
      t
    );
  match('x1', 1, 'f1', 'f3', score(5), score(2), 'p1', null);
  match('x2', 2, 'f2', 'f1', score(4), score(5), 'p1', null);
  match('x3', 3, 'f2', 'f3', score(0, { isForfait: true }), score(5), 'p1', null);
  match('x4', 4, 'f1', 'f2', score(15), score(12), null, 4);
  match('x5', 5, 'f3', null, score(5), null, 'p1', null);
  run(
    `INSERT INTO match_touches (id, match_id, fencer_id, zone, points, timestamp)
     VALUES ('t1', 'x1', 'f1', 'A', 1, '1'), ('t2', 'x1', 'f1', 'C', 5, '2'),
            ('t3', 'x1', 'f3', 'B', 3, '3')`
  );
  run(
    `INSERT INTO match_cards (id, match_id, fencer_id, card_type, reason, timestamp)
     VALUES ('c1', 'x1', 'f1', 'yellow', 'r', '1')`
  );
}

describe.skipIf(!DatabaseSync)('import d’une compétition dans le club (docs/adr/0100)', () => {
  let club: ClubRepo;
  let imports: ClubCompetitionRepo;
  let clubDb: SqliteDb;
  let cid: string;
  let lea: string;
  let paul: string;

  const plan = () => {
    const src = migrated();
    seedSource(src);
    const comps = new CompetitionSourceRepo(makeSql(src)).readCompetitions();
    const members = club.listMembers(cid, true).map(m => ({
      id: m.id,
      firstName: m.firstName,
      lastName: m.lastName,
      license: m.license,
      birthYear: m.birthYear,
    }));
    return { comps, plan: planCompetition(comps[0], members) };
  };

  const write = (hash = 'h1') => {
    const { plan: p } = plan();
    return imports.writeImport({
      clubId: cid,
      fileName: 'noel.bpm',
      fileHash: hash,
      competitions: [
        {
          ref: p.ref,
          title: p.title,
          date: p.date,
          weapon: Weapon.LASER,
          category: p.category,
          bouts: p.bouts,
          results: p.results,
        },
      ],
      skipped: Object.values(p.skipped).reduce((a, b) => a + b, 0),
      mappings: { 'lic:111': lea },
    });
  };

  beforeEach(() => {
    clubDb = migrated();
    club = new ClubRepo(makeSql(clubDb));
    imports = new ClubCompetitionRepo(makeSql(clubDb));
    cid = club.createClub({ name: 'Club' }).id;
    lea = club.createMember(cid, { firstName: 'Léa', lastName: 'Dupont', license: '111' }).id;
    paul = club.createMember(cid, { firstName: 'Paul', lastName: 'Martin' }).id;
  });

  it('aller-retour .bpclub : combats, palmarès, imports et correspondances conservés', async () => {
    write();
    const file = await encodeClubBackup(new ClubBackupRepo(makeSql(clubDb)).exportClub(cid));
    const otherDb = migrated();
    new ClubBackupRepo(makeSql(otherDb)).importClub(await decodeClubBackup(file));
    const other = new ClubRepo(makeSql(otherDb));
    const otherImports = new ClubCompetitionRepo(makeSql(otherDb));
    expect(other.listBouts({ clubId: cid, source: 'competition' })).toHaveLength(3);
    expect(otherImports.listImports(cid)).toHaveLength(1);
    expect(otherImports.listResults(cid).length).toBe(imports.listResults(cid).length);
    expect(otherImports.getMappings(cid)).toEqual(imports.getMappings(cid));
    // Idempotence conservée sur l'autre poste (empreinte du fichier)
    expect(otherImports.findImportByHash(cid, 'h1')).not.toBeNull();
  });

  it('.bpm sans touches ni cartons : combats sans zones ni cartons (NULL, ADR-0094)', () => {
    const src = migrated();
    seedSource(src);
    src.exec('DELETE FROM match_cards; DELETE FROM match_touches');
    const comps = new CompetitionSourceRepo(makeSql(src)).readCompetitions();
    expect(comps[0].matches.every(m => m.touches === undefined && m.cards === undefined)).toBe(
      true
    );
    const members = club.listMembers(cid, true).map(m => ({
      id: m.id,
      firstName: m.firstName,
      lastName: m.lastName,
      license: m.license,
      birthYear: m.birthYear,
    }));
    const p = planCompetition(comps[0], members);
    expect(p.bouts.every(b => b.cardsA === undefined && b.zonesA === undefined)).toBe(true);
  });

  it('cartons : chaîne vide si aucun carton dans une épreuve qui en a ; zones du corps et salves NULL (ADR-0094)', () => {
    write();
    const x2 = club.listBouts({ clubId: cid }).find(b => b.sourceMatchId === 'x2')!;
    expect(x2.cardsA).toBe('');
    expect(x2.cardsB).toBe('');
    for (const b of club.listBouts({ clubId: cid })) {
      expect(b.salvesA).toBeUndefined();
      expect(b.salvesB).toBeUndefined();
      expect(b.corpsA).toBeUndefined();
      expect(b.corpsB).toBeUndefined();
    }
  });

  it('salves du match écrites sur le combat du membre, pas du côté hors club (ADR-0056)', () => {
    const src = migrated();
    seedSource(src);
    src.exec(`UPDATE matches SET salves_a = 4, salves_b = 2 WHERE id = 'x1'`);
    const comps = new CompetitionSourceRepo(makeSql(src)).readCompetitions();
    const members = club.listMembers(cid, true).map(m => ({
      id: m.id,
      firstName: m.firstName,
      lastName: m.lastName,
      license: m.license,
      birthYear: m.birthYear,
    }));
    const p = planCompetition(comps[0], members);
    imports.writeImport({
      clubId: cid,
      fileName: 's.bpm',
      fileHash: 'hs',
      competitions: [
        {
          ref: p.ref,
          title: p.title,
          date: p.date,
          weapon: Weapon.LASER,
          category: p.category,
          bouts: p.bouts,
          results: p.results,
        },
      ],
      skipped: 0,
      mappings: {},
    });
    const x1 = club.listBouts({ clubId: cid }).find(b => b.sourceMatchId === 'x1')!;
    expect(x1.salvesA).toBe(4);
    expect(x1.salvesB).toBeUndefined();
  });

  it('catégorie de l’épreuve gardée dans le palmarès (ADR-0100)', () => {
    write();
    expect(imports.listResults(cid, lea)[0].category).toBe('SENIOR');
  });

  it('purge RGPD d’un membre : combats, palmarès et correspondances retirés (ADR-0100)', () => {
    write();
    const priv = new PrivacyRepo(makeSql(clubDb));
    priv.eraseMembersById([lea]);
    expect(imports.listResults(cid, lea)).toEqual([]);
    expect(imports.getMappings(cid)['lic:111']).toBeUndefined();
    expect(
      club.listBouts({ clubId: cid }).some(b => b.memberAId === lea || b.memberBId === lea)
    ).toBe(false);
  });

  it('séance fictive obligatoire : un combat sans séance est refusé (session_id NOT NULL)', () => {
    expect(() =>
      clubDb
        .prepare(
          `INSERT INTO club_bouts (id, club_id, session_id, member_a_id, status, created_at, updated_at)
           VALUES ('x', ?, NULL, ?, 'finished', 't', 't')`
        )
        .run(cid, lea)
    ).toThrow();
  });

  it('l’import n’écrit aucun événement de journal', () => {
    const count = () =>
      (clubDb.prepare('SELECT COUNT(*) AS n FROM competition_events').get() as { n: number }).n;
    const before = count();
    write();
    expect(count()).toBe(before);
  });

  it('.bpclub antérieur (sans les tables d’import) : se recharge', async () => {
    const backup = new ClubBackupRepo(makeSql(clubDb)).exportClub(cid) as unknown as {
      tables: Record<string, unknown[]>;
    };
    for (const t of [
      'club_competition_imports',
      'club_competition_results',
      'club_import_mappings',
    ]) {
      delete backup.tables?.[t];
    }
    const otherDb = migrated();
    expect(() => new ClubBackupRepo(makeSql(otherDb)).importClub(backup)).not.toThrow();
    expect(new ClubRepo(makeSql(otherDb)).getClub(cid)?.name).toBe('Club');
  });

  it('lit l’épreuve du .bpm : tireurs, poule et tableau, touches, cartons', () => {
    const { comps } = plan();
    expect(comps).toHaveLength(1);
    expect(comps[0]).toMatchObject({ id: 'e1', title: 'Tournoi de Noël', date: '2026-12-06' });
    expect(comps[0].fencers.map(f => [f.id, f.birthYear, f.finalRank])).toEqual([
      ['f1', 2008, 2],
      ['f2', 2008, 1],
      ['f3', 2008, 3],
    ]);
    expect(comps[0].matches.map(m => [m.id, m.phase])).toEqual([
      ['x1', 'pool'],
      ['x2', 'pool'],
      ['x3', 'pool'],
      ['x5', 'pool'],
      ['x4', 'tableau'],
    ]);
    const x1 = comps[0].matches.find(m => m.id === 'x1')!;
    expect(x1.touches).toEqual([
      { fencerId: 'f1', zone: 'A' },
      { fencerId: 'f1', zone: 'C' },
      { fencerId: 'f3', zone: 'B' },
    ]);
    expect(x1.cards).toEqual([{ fencerId: 'f1', type: 'yellow' }]);
  });

  it('écrit les combats retenus, avec séance fictive et palmarès', () => {
    const r = write();
    expect(r.alreadyImported).toBe(false);
    // x1 (membre / hors club), x2 (deux membres), x4 (deux membres) ; x3 forfait et x5 bye écartés
    expect(r.import).toMatchObject({ bouts: 3, members: 2, skipped: 2, fileName: 'noel.bpm' });
    const bouts = club.listBouts({ clubId: cid });
    expect(bouts).toHaveLength(3);
    const x1 = bouts.find(b => b.sourceMatchId === 'x1')!;
    expect(x1).toMatchObject({
      source: 'competition',
      competitionRef: 'e1',
      memberAId: lea,
      memberBId: null,
      opponent: { name: 'Autre Zoé', club: 'Autre club' },
      zonesA: 'AC',
      cardsA: 'J',
      winnerId: lea,
      phase: 'pool',
    });
    expect(bouts.find(b => b.sourceMatchId === 'x4')).toMatchObject({
      memberAId: lea,
      memberBId: paul,
      phase: 'tableau:4',
    });
    // Séance fictive : fermée, hors liste des séances du club
    expect(club.listSessions(cid)).toEqual([]);
    expect(imports.listResults(cid, lea)).toEqual([
      expect.objectContaining({ rank: 2, participants: 3, title: 'Tournoi de Noël', weapon: 'L' }),
    ]);
  });

  it('idempotent : même fichier = rien d’écrit ; même épreuve d’un autre fichier = doublons', () => {
    write('h1');
    const again = write('h1');
    expect(again.alreadyImported).toBe(true);
    expect(club.listBouts({ clubId: cid })).toHaveLength(3);
    const other = write('h2');
    expect(other.alreadyImported).toBe(false);
    expect(other.duplicates).toBe(3);
    expect(other.import.bouts).toBe(0);
    expect(club.listBouts({ clubId: cid })).toHaveLength(3);
  });

  it('correspondances gardées pour l’import suivant', () => {
    write();
    expect(imports.getMappings(cid)).toEqual({ 'lic:111': lea });
  });

  it('annulation : combats, séance fictive, palmarès et import retirés', () => {
    const { import: imp } = write();
    expect(imports.deleteImport(imp.id)?.id).toBe(imp.id);
    expect(club.listBouts({ clubId: cid })).toHaveLength(0);
    expect(imports.listResults(cid)).toEqual([]);
    expect(imports.listImports(cid)).toEqual([]);
    expect(
      clubDb.prepare(`SELECT COUNT(*) AS n FROM club_sessions WHERE kind = 'competition'`).get()
    ).toEqual({ n: 0 });
    expect(imports.deleteImport(imp.id)).toBeNull();
  });

  it('suppression d’un membre : ses combats de compétition, son palmarès et ses choix partent', () => {
    write();
    club.deleteMember(lea);
    expect(club.listBouts({ clubId: cid })).toHaveLength(0);
    expect(imports.listResults(cid, lea)).toEqual([]);
    expect(imports.getMappings(cid)).toEqual({});
  });

  it('listBouts : filtre de source salle / compétition', () => {
    write();
    expect(club.listBouts({ clubId: cid, source: 'competition' })).toHaveLength(3);
    expect(club.listBouts({ clubId: cid, source: 'club' })).toHaveLength(0);
    expect(club.listBouts({ clubId: cid })).toHaveLength(3);
  });

  it('pondération : coefficient borné, désactivable', () => {
    club.updateClub(cid, { competitionWeight: 1.5 });
    expect(club.getClub(cid)?.competitionWeight).toBe(1.5);
    club.updateClub(cid, { competitionWeight: 99 });
    expect(club.getClub(cid)?.competitionWeight).toBe(10);
    club.updateClub(cid, { competitionWeight: null });
    expect(club.getClub(cid)?.competitionWeight).toBeUndefined();
  });

  it('combat de compétition non modifiable par la saisie de salle', () => {
    write();
    const b = club.listBouts({ clubId: cid })[0];
    expect(() => club.finishBout(b.id, { scoreA: 1, scoreB: 0 })).toThrow('non modifiable');
  });
});
