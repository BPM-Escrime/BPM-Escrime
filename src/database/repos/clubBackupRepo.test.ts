/**
 * Mode Club : sauvegarde d'un club et rechargement sur un autre poste. SQLite réel.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { Weapon } from '../../shared/types';
import { ClubRepo } from './clubRepo';
import { ClubInventoryRepo } from './clubInventoryRepo';
import { ClubExerciseRepo } from './clubExerciseRepo';
import { ClubSimulationRepo } from './clubSimulationRepo';
import { ClubBackupRepo, CLUB_EXISTS_ERROR } from './clubBackupRepo';
import type { SqlExecutor } from './sqlExecutor';
import { ALL_MIGRATIONS } from '../migrations/migrations';
import { decodeClubBackup, encodeClubBackup } from '../../main/clubBackupFile';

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
    transaction: fn => {
      db.exec('SAVEPOINT t');
      try {
        const r = fn();
        db.exec('RELEASE t');
        return r;
      } catch (e) {
        db.exec('ROLLBACK TO t');
        db.exec('RELEASE t');
        throw e;
      }
    },
  };
}

function station() {
  const db = new DatabaseSync!(':memory:');
  for (const m of ALL_MIGRATIONS) m.up({ run: (s: string) => db.exec(s) });
  const sql = makeSql(db);
  return {
    club: new ClubRepo(sql),
    inv: new ClubInventoryRepo(sql),
    exo: new ClubExerciseRepo(sql),
    sim: new ClubSimulationRepo(sql),
    backup: new ClubBackupRepo(sql),
  };
}

describe.skipIf(!DatabaseSync)('ClubBackupRepo (sauvegarde / chargement d’un club)', () => {
  let a: ReturnType<typeof station>;
  let b: ReturnType<typeof station>;
  let cid: string;

  beforeEach(() => {
    a = station();
    b = station();
    cid = a.club.createClub({ name: 'Cercle' }).id;
    const m1 = a.club.createMember(cid, { firstName: 'Ada', lastName: 'Lovelace' });
    const m2 = a.club.createMember(cid, { firstName: 'Alan', lastName: 'Turing' });
    const k = a.club.createCoach(cid, { firstName: 'Jean', lastName: 'Maître' });
    const s = a.club.createSession(cid, { date: '2026-11-16', coachIds: [k.id] });
    a.club.setAttendance(s.id, m1.id, true);
    a.club.createBout({ sessionId: s.id, memberAId: m1.id, memberBId: m2.id });
    const cat = a.inv.createCategory(cid, 'Lames');
    a.inv.createBrand(cid, 'Allstar');
    const item = a.inv.createItem(cid, { name: 'Lame', category: cat.key, quantity: 4 });
    a.inv.lendItem({ itemId: item.id, memberId: m2.id, quantity: 1 });
    a.exo.createExercise(cid, { title: 'Footing', category: 'warmup', minutes: 10 });
    // Autre club, absent de la sauvegarde
    a.club.createMember(a.club.createClub({ name: 'Autre' }).id, {
      firstName: 'X',
      lastName: 'Y',
    });
  });

  it('recharge tout le club sur un autre poste (via le fichier .bpclub)', async () => {
    const file = await encodeClubBackup(a.backup.exportClub(cid));
    const r = b.backup.importClub(await decodeClubBackup(file));
    expect(r).toMatchObject({ clubId: cid, clubName: 'Cercle', replaced: false });
    expect(b.club.getClub(cid)?.name).toBe('Cercle');
    expect(b.club.listMembers(cid, true).map(m => m.lastName)).toEqual(['Lovelace', 'Turing']);
    const [session] = b.club.listSessions(cid);
    expect(session).toBeDefined();
    const [coach] = b.club.listCoaches(cid);
    expect(coach.lastName).toBe('Maître');
    expect(session.coachIds).toEqual([coach.id]);
    expect(b.club.listBouts({ clubId: cid, includeUnfinished: true })).toHaveLength(1);
    expect(b.inv.listCategories(cid).map(c => c.name)).toEqual(['Lames']);
    expect(b.inv.listBrands(cid).map(x => x.name)).toEqual(['Allstar']);
    const [item] = b.inv.listItems(cid);
    expect(item).toMatchObject({ name: 'Lame', quantity: 4, lentQuantity: 1 });
    expect(b.exo.listExercises(cid).map(e => e.title)).toEqual(['Footing']);
    expect(b.club.listClubs()).toHaveLength(1);
  });

  it('diplôme du maître d’armes gardé au rechargement (ADR-0103)', async () => {
    const diploma = 'data:image/png;base64,QUJD';
    a.club.updateCoach(a.club.listCoaches(cid)[0].id, { diploma });
    const file = await encodeClubBackup(a.backup.exportClub(cid));
    b.backup.importClub(await decodeClubBackup(file));
    expect(b.club.listCoaches(cid)[0].diploma).toBe(diploma);
  });

  it('salves des combats gardées au rechargement (docs/adr/0056)', async () => {
    const [bout] = a.club.listBouts({ clubId: cid, includeUnfinished: true });
    a.club.finishBout(bout.id, { scoreA: 5, scoreB: 2, salvesA: 3, salvesB: 1 });
    const file = await encodeClubBackup(a.backup.exportClub(cid));
    b.backup.importClub(await decodeClubBackup(file));
    const [copy] = b.club.listBouts({ clubId: cid, includeUnfinished: true });
    expect(copy).toMatchObject({ id: bout.id, scoreA: 5, salvesA: 3, salvesB: 1 });
  });

  it('cartons des combats gardés au rechargement (docs/adr/0094)', async () => {
    const [bout] = a.club.listBouts({ clubId: cid, includeUnfinished: true });
    a.club.finishBout(bout.id, { scoreA: 5, scoreB: 2, cardsA: ['yellow', 'p-red'], cardsB: [] });
    const file = await encodeClubBackup(a.backup.exportClub(cid));
    b.backup.importClub(await decodeClubBackup(file));
    const [copy] = b.club.listBouts({ clubId: cid, includeUnfinished: true });
    expect(copy).toMatchObject({ id: bout.id, cardsA: 'JP', cardsB: '' });
  });

  it('séance multi-armes : aller-retour .bpclub sans perte (docs/adr/0086)', async () => {
    const m = a.club.listMembers(cid, true);
    const multi = a.club.createSession(cid, {
      date: '2026-11-17',
      weapons: [Weapon.FOIL, Weapon.EPEE],
    });
    a.club.createBout({
      sessionId: multi.id,
      memberAId: m[0].id,
      memberBId: m[1].id,
      weapon: Weapon.EPEE,
    });
    const file = await encodeClubBackup(a.backup.exportClub(cid));
    b.backup.importClub(await decodeClubBackup(file));
    const copy = b.club.listSessions(cid).find(x => x.id === multi.id)!;
    expect(copy.weapons).toEqual([Weapon.FOIL, Weapon.EPEE]);
    expect(copy.weapon).toBe(Weapon.FOIL);
    const bouts = b.club.listBouts({ clubId: cid, includeUnfinished: true });
    expect(bouts.some(x => x.sessionId === multi.id && x.weapon === Weapon.EPEE)).toBe(true);
  });

  it('sauvegarde antérieure sans colonne weapons : liste reconstruite de weapon (docs/adr/0086)', () => {
    const data = a.backup.exportClub(cid);
    data.tables.club_sessions = (data.tables.club_sessions ?? []).map(r => {
      const { weapons: _drop, ...rest } = r as Record<string, unknown>;
      return { ...rest, weapon: Weapon.SABRE } as never;
    });
    b.backup.importClub(data);
    expect(b.club.listSessions(cid)[0]).toMatchObject({
      weapon: Weapon.SABRE,
      weapons: [Weapon.SABRE],
    });
  });

  it('club simulé : séance écrite avec weapon et weapons [weapon] (docs/adr/0086)', () => {
    const m = a.club.listMembers(cid, true).map(x => x.id);
    a.sim.insertSessions(
      { id: cid, weapon: Weapon.SABRE, stripCount: 2 },
      m,
      [
        {
          date: '2026-10-01',
          startTime: '18:00',
          attendees: [0, 1],
          arrivalMinutes: [0, 5],
          endMinute: 90,
          bouts: [],
          memberFeedback: [],
        },
      ],
      '2026-12-16T00:00:00.000Z'
    );
    const sim = a.club.listSessions(cid).find(x => x.date === '2026-10-01')!;
    expect(sim).toMatchObject({ weapon: Weapon.SABRE, weapons: [Weapon.SABRE] });
  });

  it('séance archivée : statut conservé par le fichier .bpclub (docs/adr/0057)', async () => {
    const [s] = a.club.listSessions(cid);
    a.club.closeSession(s.id);
    expect(a.club.archiveSession(s.id)?.status).toBe('archived');
    const file = await encodeClubBackup(a.backup.exportClub(cid));
    b.backup.importClub(await decodeClubBackup(file));
    expect(b.club.listSessions(cid)[0]).toMatchObject({ id: s.id, status: 'archived' });
    expect(b.club.unarchiveSession(s.id)?.status).toBe('closed');
  });

  it('club déjà présent : refus sans remplacement, remplacement sans doublon', () => {
    const data = a.backup.exportClub(cid);
    b.backup.importClub(data);
    expect(() => b.backup.importClub(data)).toThrow(CLUB_EXISTS_ERROR);
    b.club.createMember(cid, { firstName: 'Local', lastName: 'Seulement' });
    const r = b.backup.importClub(data, true);
    expect(r.replaced).toBe(true);
    expect(b.club.listMembers(cid, true)).toHaveLength(2);
    expect(b.club.listCoaches(cid, true)).toHaveLength(1);
    expect(b.club.listSessions(cid)[0].coachIds).toHaveLength(1);
    expect(b.inv.listItems(cid)).toHaveLength(1);
    expect(b.exo.listExercises(cid)).toHaveLength(1);
  });

  it('exercices : seuls ceux du club sont exportés (docs/adr/0085)', () => {
    const other = a.club.listClubs().find(c => c.id !== cid)!.id;
    a.exo.createExercise(other, { title: 'Exercice de l’autre club' });
    const rows = a.backup.exportClub(cid).tables.club_exercises ?? [];
    expect(rows.map(r => r.title)).toEqual(['Footing']);
    expect(rows.every(r => r.club_id === cid)).toBe(true);
  });

  it('ancienne sauvegarde (exercices sans club_id) : rattachés au club, identifiant pris = copie', () => {
    // Poste B : un autre club détient déjà l'identifiant d'origine (migration 62)
    const owner = b.club.createClub({ name: 'Premier' }).id;
    const taken = b.exo.createExercise(owner, { title: 'Footing' });
    const data = a.backup.exportClub(cid);
    const original = data.tables.club_exercises![0];
    data.tables.club_exercises = [
      { ...original, id: taken.id, club_id: undefined } as never,
      { ...original, id: 'libre', title: 'Autre', club_id: undefined } as never,
    ];
    b.backup.importClub(data);
    expect(b.exo.listExercises(owner).map(e => e.id)).toEqual([taken.id]);
    const restored = b.exo.listExercises(cid);
    expect(restored.map(e => e.title).sort()).toEqual(['Autre', 'Footing']);
    expect(restored.every(e => e.clubId === cid)).toBe(true);
    expect(restored.find(e => e.title === 'Footing')!.id).not.toBe(taken.id);
  });

  it('refuse un fichier qui n’est pas une sauvegarde de club', async () => {
    expect(() => b.backup.importClub({ format: 'autre' })).toThrow(/sauvegarde de club/);
    expect(() => b.backup.importClub({ ...a.backup.exportClub(cid), version: 999 })).toThrow(
      /plus récente/
    );
    await expect(decodeClubBackup(Buffer.from('pas un zip'))).rejects.toThrow(/sauvegarde/);
  });
});
