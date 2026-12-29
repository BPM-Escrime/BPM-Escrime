/**
 * Mode Club (#1872) : membres, séances, pointage, combats. SQLite réel (node:sqlite en mémoire).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { ClubRepo } from './clubRepo';
import { ClubExerciseRepo } from './clubExerciseRepo';
import type { SqlExecutor } from './sqlExecutor';
import { ALL_MIGRATIONS } from '../migrations/migrations';
import { Weapon } from '../../shared/types';
import { localIsoDate } from '../../shared/utils/clubInventory';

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

describe.skipIf(!DatabaseSync)('ClubRepo (#1872)', () => {
  let repo: ClubRepo;
  let exo: ClubExerciseRepo;
  let cid: string;
  let rawDb: SqliteDb;

  beforeEach(() => {
    const db = new DatabaseSync!(':memory:');
    rawDb = db;
    for (const m of ALL_MIGRATIONS) m.up({ run: (s: string) => db.exec(s) });
    repo = new ClubRepo(makeSql(db));
    exo = new ClubExerciseRepo(makeSql(db));
    cid = repo.createClub({ name: 'Club' }).id;
  });

  const member = (lastName: string, extra = {}) =>
    repo.createMember(cid, { firstName: 'X', lastName, ...extra });

  describe('membres', () => {
    it('crée, normalise et liste par nom', () => {
      const m = repo.createMember(cid, {
        firstName: '  <b>Léa</b> ',
        lastName: 'Zola',
        weapons: [Weapon.EPEE, 'Z' as Weapon, Weapon.EPEE],
        laterality: 'L',
        birthYear: 2010,
      });
      expect(m).toMatchObject({
        firstName: 'bLéa/b',
        weapons: [Weapon.EPEE],
        laterality: 'L',
        birthYear: 2010,
        active: true,
      });
      member('Abel');
      expect(repo.listMembers(cid).map(x => x.lastName)).toEqual(['Abel', 'Zola']);
    });

    it('import en lot : création, complément, doublons', () => {
      const a = member('Abel', { license: '1' });
      const r = repo.importMembers(cid, [
        { firstName: 'X', lastName: 'Abel', license: '1' },
        { firstName: 'Y', lastName: 'Zola', gender: 'F', birthYear: 2012 },
        { firstName: 'Y', lastName: 'ZOLA' },
        { firstName: ' ', lastName: ' ' },
      ]);
      expect(r).toEqual({ created: 1, updated: 0, skipped: 3 });
      const zola = repo.listMembers(cid).find(m => m.lastName === 'Zola')!;
      expect(zola).toMatchObject({ gender: 'F', birthYear: 2012 });
      expect(zola.cardCode).toMatch(/^[0-9A-F]{10}$/);
      expect(
        repo.importMembers(cid, [{ firstName: 'X', lastName: 'ABEL', birthYear: 2000 }])
      ).toEqual({
        created: 0,
        updated: 1,
        skipped: 0,
      });
      expect(repo.getMember(a.id)!.birthYear).toBe(2000);
    });

    it('surnom : enregistré, effacé par une chaîne vide (ADR-0034)', () => {
      const a = member('A', { nickname: '  Zorro ' });
      expect(a.nickname).toBe('Zorro');
      expect(repo.updateMember(a.id, { lastName: 'ABEL' })!.nickname).toBe('Zorro');
      expect(repo.updateMember(a.id, { nickname: '' })!.nickname).toBeUndefined();
    });

    it('photo : validée, effaçable, import par licence', () => {
      const png = 'data:image/png;base64,iVBORw0KGgo=';
      const a = member('A', { license: '42' });
      expect(repo.updateMember(a.id, { photo: png })!.photo).toBe(png);
      expect(() =>
        repo.updateMember(a.id, { photo: 'data:image/svg+xml;base64,PHN2Zz4=' })
      ).toThrow();
      expect(repo.updateMember(a.id, { photo: null })!.photo).toBeUndefined();
      expect(
        repo.setPhotosByLicense(cid, [
          { license: '42', photo: png },
          { license: '99', photo: png },
          { license: '42', photo: 'javascript:x' },
        ])
      ).toEqual({ matched: 1, total: 3 });
      expect(repo.getMember(a.id)!.photo).toBe(png);
    });

    it('nom requis', () => {
      expect(() => repo.createMember(cid, { firstName: ' ', lastName: '' })).toThrow();
    });

    it('archive : masqué par défaut, visible avec includeInactive', () => {
      const m = member('Abel');
      repo.updateMember(m.id, { active: false, laterality: 'X' as never });
      expect(repo.listMembers(cid)).toHaveLength(0);
      expect(repo.listMembers(cid, true)[0]).toMatchObject({
        active: false,
        laterality: undefined,
      });
    });

    it('suppression RGPD : combats et présences effacés', () => {
      const a = member('A');
      const b = member('B');
      const s = repo.createSession(cid, { date: '2026-11-16' });
      repo.setAttendance(s.id, a.id, true);
      const bt = repo.createBout({ sessionId: s.id, memberAId: a.id, memberBId: b.id });
      repo.finishBout(bt.id, { scoreA: 5, scoreB: 1 });
      repo.deleteMember(a.id);
      expect(repo.getMember(a.id)).toBeNull();
      expect(repo.listBouts()).toHaveLength(0);
      expect(repo.getSession(s.id)!.attendeeIds).toEqual([]);
    });
  });

  describe('cartes et identité du club', () => {
    it('code carte unique à la création, retrouvé par code (actifs)', () => {
      const a = member('A');
      const b = member('B');
      expect(a.cardCode).toMatch(/^[0-9A-F]{10}$/);
      expect(a.cardCode).not.toBe(b.cardCode);
      expect(repo.findMemberByCardCode(a.cardCode.toLowerCase())!.id).toBe(a.id);
      expect(repo.findMemberByCardCode('nope')).toBeNull();
      repo.updateMember(a.id, { active: false });
      expect(repo.findMemberByCardCode(a.cardCode)).toBeNull();
    });

    it('régénération : ancienne carte invalide', () => {
      const a = member('A');
      const b = repo.regenerateCardCode(a.id)!;
      expect(b.cardCode).not.toBe(a.cardCode);
      expect(repo.findMemberByCardCode(a.cardCode)).toBeNull();
      expect(repo.findMemberByCardCode(b.cardCode)!.id).toBe(a.id);
    });

    it('code non modifiable via updateMember', () => {
      const a = member('A');
      repo.updateMember(a.id, { cardCode: 'AAAAAAAAAA' } as never);
      expect(repo.getMember(a.id)!.cardCode).toBe(a.cardCode);
    });

    it('nom + logo + pistes du club, logo validé, null efface', () => {
      expect(repo.getClub(cid)).toMatchObject({ name: 'Club', logo: undefined, stripCount: 1 });
      expect(repo.updateClub(cid, { stripCount: 250 })!.stripCount).toBe(99);
      expect(repo.updateClub(cid, { stripCount: 4 })!.stripCount).toBe(4);
      const png = 'data:image/png;base64,iVBORw0KGgo=';
      expect(repo.updateClub(cid, { name: ' <Cercle> ', logo: png })).toMatchObject({
        name: 'Cercle',
        logo: png,
        stripCount: 4,
      });
      expect(() => repo.updateClub(cid, { logo: 'javascript:alert(1)' })).toThrow();
      expect(() => repo.updateClub(cid, { logo: 'data:text/html;base64,PGI+' })).toThrow();
      expect(() => repo.updateClub(cid, { name: '  ' })).toThrow();
      expect(repo.updateClub(cid, { logo: null })!.logo).toBeUndefined();
    });

    it('migration 26 : codes générés pour les membres existants', () => {
      const db = new DatabaseSync!(':memory:');
      for (const m of ALL_MIGRATIONS.filter(x => x.version < 26))
        m.up({ run: (s: string) => db.exec(s) });
      db.exec(
        `INSERT INTO club_members (id, first_name, last_name, created_at, updated_at) VALUES ('x', 'A', 'B', '', ''), ('y', 'C', 'D', '', '')`
      );
      for (const m of ALL_MIGRATIONS.filter(x => x.version >= 26))
        m.up({ run: (s: string) => db.exec(s) });
      const r = new ClubRepo(makeSql(db));
      const codes = r.listMembers('club-default').map(m => m.cardCode);
      expect(codes.every(c => /^[0-9A-F]{10}$/.test(c))).toBe(true);
      expect(new Set(codes).size).toBe(2);
    });
  });

  describe('préparation et bilan des séances', () => {
    it('heure de début optionnelle : HH:MM valide, sinon absente ; effacée sur null', () => {
      const s = repo.createSession(cid, { date: '2026-11-20', planned: true, startTime: '20:30' });
      expect(s.startTime).toBe('20:30');
      expect(
        repo.createSession(cid, { date: '2026-11-21', planned: true }).startTime
      ).toBeUndefined();
      expect(
        repo.createSession(cid, { date: '2026-11-22', planned: true, startTime: '25:00' }).startTime
      ).toBeUndefined();
      expect(repo.updateSession(s.id, { startTime: null })?.startTime).toBeUndefined();
      expect(repo.updateSession(s.id, { startTime: '08:05' })?.startTime).toBe('08:05');
    });

    it('séance préparée : plan, objectifs, démarrage, une seule ouverte', () => {
      const s = repo.createSession(cid, {
        date: '2026-11-20',
        label: 'Parades',
        planned: true,
        objectives: 'Parade de quarte',
        plan: [
          { id: 'e1', title: 'Échauffement', minutes: 15 },
          { id: 'e2', title: 'Assauts', minutes: 30, details: 'Touches à 5' },
        ],
      });
      expect(s).toMatchObject({ status: 'planned', objectives: 'Parade de quarte' });
      expect(s.plan.map(p => p.title)).toEqual(['Échauffement', 'Assauts']);
      // Pas de combat sur une séance seulement préparée
      const [a, b] = [member('A'), member('B')];
      expect(() =>
        repo.createBout({ sessionId: s.id, memberAId: a.id, memberBId: b.id })
      ).toThrow();
      // Plusieurs séances ouvertes en même temps
      const other = repo.createSession(cid, { date: '2026-11-16' });
      expect(repo.startSession(s.id)!.status).toBe('open');
      expect(repo.getSession(other.id)!.status).toBe('open');
      const done = repo.updateSession(s.id, {
        plan: s.plan.map(p => ({ ...p, done: p.id === 'e1' })),
        notes: 'Bonne énergie',
      })!;
      expect(done.plan.find(p => p.id === 'e1')!.done).toBe(true);
      expect(done.notes).toBe('Bonne énergie');
    });

    it('bilan de séance et remarques par tireur', () => {
      const [a, b] = [member('A'), member('B')];
      const s = repo.createSession(cid, { date: '2026-11-16', label: 'Soir' });
      repo.setAttendance(s.id, a.id, true);
      expect(
        repo.updateSession(s.id, { feedback: { rating: 4, wentWell: 'Rythme', toImprove: '' } })!
          .feedback
      ).toEqual({ rating: 4, wentWell: 'Rythme' });
      repo.setMemberFeedback(s.id, a.id, 'Bonne parade');
      expect(() => repo.setMemberFeedback(s.id, b.id, 'Absent')).toThrow();
      expect(repo.getSession(s.id)!.memberFeedback).toEqual({ [a.id]: 'Bonne parade' });
      expect(repo.getMemberFeedback(a.id)).toEqual([
        { sessionId: s.id, date: '2026-11-16', label: 'Soir', text: 'Bonne parade' },
      ]);
      repo.setMemberFeedback(s.id, a.id, '  ');
      expect(repo.getMemberFeedback(a.id)).toEqual([]);
      expect(repo.updateSession(s.id, { feedback: null })!.feedback).toBeUndefined();
    });
  });

  describe("maîtres d'armes", () => {
    it('diplôme : écrit, relu, retiré par une chaîne vide (ADR-0103)', () => {
      const diploma = 'data:application/pdf;base64,QUJD';
      const c = repo.createCoach(cid, { firstName: 'A', lastName: 'B', diploma });
      expect(repo.listCoaches(cid)[0].diploma).toBe(diploma);
      expect(repo.updateCoach(c.id, { phone: '1' })!.diploma).toBe(diploma);
      expect(repo.updateCoach(c.id, { diploma: '' })!.diploma).toBeUndefined();
    });

    it('CRUD, archivage, encadrement des séances', () => {
      expect(() => repo.createCoach(cid, { firstName: ' ', lastName: '' })).toThrow();
      const a = repo.createCoach(cid, {
        firstName: 'Jean',
        lastName: 'Martin',
        title: "Maître d'armes",
        weapons: [Weapon.EPEE],
      });
      const b = repo.createCoach(cid, { firstName: 'Anne', lastName: 'Blanc' });
      expect(a).toMatchObject({ title: "Maître d'armes", weapons: [Weapon.EPEE], active: true });
      expect(repo.listCoaches(cid).map(c => c.lastName)).toEqual(['Blanc', 'Martin']);
      expect(repo.updateCoach(a.id, { phone: '0601020304' })!.phone).toBe('0601020304');
      expect(() => repo.updateCoach(a.id, { firstName: '', lastName: '' })).toThrow();

      // Maître d'armes d'un autre club ignoré
      const other = repo.createClub({ name: 'Autre' });
      const x = repo.createCoach(other.id, { firstName: 'X', lastName: 'Y' });
      const s = repo.createSession(cid, {
        date: '2026-11-20',
        planned: true,
        coachIds: [a.id, x.id, a.id],
      });
      expect(s.coachIds).toEqual([a.id]);
      expect(repo.updateSession(s.id, { coachIds: [a.id, b.id] })!.coachIds).toEqual([b.id, a.id]);
      expect(repo.updateSession(s.id, { label: 'Soir' })!.coachIds).toHaveLength(2);

      // Archivé : hors liste par défaut, reste sur la séance
      repo.updateCoach(b.id, { active: false });
      expect(repo.listCoaches(cid).map(c => c.id)).toEqual([a.id]);
      expect(repo.listCoaches(cid, true)).toHaveLength(2);
      expect(repo.getSession(s.id)!.coachIds).toContain(b.id);

      // Série : encadrement copié sur chaque séance
      const series = repo.createSeries(
        cid,
        { date: '2026-12-01', coachIds: [a.id] },
        { everyDays: 7, count: 3 }
      );
      expect(series.every(x2 => x2.coachIds.join() === a.id)).toBe(true);

      repo.deleteCoach(a.id);
      expect(repo.getSession(s.id)!.coachIds).toEqual([b.id]);
      repo.deleteClub(cid);
      expect(repo.listCoaches(cid, true)).toEqual([]);
    });
  });

  describe('bibliothèque d’exercices', () => {
    it('CRUD, tri par famille, import sans doublon', () => {
      const png = 'data:image/png;base64,iVBORw0KGgo=';
      const a = exo.createExercise(cid, {
        title: 'Footing',
        category: 'warmup',
        minutes: 10,
        images: [png],
      });
      expect(a).toMatchObject({ title: 'Footing', category: 'warmup', images: [png] });
      exo.createExercise(cid, { title: 'Fentes', category: 'physical', minutes: 5 });
      expect(exo.listExercises(cid).map(e => e.title)).toEqual(['Fentes', 'Footing']);
      expect(exo.updateExercise(a.id, { minutes: 12, images: [] })).toMatchObject({
        minutes: 12,
        images: [],
      });
      expect(() => exo.createExercise(cid, { title: ' ' })).toThrow();
      expect(
        exo.importExercises(cid, [
          { title: 'footing', category: 'warmup' },
          { title: 'Footing', category: 'cooldown' },
          { title: '' },
        ])
      ).toEqual({ created: 1, skipped: 2 });
      exo.deleteExercise(a.id);
      expect(exo.getExercise(a.id)).toBeNull();
    });

    it('propre au club : un autre club ne la voit pas, import et doublons par club (ADR-0085)', () => {
      const other = repo.createClub({ name: 'Autre' }).id;
      exo.createExercise(cid, { title: 'Footing', category: 'warmup' });
      expect(exo.listExercises(other)).toEqual([]);
      expect(exo.importExercises(other, [{ title: 'Footing', category: 'warmup' }])).toEqual({
        created: 1,
        skipped: 0,
      });
      expect(exo.listExercises(cid)).toHaveLength(1);
      expect(exo.listExercises(other)[0].clubId).toBe(other);
      expect(() => exo.createExercise('inconnu', { title: 'X' })).toThrow('Club inconnu');
      expect(() => exo.importExercises('inconnu', [{ title: 'X' }])).toThrow('Club inconnu');
    });

    it('supprimer le club supprime ses exercices seulement', () => {
      const other = repo.createClub({ name: 'Autre' }).id;
      const mine = exo.createExercise(cid, { title: 'Footing' });
      const theirs = exo.createExercise(other, { title: 'Fentes' });
      repo.deleteClub(cid);
      expect(exo.getExercise(mine.id)).toBeNull();
      expect(exo.getExercise(theirs.id)?.clubId).toBe(other);
    });

    it('plan de séance : images et famille conservées', () => {
      const png = 'data:image/png;base64,iVBORw0KGgo=';
      const s = repo.createSession(cid, {
        date: '2026-11-20',
        planned: true,
        plan: [
          { id: 'e1', title: 'Schéma', minutes: 5, category: 'tactics', images: [png, 'bad'] },
        ],
      });
      expect(s.plan[0]).toMatchObject({ category: 'tactics', images: [png] });
    });
  });

  describe('plusieurs clubs', () => {
    it('membres, séances et combats cloisonnés par club ; résumé pour l’accueil', () => {
      const other = repo.createClub({ name: 'Autre salle', stripCount: 3 }).id;
      const a = member('A');
      const b = member('B');
      const z = repo.createMember(other, { firstName: 'Z', lastName: 'Zed' });
      expect(repo.listMembers(cid).map(m => m.lastName)).toEqual(['A', 'B']);
      expect(repo.listMembers(other).map(m => m.lastName)).toEqual(['Zed']);
      const s = repo.createSession(other, { date: '2026-11-16' });
      expect(s).toMatchObject({ clubId: other, stripCount: 3 });
      expect(repo.listSessions(cid)).toHaveLength(0);
      // Membre d'un autre club : refusé en pointage, en combat et au scan
      expect(() => repo.setAttendance(s.id, a.id, true)).toThrow();
      expect(() =>
        repo.createBout({ sessionId: s.id, memberAId: a.id, memberBId: z.id })
      ).toThrow();
      expect(repo.findMemberByCardCode(a.cardCode, other)).toBeNull();
      expect(repo.findMemberByCardCode(a.cardCode, cid)!.id).toBe(a.id);
      const s2 = repo.createSession(cid, { date: '2026-11-16' });
      repo.finishBout(repo.createBout({ sessionId: s2.id, memberAId: a.id, memberBId: b.id }).id, {
        scoreA: 5,
        scoreB: 1,
      });
      expect(repo.listBouts({ clubId: cid })).toHaveLength(1);
      expect(repo.listBouts({ clubId: other })).toHaveLength(0);
      expect(repo.listClubs()).toEqual([
        expect.objectContaining({
          id: other,
          name: 'Autre salle',
          membersCount: 1,
          openSessionDate: '2026-11-16',
        }),
        expect.objectContaining({ id: cid, name: 'Club', membersCount: 2 }),
      ]);
    });

    it('suppression d’un club : toutes ses données, pas celles des autres', () => {
      const other = repo.createClub({ name: 'Autre' }).id;
      const z = repo.createMember(other, { firstName: 'Z', lastName: 'Zed' });
      const a = member('A');
      const b = member('B');
      const s = repo.createSession(cid, { date: '2026-11-16' });
      repo.setAttendance(s.id, a.id, true);
      repo.createBout({ sessionId: s.id, memberAId: a.id, memberBId: b.id });
      repo.deleteClub(cid);
      expect(repo.getClub(cid)).toBeNull();
      expect(repo.getMember(a.id)).toBeNull();
      expect(repo.getSession(s.id)).toBeNull();
      expect(repo.listBouts({ includeUnfinished: true })).toHaveLength(0);
      expect(repo.getMember(z.id)).not.toBeNull();
    });

    it('arme du club : par défaut des nouvelles séances, remplaçable', () => {
      expect(repo.updateClub(cid, { weapon: Weapon.SABRE })!.weapon).toBe(Weapon.SABRE);
      expect(repo.createSession(cid, { date: '2026-11-16' }).weapon).toBe(Weapon.SABRE);
      expect(repo.createSession(cid, { date: '2026-11-17', weapon: Weapon.FOIL }).weapon).toBe(
        Weapon.FOIL
      );
      expect(repo.updateClub(cid, { weapon: null })!.weapon).toBeUndefined();
    });

    it('création : nom requis, club inconnu refusé', () => {
      expect(() => repo.createClub({ name: ' ' })).toThrow();
      expect(() => repo.createMember('nope', { firstName: 'A', lastName: 'B' })).toThrow();
      expect(() => repo.createSession('nope', { date: '2026-11-16' })).toThrow();
    });

    it('migration 28 : le club unique devient « club-default »', () => {
      const db = new DatabaseSync!(':memory:');
      for (const m of ALL_MIGRATIONS.filter(x => x.version < 28))
        m.up({ run: (q: string) => db.exec(q) });
      db.exec(
        `INSERT INTO club_settings (key, value) VALUES ('name', 'Cercle'), ('strip_count', '4');
         INSERT INTO club_members (id, first_name, last_name, card_code, created_at, updated_at)
           VALUES ('m1', 'A', 'B', 'A1B2C3D4E5', '', '');`
      );
      for (const m of ALL_MIGRATIONS.filter(x => x.version >= 28))
        m.up({ run: (q: string) => db.exec(q) });
      const r = new ClubRepo(makeSql(db));
      expect(r.listClubs()).toEqual([
        expect.objectContaining({
          id: 'club-default',
          name: 'Cercle',
          stripCount: 4,
          membersCount: 1,
        }),
      ]);
      expect(r.listMembers('club-default')[0].id).toBe('m1');
    });

    it('migration 28 sans données : aucun club créé', () => {
      expect(repo.listClubs().map(c => c.id)).toEqual([cid]);
    });
  });

  describe('anniversaires proches (#2681)', () => {
    it('listClubs : prénoms des membres actifs à ± 3 jours, pas les archivés ni sans date', () => {
      const today = localIsoDate();
      const near = `${today.slice(0, 4)}-${today.slice(5)}`;
      // À six mois d'aujourd'hui : une date fixe finit par tomber dans la fenêtre (1er janvier fin décembre)
      const farMonth = ((Number(today.slice(5, 7)) + 5) % 12) + 1;
      const far = `1990-${String(farMonth).padStart(2, '0')}-15`;
      member('Proche', { firstName: 'Paul', birthDate: near });
      member('Lointain', { firstName: 'Léa', birthDate: far });
      member('SansDate', { firstName: 'Max', birthYear: 1990 });
      const archived = member('Archive', { firstName: 'Ana', birthDate: near });
      repo.updateMember(archived.id, { active: false });
      expect(repo.listClubs().find(c => c.id === cid)?.birthdaysSoon).toEqual(['Paul Proche']);
    });
  });

  describe('séances', () => {
    it('crée avec pistes bornées, date validée', () => {
      const s = repo.createSession(cid, {
        date: '2026-11-16',
        stripCount: 500,
        weapon: Weapon.FOIL,
      });
      expect(s).toMatchObject({ stripCount: 99, status: 'open', weapon: Weapon.FOIL });
      expect(() => repo.createSession(cid, { date: '16/11/2026' })).toThrow();
    });

    it('liste filtrée par plage, plus récente d’abord', () => {
      repo.createSession(cid, { date: '2026-09-10' });
      repo.createSession(cid, { date: '2026-11-16' });
      repo.createSession(cid, { date: '2027-01-05' });
      expect(
        repo.listSessions(cid, { from: '2026-10-01', to: '2027-12-31' }).map(s => s.date)
      ).toEqual(['2027-01-05', '2026-11-16']);
    });

    it('pointage idempotent, dépointage', () => {
      const a = member('A');
      const s = repo.createSession(cid, { date: '2026-11-16' });
      repo.setAttendance(s.id, a.id, true);
      expect(repo.setAttendance(s.id, a.id, true)).toEqual([a.id]);
      expect(repo.setAttendance(s.id, a.id, false)).toEqual([]);
      expect(() => repo.setAttendance(s.id, 'ghost', true)).toThrow();
    });

    it('changer la date répercute sur les combats', () => {
      const [a, b] = [member('A'), member('B')];
      const s = repo.createSession(cid, { date: '2026-11-16' });
      repo.createBout({ sessionId: s.id, memberAId: a.id, memberBId: b.id });
      repo.updateSession(s.id, { date: '2026-11-17' });
      expect(repo.listBouts({ includeUnfinished: true })[0].date).toBe('2026-11-17');
    });

    it('fermeture : combats en cours annulés, création refusée', () => {
      const [a, b] = [member('A'), member('B')];
      const s = repo.createSession(cid, { date: '2026-11-16' });
      const bt = repo.createBout({ sessionId: s.id, memberAId: a.id, memberBId: b.id });
      expect(repo.closeSession(s.id)).toMatchObject({ status: 'closed' });
      expect(repo.getBout(bt.id)!.status).toBe('cancelled');
      expect(() => repo.createBout({ sessionId: s.id, memberAId: a.id, memberBId: b.id })).toThrow(
        'Séance fermée'
      );
      expect(repo.reopenSession(s.id)).toMatchObject({ status: 'open', closedAt: undefined });
    });

    it('réouverture possible alors qu’une autre séance est ouverte', () => {
      const old = repo.createSession(cid, { date: '2026-11-10' });
      repo.closeSession(old.id);
      const cur = repo.createSession(cid, { date: '2026-11-16' });
      expect(repo.reopenSession(old.id)!.status).toBe('open');
      expect(repo.getSession(cur.id)!.status).toBe('open');
      expect(repo.listClubs().find(c => c.id === cid)).toMatchObject({
        openSessionDate: '2026-11-16',
        openSessionCount: 2,
      });
    });

    it('suppression : combats et présences effacés', () => {
      const [a, b] = [member('A'), member('B')];
      const s = repo.createSession(cid, { date: '2026-11-16' });
      repo.setAttendance(s.id, a.id, true);
      repo.createBout({ sessionId: s.id, memberAId: a.id, memberBId: b.id });
      repo.deleteSession(s.id);
      expect(repo.getSession(s.id)).toBeNull();
      expect(repo.listBouts({ includeUnfinished: true })).toHaveLength(0);
    });
  });

  describe('combats', () => {
    let a: string;
    let b: string;
    let sid: string;
    beforeEach(() => {
      a = member('A').id;
      b = member('B').id;
      sid = repo.createSession(cid, { date: '2026-11-16', stripCount: 3, weapon: Weapon.SABRE }).id;
    });

    it('contrôles à la création', () => {
      expect(() => repo.createBout({ sessionId: sid, memberAId: a, memberBId: a })).toThrow();
      expect(() => repo.createBout({ sessionId: sid, memberAId: a, memberBId: 'x' })).toThrow();
      expect(() => repo.createBout({ sessionId: 'x', memberAId: a, memberBId: b })).toThrow();
      const bt = repo.createBout({ sessionId: sid, memberAId: a, memberBId: b, strip: 9 });
      expect(bt).toMatchObject({
        strip: 3,
        maxScore: 5,
        status: 'pending',
        weapon: Weapon.SABRE,
        date: '2026-11-16',
        entryMode: 'master',
      });
    });

    it('cycle : départ, score en cours, fin', () => {
      const bt = repo.createBout({ sessionId: sid, memberAId: a, memberBId: b, entryMode: 'self' });
      expect(repo.startBout(bt.id)!.status).toBe('in_progress');
      expect(repo.updateBoutScore(bt.id, 3, -2)).toMatchObject({ scoreA: 3, scoreB: 0 });
      const done = repo.finishBout(bt.id, { scoreA: 5, scoreB: 4, duration: 120 })!;
      expect(done).toMatchObject({
        status: 'finished',
        winnerId: a,
        entryMode: 'self',
        duration: 120,
      });
      expect(done.finishedAt).toBeDefined();
      // Score figé une fois terminé
      expect(repo.updateBoutScore(bt.id, 0, 0)).toMatchObject({ scoreA: 5 });
    });

    it('zones de touche (docs/adr/0031) : lettres A/B/C gardées, conservées sans nouvelles zones', () => {
      const bt = repo.createBout({ sessionId: sid, memberAId: a, memberBId: b });
      expect(repo.finishBout(bt.id, { scoreA: 4, scoreB: 0 })!.zonesA).toBeUndefined();
      const done = repo.finishBout(bt.id, {
        scoreA: 9,
        scoreB: 3,
        zonesA: ['A', 'C', 'x', 'B'],
        zonesB: ['B'],
      })!;
      expect(done).toMatchObject({ zonesA: 'ACB', zonesB: 'B' });
      expect(repo.finishBout(bt.id, { scoreA: 9, scoreB: 2 })).toMatchObject({
        zonesA: 'ACB',
        zonesB: 'B',
      });
      expect(
        repo.finishBout(bt.id, { scoreA: 0, scoreB: 0, zonesA: [], zonesB: [] })
      ).toMatchObject({ zonesA: '', zonesB: '' });
    });

    it('zones du corps (docs/adr/0055) : lettres B A M J C P T R gardées, indépendantes du score', () => {
      const bt = repo.createBout({ sessionId: sid, memberAId: a, memberBId: b });
      expect(repo.finishBout(bt.id, { scoreA: 2, scoreB: 1 })!.corpsA).toBeUndefined();
      const done = repo.finishBout(bt.id, {
        scoreA: 2,
        scoreB: 1,
        corpsA: ['B', 'J', 'x', 'T'],
        corpsB: ['M'],
      })!;
      expect(done).toMatchObject({ corpsA: 'BJT', corpsB: 'M', scoreA: 2, scoreB: 1 });
      // Saisie sans zones : celles déjà enregistrées
      expect(repo.finishBout(bt.id, { scoreA: 3, scoreB: 1 })).toMatchObject({
        corpsA: 'BJT',
        corpsB: 'M',
      });
      // Zones de cible (Sabre Laser, A/B/C) n'écrivent pas les zones du corps
      expect(repo.finishBout(bt.id, { scoreA: 3, scoreB: 1, zonesA: ['A'] })).toMatchObject({
        zonesA: 'A',
        corpsA: 'BJT',
      });
    });

    it('salves (docs/adr/0056) : comptes gardés, saisie sans salves conservée, score inchangé', () => {
      const bt = repo.createBout({ sessionId: sid, memberAId: a, memberBId: b });
      expect(repo.finishBout(bt.id, { scoreA: 2, scoreB: 1 })!.salvesA).toBeUndefined();
      expect(
        repo.finishBout(bt.id, { scoreA: 2, scoreB: 1, salvesA: 4, salvesB: 0 })
      ).toMatchObject({ salvesA: 4, salvesB: 0, scoreA: 2, scoreB: 1 });
      // Saisie sans salves : celles déjà enregistrées
      expect(repo.finishBout(bt.id, { scoreA: 3, scoreB: 1 })).toMatchObject({
        salvesA: 4,
        salvesB: 0,
      });
      // Valeur hors bornes écartée : ancienne valeur gardée
      expect(
        repo.finishBout(bt.id, { scoreA: 3, scoreB: 1, salvesA: -2, salvesB: 1000 })
      ).toMatchObject({ salvesA: 4, salvesB: 0 });
      // Vainqueur fixé par le score seul : B a plus de salves et perd quand même
      expect(
        repo.finishBout(bt.id, { scoreA: 3, scoreB: 1, salvesA: 0, salvesB: 12 })
      ).toMatchObject({ winnerId: a, salvesB: 12 });
    });

    it('cartons (docs/adr/0094) : lettres gardées, vide = aucun, saisie sans cartons conservée', () => {
      const bt = repo.createBout({ sessionId: sid, memberAId: a, memberBId: b });
      expect(repo.finishBout(bt.id, { scoreA: 2, scoreB: 1 })!.cardsA).toBeUndefined();
      expect(
        repo.finishBout(bt.id, {
          scoreA: 2,
          scoreB: 1,
          cardsA: ['yellow', 'p-red', 'inconnu'],
          cardsB: [],
        })
      ).toMatchObject({ cardsA: 'JP', cardsB: '', scoreA: 2, scoreB: 1 });
      // Saisie sans cartons : ceux déjà enregistrés
      expect(repo.finishBout(bt.id, { scoreA: 3, scoreB: 1 })).toMatchObject({
        cardsA: 'JP',
        cardsB: '',
      });
    });

    it('correction après coup + vainqueur explicite', () => {
      const bt = repo.createBout({ sessionId: sid, memberAId: a, memberBId: b });
      repo.finishBout(bt.id, { scoreA: 5, scoreB: 2 });
      expect(
        repo.finishBout(bt.id, { scoreA: 4, scoreB: 4, winnerId: b, entryMode: 'referee' })
      ).toMatchObject({ winnerId: b, entryMode: 'referee' });
      expect(repo.finishBout(bt.id, { scoreA: 3, scoreB: 3, winnerId: 'x' })!.winnerId).toBeNull();
    });

    it('piste occupée : second combat refusé, libérée une fois terminé', () => {
      const c = member('C').id;
      const bt = repo.createBout({ sessionId: sid, memberAId: a, memberBId: b, strip: 2 });
      expect(() =>
        repo.createBout({ sessionId: sid, memberAId: a, memberBId: c, strip: 2 })
      ).toThrow('Piste 2 occupée');
      repo.finishBout(bt.id, { scoreA: 5, scoreB: 3 });
      expect(repo.createBout({ sessionId: sid, memberAId: a, memberBId: c, strip: 2 }).strip).toBe(
        2
      );
    });

    it('annulé : non terminable', () => {
      const bt = repo.createBout({ sessionId: sid, memberAId: a, memberBId: b });
      repo.cancelBout(bt.id);
      expect(() => repo.finishBout(bt.id, { scoreA: 5, scoreB: 0 })).toThrow();
    });

    it('filtres : membre, plage, arme, terminés seuls par défaut', () => {
      const c = member('C').id;
      const s2 = repo.createSession(cid, { date: '2027-02-01', weapon: Weapon.EPEE }).id;
      repo.finishBout(repo.createBout({ sessionId: sid, memberAId: a, memberBId: b }).id, {
        scoreA: 5,
        scoreB: 1,
      });
      repo.finishBout(repo.createBout({ sessionId: s2, memberAId: b, memberBId: c }).id, {
        scoreA: 2,
        scoreB: 5,
      });
      repo.createBout({ sessionId: s2, memberAId: a, memberBId: c });
      expect(repo.listBouts()).toHaveLength(2);
      expect(repo.listBouts({ includeUnfinished: true })).toHaveLength(3);
      expect(repo.listBouts({ memberId: c })).toHaveLength(1);
      expect(repo.listBouts({ from: '2027-01-01', to: '2027-03-31' })).toHaveLength(1);
      expect(repo.listBouts({ weapon: Weapon.SABRE })).toHaveLength(1);
      expect(repo.listBouts({ sessionId: s2, includeUnfinished: true })).toHaveLength(2);
    });

    it('suppression', () => {
      const bt = repo.createBout({ sessionId: sid, memberAId: a, memberBId: b });
      repo.deleteBout(bt.id);
      expect(repo.getBout(bt.id)).toBeNull();
    });
  });

  describe('armes du club (#1872)', () => {
    it('garde la liste (ordre canonique, artistique inclus) ; arme par défaut = 1re arme de compétition', () => {
      const club = repo.updateClub(cid, { weapons: ['S', 'A', 'F'] })!;
      expect(club.weapons).toEqual(['F', 'S', 'A']);
      expect(club.weapon).toBe(Weapon.FOIL);
    });

    it('sans arme de compétition : pas d’arme par défaut', () => {
      const club = repo.updateClub(cid, { weapons: ['A'] })!;
      expect(club.weapons).toEqual(['A']);
      expect(club.weapon).toBeUndefined();
    });
  });

  describe('séances multi-armes (ADR-0086)', () => {
    it('liste canonique, arme principale = 1re arme de compétition', () => {
      const s = repo.createSession(cid, {
        date: '2026-12-01',
        weapons: [Weapon.SABRE, 'A', Weapon.FOIL, Weapon.SABRE, 'Z' as never],
      });
      expect(s.weapons).toEqual(['F', 'S', 'A']);
      expect(s.weapon).toBe(Weapon.FOIL);
      expect(repo.updateSession(s.id, { weapons: ['A'] })).toMatchObject({
        weapons: ['A'],
        weapon: 'A',
      });
      expect(repo.updateSession(s.id, { weapons: [] })).toMatchObject({ weapons: [] });
      expect(repo.getSession(s.id)?.weapon).toBeUndefined();
    });

    it('`weapon` seule équivaut à une liste d’un élément ; `weapons` l’emporte', () => {
      const one = repo.createSession(cid, { date: '2026-12-02', weapon: Weapon.EPEE });
      expect(one).toMatchObject({ weapon: Weapon.EPEE, weapons: [Weapon.EPEE] });
      const both = repo.createSession(cid, {
        date: '2026-12-03',
        weapon: Weapon.EPEE,
        weapons: [Weapon.SABRE],
      });
      expect(both).toMatchObject({ weapon: Weapon.SABRE, weapons: [Weapon.SABRE] });
      expect(repo.updateSession(one.id, { weapon: Weapon.FOIL })).toMatchObject({
        weapon: Weapon.FOIL,
        weapons: [Weapon.FOIL],
      });
    });

    it('sans arme donnée : l’arme par défaut du club', () => {
      repo.updateClub(cid, { weapons: ['E', 'S'] });
      const s = repo.createSession(cid, { date: '2026-12-04' });
      expect(s).toMatchObject({ weapon: Weapon.EPEE, weapons: [Weapon.EPEE] });
    });

    it('séance antérieure à la migration 63 : liste reprise de `weapon`', () => {
      const s = repo.createSession(cid, { date: '2026-12-05', weapon: Weapon.SABRE });
      rawDb.prepare('UPDATE club_sessions SET weapons = NULL WHERE id = ?').run(s.id);
      expect(repo.getSession(s.id)).toMatchObject({
        weapon: Weapon.SABRE,
        weapons: [Weapon.SABRE],
      });
    });

    it('séance sans arme : le combat accepte toute arme (docs/adr/0086)', () => {
      const a = member('A').id;
      const b = member('B').id;
      const s = repo.createSession(cid, { date: '2026-12-07', weapons: [] });
      expect(s.weapons).toEqual([]);
      const bt = repo.createBout({
        sessionId: s.id,
        memberAId: a,
        memberBId: b,
        weapon: Weapon.SABRE,
      });
      expect(bt.weapon).toBe(Weapon.SABRE);
    });

    it('le combat porte une arme de la séance, par défaut la principale', () => {
      const a = member('A').id;
      const b = member('B').id;
      const s = repo.createSession(cid, {
        date: '2026-12-06',
        weapons: [Weapon.FOIL, Weapon.EPEE],
      });
      expect(repo.createBout({ sessionId: s.id, memberAId: a, memberBId: b }).weapon).toBe(
        Weapon.FOIL
      );
      const bt = repo.createBout({
        sessionId: s.id,
        memberAId: a,
        memberBId: b,
        weapon: Weapon.EPEE,
      });
      expect(bt.weapon).toBe(Weapon.EPEE);
      expect(() =>
        repo.createBout({ sessionId: s.id, memberAId: a, memberBId: b, weapon: Weapon.SABRE })
      ).toThrow('Arme absente de la séance');
      expect(
        repo.listBouts({ sessionId: s.id, weapon: Weapon.EPEE, includeUnfinished: true })
      ).toHaveLength(1);
    });
  });

  describe('catégories d’âge et séances récurrentes', () => {
    it('date de naissance : année déduite, date invalide ignorée', () => {
      const m = member('Ader', { birthDate: '2014-05-06' });
      expect(m).toMatchObject({ birthDate: '2014-05-06', birthYear: 2014 });
      expect(repo.updateMember(m.id, { birthDate: '2014-02-31' })?.birthDate).toBeUndefined();
    });

    it('séance : catégories du cours (codes reconnus), effaçables', () => {
      const s = repo.createSession(cid, { date: '2026-11-18', ageFrom: 'M11', ageTo: 'U13' });
      expect(s).toMatchObject({ ageFrom: 'U11', ageTo: 'U13' });
      const u = repo.updateSession(s.id, { ageFrom: null, ageTo: 'zz' });
      expect(u?.ageFrom).toBeUndefined();
      expect(u?.ageTo).toBeUndefined();
    });

    it('série : une séance préparée par date, plan copié sans cases cochées', () => {
      const list = repo.createSeries(
        cid,
        {
          date: '2026-11-18',
          label: 'Poussins',
          ageFrom: 'U9',
          plan: [{ id: 'x', title: 'Fentes', minutes: 10, done: true }],
        },
        { everyDays: 7, count: 3 }
      );
      expect(list.map(s => s.date)).toEqual(['2026-11-18', '2026-11-25', '2026-12-02']);
      expect(new Set(list.map(s => s.seriesId)).size).toBe(1);
      expect(list[0].seriesId).toBeTruthy();
      expect(list.every(s => s.status === 'planned' && s.ageFrom === 'U9')).toBe(true);
      expect(list[1].plan[0]).toMatchObject({ title: 'Fentes' });
      expect(list[1].plan[0].done).toBeUndefined();
      // Plans indépendants : modifier une semaine ne change pas les autres
      repo.updateSession(list[1].id, { plan: [{ id: 'y', title: 'Assauts', minutes: 20 }] });
      expect(repo.getSession(list[2].id)?.plan[0].title).toBe('Fentes');
      // Sans répétition : séance seule, hors série
      const one = repo.createSeries(cid, { date: '2026-12-20' }, { everyDays: 0 });
      expect(one).toHaveLength(1);
      expect(one[0].seriesId).toBeUndefined();
    });

    it('exercice : catégories visées (vide = commun à tous)', () => {
      const e = exo.createExercise(cid, { title: 'Jeu', ageCategories: ['U9', 'bad', 'U11'] });
      expect(e.ageCategories).toEqual(['U9', 'U11']);
      expect(exo.createExercise(cid, { title: 'Footing' }).ageCategories).toEqual([]);
      expect(exo.updateExercise(e.id, { ageCategories: [] })?.ageCategories).toEqual([]);
    });

    it('jours d’ouverture : séances préparées, dates occupées ignorées, fermeture', () => {
      // 2026-11-18 = mercredi. Mercredis et samedis du 18 au 28 novembre : 18, 21, 25, 28
      // Samedi 21 déjà prévu : la génération l'ignore
      repo.createSession(cid, { date: '2026-11-21', planned: true });
      const res = repo.generateSessions(
        cid,
        { date: '', label: 'Poussins', ageFrom: 'U9', ageTo: 'U11' },
        { weekdays: [3, 6], periods: [{ from: '2026-11-18', until: '2026-11-28' }] }
      );
      expect(res.created.map(s => s.date)).toEqual(['2026-11-18', '2026-11-25', '2026-11-28']);
      expect(res.skipped).toBe(1);
      expect(new Set(res.created.map(s => s.seriesId)).size).toBe(1);
      expect(res.created.every(s => s.status === 'planned' && s.label === 'Poussins')).toBe(true);

      // Séance démarrée dans la période : protégée par la fermeture
      repo.startSession(res.created[1].id);
      // Fermeture (vacances) : seules les séances prévues sont supprimées
      expect(repo.deletePlannedInPeriods(cid, [{ from: '2026-11-19', until: '2026-11-28' }])).toBe(
        2
      );
      const left = repo.listSessions(cid, { from: '2026-11-01', to: '2026-12-31' });
      // 21 (prévue, dans la période) et 28 supprimées ; 18 hors période, 25 démarrée conservées
      expect(left.map(s => s.date).sort()).toEqual(['2026-11-18', '2026-11-25']);
      expect(() =>
        repo.deletePlannedInPeriods(cid, [{ from: '2026-11-28', until: '2026-11-01' }])
      ).toThrow('Période invalide');
    });

    it('plusieurs périodes : dates fusionnées, fermetures sur chaque période', () => {
      // Mercredis : 18 et 25 nov. (période 1), 2 et 9 déc. (période 2) ; 25 nov. non doublonnée
      const res = repo.generateSessions(
        cid,
        { date: '' },
        {
          weekdays: [3],
          periods: [
            { from: '2026-11-18', until: '2026-11-25' },
            { from: '2026-11-25', until: '2026-12-09' },
          ],
        }
      );
      expect(res.created.map(s => s.date)).toEqual([
        '2026-11-18',
        '2026-11-25',
        '2026-12-02',
        '2026-12-09',
      ]);
      expect(
        repo.deletePlannedInPeriods(cid, [
          { from: '2026-11-18', until: '2026-11-18' },
          { from: '2026-12-09', until: '2026-12-09' },
        ])
      ).toBe(2);
      expect(
        repo
          .listSessions(cid, { from: '2026-11-01', to: '2026-12-31' })
          .map(s => s.date)
          .sort()
      ).toEqual(['2026-11-25', '2026-12-02']);
    });

    it('jours d’ouverture : entrées invalides refusées', () => {
      expect(() =>
        repo.generateSessions(
          cid,
          { date: '' },
          { weekdays: [], periods: [{ from: '2026-11-01', until: '2026-11-02' }] }
        )
      ).toThrow('Aucune date');
      expect(() =>
        repo.generateSessions(
          cid,
          { date: '' },
          { weekdays: [1], periods: [{ from: '2026-11-10', until: '2026-11-01' }] }
        )
      ).toThrow('Période invalide');
      expect(() =>
        repo.generateSessions(
          cid,
          { date: '' },
          {
            weekdays: [0, 1, 2, 3, 4, 5, 6],
            periods: [{ from: '2026-01-01', until: '2027-12-31' }],
          }
        )
      ).toThrow('Période trop longue');
    });
  });
});
