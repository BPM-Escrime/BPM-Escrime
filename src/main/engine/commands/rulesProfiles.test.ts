/**
 * Bibliothèque des règlements artistiques (docs/adr/0125 § 4, § 6, § 7 ; 0087 amendement A10) :
 * commandes du contrat sur une vraie base, officiels en lecture seule, `.choreg`, réseau.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { contract, type OperationName } from '../../../shared/api/contract';
import { rulesOperations } from '../../../shared/api/contractRules';
import { writeChoreg } from '../../../shared/api/rulesProfileSchema';
import {
  CHOREO_LASER_2026_2027_R2,
  listArtisticProfiles,
  OFFICIAL_RULES_PROFILES,
  scorableOfficialRules,
} from '../../../shared/domain/artistic';
import { CHOREO, KATA } from '../../../shared/domain/artistic/rules/rules.fixtures';
import type { StationAccount } from '../../../shared/domain/stations/roles';
import { Category, Gender, Weapon } from '../../../shared/types';
import { invoke } from '../api/engine';
import { wsAccountRefusal } from '../api/wsAdapter';
import type { CommandContext } from './context';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;
const NAMES = Object.keys(rulesOperations) as OperationName[];

describe('contrat (§ 6)', () => {
  it('sept opérations, droit station:admin seul, sans outil MCP', () => {
    expect([...NAMES].sort()).toEqual([
      'deleteRulesProfile',
      'duplicateRulesProfile',
      'exportRulesProfile',
      'getRulesProfile',
      'importRulesProfile',
      'listRulesProfiles',
      'updateRulesProfile',
    ]);
    for (const name of NAMES) {
      expect(contract[name].permissions, name).toEqual(['station:admin']);
      expect(contract[name], name).not.toHaveProperty('mcp');
    }
  });

  it('réseau : jamais hors --server ; en --server, au seul rôle admin', () => {
    const admin: StationAccount = { id: 'a', role: 'admin', competitionIds: [] };
    const assistant: StationAccount = { id: 'b', role: 'assistant', competitionIds: [] };
    for (const name of NAMES) {
      expect(wsAccountRefusal(name, {}, admin, 's')?.code, name).toBe('permission_denied');
      expect(wsAccountRefusal(name, {}, admin, 's', true), name).toBeNull();
      expect(wsAccountRefusal(name, {}, assistant, 's', true)?.code).toBe('permission_denied');
    }
  });
});

const b64 = (value: Uint8Array | string) => Buffer.from(value).toString('base64');
const choreg = (profile: unknown) => ({
  content: b64(JSON.stringify({ format: 'bpm-choreg', schemaVersion: 1, profile })),
});
const OFFICIAL = CHOREO_LASER_2026_2027_R2;

d('bibliothèque du poste', () => {
  let db: DatabaseManager;
  let ctx: CommandContext;
  const emitChange = vi.fn();
  beforeEach(async () => {
    db = new DatabaseManager(':memory:');
    await db.open(':memory:');
    emitChange.mockClear();
    ctx = { db, emitChange };
  });
  afterEach(() => db.close());
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const op = (name: OperationName, input: Record<string, unknown> = {}) =>
    invoke(ctx, name, input) as Promise<any>;
  const personal = async () => (await op('listRulesProfiles')).filter((p: any) => !p.builtin); // eslint-disable-line @typescript-eslint/no-explicit-any

  it('duplique un officiel ou une copie : personnalisé, nouvel identifiant, règles gardées', async () => {
    const copy = await op('duplicateRulesProfile', { profileId: OFFICIAL.id, name: 'Club' });
    expect(copy).toMatchObject({ name: 'Club', builtin: false, revision: 1, mode: 'choreo' });
    expect(copy.id).not.toBe(OFFICIAL.id);
    expect(copy.document).toEqual({ ...OFFICIAL, id: copy.id, name: 'Club', builtin: false });
    expect(copy.document.unconfirmedRules).toEqual(OFFICIAL.unconfirmedRules);
    const second = await op('duplicateRulesProfile', { profileId: copy.id });
    expect(second.id).not.toBe(copy.id);
    expect(second.document.unconfirmedRules).toEqual(OFFICIAL.unconfirmedRules);
  });

  it('liste : officiels puis personnalisés, sans document ; la table n’a que les personnalisés', async () => {
    const copy = await op('importRulesProfile', choreg(KATA));
    const list = await op('listRulesProfiles');
    expect(list.map((p: { id: string }) => p.id)).toEqual([
      ...OFFICIAL_RULES_PROFILES.map(p => p.id),
      copy.id,
    ]);
    // Notables de bout en bout (docs/adr/0125 § 6)
    expect(
      list.filter((p: { scorable: boolean }) => p.scorable).map((p: { id: string }) => p.id)
    ).toEqual(list.map((p: { id: string }) => p.id));
    expect(list[0]).toMatchObject({ builtin: true, revision: null });
    for (const row of list) expect(row).not.toHaveProperty('document');
    expect(db.rulesProfiles.list().map(p => p.id)).toEqual([copy.id]);
  });

  it('règlement non notable : scorable false, consultable, exportable, jamais posé (§ 6)', async () => {
    const [category] = KATA.categories;
    const [first, second] = category.timings;
    const bounded = {
      ...KATA,
      categories: [{ ...category, timings: [first, { ...second, maxMs: 120_000 }] }],
    };
    const { id, document } = await op('importRulesProfile', choreg(bounded));
    const row = (await op('listRulesProfiles')).find((p: { id: string }) => p.id === id);
    expect(row.scorable).toBe(false);
    expect((await op('getRulesProfile', { profileId: id })).document).toEqual(document);
    const copy = await op('duplicateRulesProfile', { profileId: id, name: 'Copie' });
    expect(copy.id).not.toBe(id);
    const file = await op('exportRulesProfile', { profileId: id });
    expect(Buffer.from(file.content, 'base64').toString('utf8')).toContain(id);
    const competitionId = db.createCompetition({
      title: 'Kata',
      date: new Date('2026-12-31'),
      weapon: Weapon.LASER,
      gender: Gender.MIXED,
      category: Category.SENIOR,
    }).id;
    await expect(op('setArtisticProfile', { competitionId, profileId: id })).rejects.toMatchObject({
      code: 'artistic_rules_unsupported',
    });
  });

  it('la bibliothèque n’apparaît pas dans listArtisticProfiles (competition:read)', async () => {
    const copy = await op('importRulesProfile', choreg(CHOREO));
    const profiles = await op('listArtisticProfiles');
    expect(JSON.stringify(profiles)).not.toContain(copy.id);
    expect(profiles).toHaveLength(listArtisticProfiles().length + scorableOfficialRules().length);
  });

  it('A10 : chaque enregistrement augmente revision sous le même identifiant', async () => {
    const { id, document } = await op('importRulesProfile', choreg(CHOREO));
    const next = await op('updateRulesProfile', {
      document: { ...document, name: 'Règlement du club' },
      expectedRevision: 1,
    });
    expect(next).toMatchObject({ id, revision: 2, name: 'Règlement du club' });
    expect(await op('getRulesProfile', { profileId: id })).toEqual(next);
    await expect(op('updateRulesProfile', { document, expectedRevision: 1 })).rejects.toMatchObject(
      { code: 'revision_conflict', data: { revision: 2, missing: [] } }
    );
    expect((await op('getRulesProfile', { profileId: id })).revision).toBe(2);
  });

  it('révision lue et écrite dans la même transaction (ADR-0006)', async () => {
    const { document } = await op('importRulesProfile', choreg(CHOREO));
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
    const replace = db.rulesProfiles.replace.bind(db.rulesProfiles);
    const get = db.rulesProfiles.get.bind(db.rulesProfiles);
    vi.spyOn(db.rulesProfiles, 'get').mockImplementation(id => (steps.push(inside), get(id)));
    vi.spyOn(db.rulesProfiles, 'replace').mockImplementation(p => (steps.push(inside), replace(p)));
    await op('updateRulesProfile', { document, expectedRevision: 1 });
    expect(steps.length).toBeGreaterThanOrEqual(2);
    expect(steps.every(Boolean)).toBe(true);
  });

  it('écrire un officiel ou un profil publié : refusé par le moteur', async () => {
    const ids = [OFFICIAL.id, ...listArtisticProfiles().map(p => p.id)];
    for (const id of ids) {
      for (const builtin of [true, false])
        await expect(
          op('updateRulesProfile', { document: { ...OFFICIAL, id, builtin }, expectedRevision: 1 })
        ).rejects.toMatchObject({ code: 'station_refused' });
      await expect(op('deleteRulesProfile', { profileId: id })).rejects.toMatchObject({
        code: 'station_refused',
      });
    }
    expect((await op('getRulesProfile', { profileId: OFFICIAL.id })).document).toEqual(OFFICIAL);
    // Profils publiés : pas de document générique, dont laser-art-proposal-2026 (non duplicable)
    for (const { id } of listArtisticProfiles())
      for (const name of ['duplicateRulesProfile', 'exportRulesProfile'] as const)
        await expect(op(name, { profileId: id })).rejects.toMatchObject({
          code: 'station_refused',
        });
    expect(await personal()).toEqual([]);
  });

  it('mise à jour refusée : copie déclarée officielle, règle non confirmée retirée, document invalide', async () => {
    const { id, document } = await op('importRulesProfile', choreg(CHOREO));
    const update = (patch: object) =>
      op('updateRulesProfile', { document: { ...document, ...patch }, expectedRevision: 1 });
    await expect(update({ builtin: true })).rejects.toMatchObject({ code: 'station_refused' });
    await expect(update({ unconfirmedRules: ['timing_penalty_rounding'] })).rejects.toMatchObject({
      code: 'station_refused',
    });
    await expect(update({ tieBreak: [] })).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(update({ extra: 1 })).rejects.toMatchObject({ code: 'invalid_input' });
    expect(await op('getRulesProfile', { profileId: id })).toMatchObject({ revision: 1, document });
    const unconfirmedRules = [...CHOREO.unconfirmedRules, 'draft_proposal'];
    expect((await update({ unconfirmedRules })).document.unconfirmedRules).toEqual(
      unconfirmedRules
    );
  });

  it('supprime ; identifiant inconnu : rules_profile_not_found, lecture nulle', async () => {
    const { id, document } = await op('importRulesProfile', choreg(CHOREO));
    expect(await op('deleteRulesProfile', { profileId: id })).toEqual({ deleted: true });
    expect(await op('getRulesProfile', { profileId: id })).toBeNull();
    const calls: [OperationName, Record<string, unknown>][] = [
      ['deleteRulesProfile', { profileId: id }],
      ['duplicateRulesProfile', { profileId: id }],
      ['exportRulesProfile', { profileId: id }],
      ['updateRulesProfile', { document, expectedRevision: 1 }],
    ];
    for (const [name, input] of calls)
      await expect(op(name, input)).rejects.toMatchObject({ code: 'rules_profile_not_found' });
  });

  it('exporte en contenu, sans chemin, et relit : nouvel identifiant, rien d’écrasé', async () => {
    const source = await op('importRulesProfile', choreg({ ...CHOREO, name: 'Duel / été : 1' }));
    const file = await op('exportRulesProfile', { profileId: source.id });
    expect(file.fileName).toBe('Duel  été  1.choreg');
    expect(file.content).toBe(b64(writeChoreg(source.document)));
    const back = await op('importRulesProfile', { content: file.content });
    expect(back.id).not.toBe(source.id);
    expect(back.document).toEqual({ ...source.document, id: back.id });
    expect(back.document.unconfirmedRules).toEqual(CHOREO.unconfirmedRules);
    expect(await op('getRulesProfile', { profileId: source.id })).toEqual(source);
  });

  it('import d’un officiel exporté : personnalisé, l’officiel ne change pas', async () => {
    const file = await op('exportRulesProfile', { profileId: OFFICIAL.id });
    const copy = await op('importRulesProfile', { content: file.content });
    expect(copy).toMatchObject({ builtin: false, revision: 1, document: { builtin: false } });
    expect(copy.id).not.toBe(OFFICIAL.id);
    expect((await op('getRulesProfile', { profileId: OFFICIAL.id })).document).toEqual(OFFICIAL);
  });

  it('import refusé : invalid_file, rien n’est écrit', async () => {
    const refused = [
      choreg({ ...CHOREO, schemaVersion: 2 }),
      choreg({ ...CHOREO, extra: 1 }),
      choreg({ ...CHOREO, tieBreak: [] }),
      { content: b64('pas du JSON') },
      { content: b64(' '.repeat(256 * 1024 + 1)) },
      // Au-delà de toute borne de schéma : toujours invalid_file, jamais invalid_input
      { content: 'A'.repeat(8_000_000) },
    ];
    for (const input of refused)
      await expect(op('importRulesProfile', input)).rejects.toMatchObject({ code: 'invalid_file' });
    expect(await personal()).toEqual([]);
    expect(emitChange).not.toHaveBeenCalled();
  });

  it('pas de journal ; les écrans sont prévenus de chaque écriture', async () => {
    const { id, document } = await op('importRulesProfile', choreg(CHOREO));
    await op('duplicateRulesProfile', { profileId: id });
    await op('updateRulesProfile', { document, expectedRevision: 1 });
    await op('deleteRulesProfile', { profileId: id });
    expect(emitChange.mock.calls).toEqual(
      Array(4).fill([{ scope: 'settings', competitionIds: [] }])
    );
    expect(db['sql'].queryAll('SELECT * FROM competition_events', [])).toEqual([]);
  });
});
